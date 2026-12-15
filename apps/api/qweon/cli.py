"""Platformbeheer vanaf de opdrachtregel. Idempotent; print nooit wachtwoorden of tokens.

  python -m qweon.cli create-platform-admin --email jij@bedrijf.nl --name "Jouw naam"
  python -m qweon.cli create-organisation --name "Van Dijk Transport" \
      --admin-email beheer@vandijk.nl --admin-name "Anna de Vries"
  python -m qweon.cli list-organisations
  python -m qweon.cli purge-expired   # dagelijks: bewaartermijnen (auth/retention.py)

Een nieuwe gebruiker krijgt een uitnodigingsmail (MAIL_MODE=log toont die in de log).
Hetzelfde kan via de API voor platformbeheerders (/api/platform/organisations).
"""

import argparse
import asyncio
import logging
import sys
import uuid
from datetime import date
from pathlib import Path
from collections.abc import Sequence

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import SystemClock
from qweon.core.db import make_engine, make_session_factory
from qweon.core.errors import DomainError
from qweon.core.logging import configure_logging
from qweon.core.settings import Settings, load_settings
from qweon.features.auth.models import User
from qweon.features.auth.retention import purge_expired
from qweon.features.auth.service import send_invitation
from qweon.features.mail.sender import MailSender, make_mail_sender
from qweon.features.platform import service as platform

logger = logging.getLogger("qweon.cli")

_EMAIL = TypeAdapter(EmailStr)


class CliError(Exception):
    pass


def _email(value: str) -> str:
    try:
        return _EMAIL.validate_python(value.strip()).lower()
    except ValidationError as error:
        raise CliError(f"Ongeldig e-mailadres: {value!r}") from error


def _name(value: str) -> str:
    value = value.strip()
    if not value or len(value) > 200:
        raise CliError("Naam moet 1 tot 200 tekens zijn.")
    return value


async def create_platform_admin(
    db: AsyncSession, settings: Settings, mail: MailSender, email: str, name: str
) -> str:
    now = SystemClock().now()
    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if user is not None:
        if not user.is_platform_admin:
            raise CliError(f"{email} bestaat al als organisatiegebruiker.")
        return f"Platformbeheerder {email} bestaat al; niets gewijzigd."
    user = User(
        email=email, name=name, is_platform_admin=True, created_at=now, updated_at=now
    )
    db.add(user)
    await db.flush()
    await send_invitation(db, settings, mail, now, user)
    return f"Platformbeheerder {email} aangemaakt; uitnodiging verstuurd."


async def create_organisation(
    db: AsyncSession,
    settings: Settings,
    mail: MailSender,
    name: str,
    admin_email: str,
    admin_name: str,
) -> str:
    try:
        organisation = await platform.create_organisation(
            db, settings, mail, SystemClock().now(), name, admin_email, admin_name
        )
    except DomainError as error:
        raise CliError(f"{admin_email}: {error.message}") from error
    return f"Organisatie {name!r} aangemaakt ({organisation.id}); uitnodiging naar {admin_email}."


async def list_organisations(db: AsyncSession) -> str:
    rows = await platform.list_organisations(db)
    if not rows:
        return "Nog geen organisaties."
    return "\n".join(f"{row.name}\t{row.status}\t{row.user_count} gebruiker(s)" for row in rows)


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m qweon.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    admin = commands.add_parser("create-platform-admin")
    admin.add_argument("--email", required=True)
    admin.add_argument("--name", required=True)
    org = commands.add_parser("create-organisation")
    org.add_argument("--name", required=True)
    org.add_argument("--admin-email", required=True)
    org.add_argument("--admin-name", required=True)
    commands.add_parser("list-organisations")
    commands.add_parser("purge-expired")
    for name in ('demo-init', 'demo-reset'):
        demo = commands.add_parser(name)
        demo.add_argument('--organisation-id', type=uuid.UUID, required=True)
        demo.add_argument('--anchor-date', type=date.fromisoformat, required=name == 'demo-reset')
        action = demo.add_mutually_exclusive_group(required=True)
        action.add_argument('--dry-run', action='store_true')
        action.add_argument('--apply', action='store_true')
        demo.add_argument('--password-file', type=Path)
    return parser


async def run(argv: Sequence[str], settings: Settings, mail: MailSender | None = None) -> str:
    args = _parser().parse_args(argv)
    engine = make_engine(settings.database_url.get_secret_value())
    sender = mail or make_mail_sender(settings)
    try:
        async with make_session_factory(engine)() as db:
            if args.command in ('demo-init', 'demo-reset'):
                from qweon.features.demo.scenario import brussels_date
                from qweon.features.demo.seed import seed_demo
                from qweon.features.orders.planner_client import PlannerClient
                import json

                now = SystemClock().now()
                password = None
                if args.password_file:
                    if args.password_file.stat().st_mode & 0o077:
                        raise CliError('Het wachtwoordbestand moet privé zijn (chmod 600).')
                    password = args.password_file.read_text().strip()
                try:
                    result = await seed_demo(db, settings, args.organisation_id,
                        args.anchor_date or brussels_date(now), PlannerClient(settings.planner_url), now,
                        apply=args.apply, reset=args.command == 'demo-reset', password=password)
                except ValueError as error:
                    raise CliError(str(error)) from error
                return json.dumps(result)
            if args.command == "create-platform-admin":
                return await create_platform_admin(
                    db, settings, sender, _email(args.email), _name(args.name)
                )
            if args.command == "create-organisation":
                return await create_organisation(
                    db,
                    settings,
                    sender,
                    _name(args.name),
                    _email(args.admin_email),
                    _name(args.admin_name),
                )
            if args.command == "purge-expired":
                removed = await purge_expired(db, SystemClock().now())
                logger.info("retention_purged", extra=removed)
                return (
                    f"Verwijderd: {removed['sessions']} sessies, {removed['tokens']} linktokens, "
                    f"{removed['throttle']} tellerregels."
                )
            return await list_organisations(db)
    finally:
        await engine.dispose()


def main() -> None:
    settings = load_settings()
    configure_logging(settings.log_level)
    try:
        print(asyncio.run(run(sys.argv[1:], settings)))
    except CliError as error:
        print(f"Fout: {error}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
