"""Inloggen, sessies, wachtwoordherstel en uitnodigingen."""

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.roles import WEB_ROLES, Principal, Role
from qweon.core.security import hash_password, new_token, token_digest, verify_password
from qweon.core.settings import Settings
from qweon.features.auth import throttle
from qweon.features.auth.models import AuthSession, AuthToken, Membership, Organisation, User
from qweon.features.fleet.models import Driver
from qweon.features.mail.sender import Mail, MailSender

logger = logging.getLogger("qweon.auth")


class AuthError(Exception):
    """Verwachte fout met een veilige, Nederlandse melding voor de gebruiker."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


INVALID_CREDENTIALS = ("invalid_credentials", "E-mailadres of wachtwoord klopt niet.")
THROTTLED = ("throttled", "Te veel pogingen. Probeer het over een kwartier opnieuw.")
DRIVER_USES_APP = ("driver_uses_app", "Chauffeurs loggen in via de Qweon Chauffeur-app.")
INVALID_LINK = ("invalid_link", "Deze link is verlopen of al gebruikt. Vraag een nieuwe aan.")


@dataclass(frozen=True)
class Identity:
    user: User
    role: Role
    organisation: Organisation | None


@dataclass(frozen=True)
class IssuedSession:
    token: str
    expires_at: datetime
    identity: Identity


async def load_identity(db: AsyncSession, user: User) -> Identity | None:
    """Rol en organisatie van een actieve gebruiker, of None als toegang niet (meer) mag."""
    if not user.is_active:
        return None
    if user.is_platform_admin:
        return Identity(user=user, role=Role.PLATFORM_ADMIN, organisation=None)
    result = await db.execute(
        select(Membership, Organisation)
        .join(Organisation, Organisation.id == Membership.organisation_id)
        .where(Membership.user_id == user.id)
    )
    row = result.one_or_none()
    if row is None or row[1].status != "active":
        return None
    return Identity(user=user, role=Role(row[0].role), organisation=row[1])


async def _create_session(
    db: AsyncSession, user_id: uuid.UUID, kind: str, now: datetime, ttl: timedelta
) -> tuple[str, datetime]:
    raw, digest = new_token()
    expires_at = now + ttl
    db.add(
        AuthSession(
            user_id=user_id, token_hash=digest, kind=kind, created_at=now, expires_at=expires_at
        )
    )
    return raw, expires_at


async def login_web(
    db: AsyncSession, settings: Settings, now: datetime, email: str, password: str, ip: str
) -> IssuedSession:
    window = timedelta(minutes=settings.throttle_window_minutes)
    email_key = throttle.throttle_key("login-email", email)
    ip_key = throttle.throttle_key("login-ip", ip)
    if await throttle.is_blocked(
        db, email_key, now, settings.login_max_failures_per_email, window
    ) or await throttle.is_blocked(db, ip_key, now, settings.login_max_failures_per_ip, window):
        logger.warning("login_throttled")
        raise AuthError(*THROTTLED)

    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    password_ok = await verify_password(password, user.password_hash if user else None)
    identity = await load_identity(db, user) if user is not None and password_ok else None
    if identity is None:
        await throttle.record_failure(db, email_key, now, window)
        await throttle.record_failure(db, ip_key, now, window)
        await db.commit()
        logger.info("login_failed")
        raise AuthError(*INVALID_CREDENTIALS)
    if identity.role not in WEB_ROLES:
        raise AuthError(*DRIVER_USES_APP)

    await throttle.clear(db, email_key)
    ttl = timedelta(hours=settings.web_session_ttl_hours)
    raw, expires_at = await _create_session(db, identity.user.id, "web", now, ttl)
    await db.commit()
    logger.info("login_succeeded", extra={"user_id": str(identity.user.id)})
    return IssuedSession(token=raw, expires_at=expires_at, identity=identity)


async def login_driver(
    db: AsyncSession, settings: Settings, now: datetime, email: str, password: str, ip: str
) -> tuple[IssuedSession, Driver]:
    """Alleen actieve chauffeurs met app-toegang. Algemene fout en gedeelde login-throttle."""
    window = timedelta(minutes=settings.throttle_window_minutes)
    email_key = throttle.throttle_key("login-email", email)
    ip_key = throttle.throttle_key("login-ip", ip)
    if await throttle.is_blocked(
        db, email_key, now, settings.login_max_failures_per_email, window
    ) or await throttle.is_blocked(db, ip_key, now, settings.login_max_failures_per_ip, window):
        logger.warning("login_throttled")
        raise AuthError(*THROTTLED)

    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    password_ok = await verify_password(password, user.password_hash if user else None)
    identity = await load_identity(db, user) if user is not None and password_ok else None
    driver = None
    if identity is not None and identity.role == Role.DRIVER and identity.organisation:
        driver = (
            await db.execute(
                select(Driver).where(
                    Driver.user_id == identity.user.id,
                    Driver.organisation_id == identity.organisation.id,
                    Driver.active.is_(True),
                    Driver.app_access.is_(True),
                )
            )
        ).scalar_one_or_none()
    if identity is None or driver is None:
        await throttle.record_failure(db, email_key, now, window)
        await throttle.record_failure(db, ip_key, now, window)
        await db.commit()
        logger.info("driver_login_failed")
        raise AuthError(*INVALID_CREDENTIALS)

    await throttle.clear(db, email_key)
    ttl = timedelta(days=settings.driver_session_ttl_days)
    raw, expires_at = await _create_session(db, identity.user.id, "driver", now, ttl)
    await db.commit()
    logger.info("driver_login_succeeded", extra={"user_id": str(identity.user.id)})
    return IssuedSession(token=raw, expires_at=expires_at, identity=identity), driver


async def revoke_session(db: AsyncSession, session_id: uuid.UUID, now: datetime) -> None:
    await db.execute(
        update(AuthSession)
        .where(AuthSession.id == session_id, AuthSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    await db.commit()


async def revoke_user_sessions(db: AsyncSession, user_id: uuid.UUID, now: datetime) -> None:
    """Trekt alle sessies van een gebruiker in (nieuw wachtwoord, deactiveren). Commit niet."""
    await db.execute(
        update(AuthSession)
        .where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )


async def _issue_link_token(
    db: AsyncSession, user_id: uuid.UUID, purpose: str, now: datetime, ttl: timedelta
) -> str:
    # Oudere, nog open links van hetzelfde soort vervallen.
    await db.execute(
        update(AuthToken)
        .where(
            AuthToken.user_id == user_id,
            AuthToken.purpose == purpose,
            AuthToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    raw, digest = new_token()
    db.add(
        AuthToken(
            user_id=user_id,
            purpose=purpose,
            token_hash=digest,
            created_at=now,
            expires_at=now + ttl,
        )
    )
    return raw


async def request_password_reset(
    db: AsyncSession, settings: Settings, mail: MailSender, now: datetime, email: str, ip: str
) -> None:
    """Stuurt een herstellink als het account bestaat. Het antwoord verraadt dat nooit."""
    window = timedelta(minutes=settings.throttle_window_minutes)
    ip_key = throttle.throttle_key("forgot-ip", ip)
    if await throttle.is_blocked(db, ip_key, now, settings.forgot_max_per_ip, window):
        logger.warning("password_reset_throttled")
        return
    await throttle.record_failure(db, ip_key, now, window)

    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    identity = await load_identity(db, user) if user is not None else None
    if identity is None or user is None or user.password_hash is None:
        await db.commit()
        return
    await send_password_reset(db, settings, mail, now, user)


async def send_password_reset(db: AsyncSession, settings: Settings, mail: MailSender, now: datetime, user: User) -> None:
    ttl = timedelta(minutes=settings.password_reset_ttl_minutes)
    raw = await _issue_link_token(db, user.id, "password_reset", now, ttl)
    await db.commit()
    link = f"{settings.web_base_url}/wachtwoord-herstellen#token={raw}"
    await mail.send(
        Mail(
            to=user.email,
            subject="Nieuw wachtwoord instellen voor Qweon",
            text=(
                f"Hallo {user.name},\n\nStel via deze link een nieuw wachtwoord in "
                f"(geldig {settings.password_reset_ttl_minutes} minuten):\n{link}\n\n"
                "Heb je dit niet aangevraagd? Dan kun je deze mail negeren."
            ),
        )
    )
    logger.info("password_reset_requested", extra={"user_id": str(user.id)})


async def _consume_link_token(
    db: AsyncSession, raw: str, purpose: str, now: datetime
) -> User:
    # All credential mutations lock the user before its tokens/sessions. This also
    # prevents an old reset link from racing a password change or team removal.
    owner = (await db.execute(select(AuthToken.user_id).where(
        AuthToken.token_hash == token_digest(raw), AuthToken.purpose == purpose
    ))).scalar_one_or_none()
    if owner is None:
        raise AuthError(*INVALID_LINK)
    user = (await db.execute(select(User).where(User.id == owner)
        .with_for_update().execution_options(populate_existing=True))).scalar_one_or_none()
    token = (await db.execute(select(AuthToken).where(
        AuthToken.token_hash == token_digest(raw), AuthToken.purpose == purpose
    ).with_for_update().execution_options(populate_existing=True))).scalar_one_or_none()
    if user is None or not user.is_active or token is None or token.used_at is not None or token.expires_at <= now:
        raise AuthError(*INVALID_LINK)
    token.used_at = now
    return user


async def reset_password(
    db: AsyncSession, settings: Settings, now: datetime, raw: str, password: str
) -> None:
    user = await _consume_link_token(db, raw, "password_reset", now)
    user.password_hash = await hash_password(password, settings.bcrypt_rounds)
    user.updated_at = now
    await revoke_user_sessions(db, user.id, now)
    await db.commit()
    logger.info("password_reset_completed", extra={"user_id": str(user.id)})


async def send_invitation(
    db: AsyncSession, settings: Settings, mail: MailSender, now: datetime, user: User
) -> None:
    """Maakt een uitnodigingslink en mailt die. Commit zelf, vóór het versturen."""
    ttl = timedelta(hours=settings.invitation_ttl_hours)
    raw = await _issue_link_token(db, user.id, "invite", now, ttl)
    await db.commit()
    link = f"{settings.web_base_url}/uitnodiging#token={raw}"
    await mail.send(
        Mail(
            to=user.email,
            subject="Je bent uitgenodigd voor Qweon",
            text=(
                f"Hallo {user.name},\n\nJe hebt toegang gekregen tot Qweon. Maak via deze link "
                f"je wachtwoord aan (geldig {settings.invitation_ttl_hours} uur):\n{link}"
            ),
        )
    )
    logger.info("invitation_sent", extra={"user_id": str(user.id)})


async def accept_invitation(
    db: AsyncSession, settings: Settings, now: datetime, raw: str, name: str, password: str
) -> None:
    user = await _consume_link_token(db, raw, "invite", now)
    user.name = name
    user.password_hash = await hash_password(password, settings.bcrypt_rounds)
    user.updated_at = now
    await db.commit()
    logger.info("invitation_accepted", extra={"user_id": str(user.id)})
