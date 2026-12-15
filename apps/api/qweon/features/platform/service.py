"""Organisaties en uitnodigingen. Enige plek die organisaties aanmaakt (CLI en API gebruiken dit).

Platformbeheer werkt bewust over organisaties heen; de API bewaakt dat alleen
platformbeheerders hier komen. Uitnodigen binnen een organisatie loopt via invite_member.
"""

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError, not_found
from qweon.core.roles import Role
from qweon.core.settings import Settings
from qweon.features.auth.models import Membership, Organisation, User
from qweon.features.auth.service import revoke_user_sessions, send_invitation
from qweon.features.mail.sender import MailSender

logger = logging.getLogger("qweon.platform")

def email_in_use() -> DomainError:
    return DomainError(
        409, "email_in_use", "Dit e-mailadres is al in gebruik. Kies een ander e-mailadres."
    )


@dataclass(frozen=True)
class OrganisationRow:
    id: uuid.UUID
    name: str
    status: str
    user_count: int
    created_at: datetime


async def ensure_email_free(db: AsyncSession, email: str) -> None:
    existing = await db.execute(select(User.id).where(User.email == email))
    if existing.scalar_one_or_none() is not None:
        raise email_in_use()


async def invite_member(
    db: AsyncSession,
    settings: Settings,
    mail: MailSender,
    now: datetime,
    organisation_id: uuid.UUID,
    email: str,
    name: str,
    role: Role,
) -> User:
    """Maakt een gebruiker zonder wachtwoord in deze organisatie en mailt een uitnodiging."""
    if role not in (Role.ORG_ADMIN, Role.PLANNER):
        raise DomainError(422, "invalid_role", "Nodig alleen beheerders of planners uit.")
    await ensure_email_free(db, email)
    user = User(email=email, name=name, created_at=now, updated_at=now)
    db.add(user)
    await db.flush()
    db.add(
        Membership(
            user_id=user.id, organisation_id=organisation_id, role=role.value, created_at=now
        )
    )
    await db.flush()
    await send_invitation(db, settings, mail, now, user)
    logger.info("member_invited", extra={"user_id": str(user.id), "role": role.value})
    return user


async def create_organisation(
    db: AsyncSession,
    settings: Settings,
    mail: MailSender,
    now: datetime,
    name: str,
    admin_email: str,
    admin_name: str,
) -> Organisation:
    await ensure_email_free(db, admin_email)
    organisation = Organisation(name=name, status="active", created_at=now, updated_at=now)
    db.add(organisation)
    await db.flush()
    await invite_member(
        db, settings, mail, now, organisation.id, admin_email, admin_name, Role.ORG_ADMIN
    )
    logger.info("organisation_created", extra={"organisation_id": str(organisation.id)})
    return organisation


async def list_organisations(db: AsyncSession) -> list[OrganisationRow]:
    users = func.count(Membership.id)
    result = await db.execute(
        select(
            Organisation.id,
            Organisation.name,
            Organisation.status,
            users,
            Organisation.created_at,
        )
        .outerjoin(Membership, Membership.organisation_id == Organisation.id)
        .group_by(Organisation.id)
        .order_by(func.lower(Organisation.name), Organisation.id)
    )
    return [OrganisationRow(*row) for row in result.all()]


async def update_organisation(
    db: AsyncSession,
    now: datetime,
    organisation_id: uuid.UUID,
    name: str | None,
    status: str | None,
) -> Organisation:
    organisation = (
        await db.execute(
            select(Organisation).where(Organisation.id == organisation_id).with_for_update()
        )
    ).scalar_one_or_none()
    if organisation is None:
        raise not_found("Deze organisatie")
    if name is not None:
        organisation.name = name
    if status is not None and status != organisation.status:
        organisation.status = status
        if status == "suspended":
            member_ids = await db.execute(
                select(Membership.user_id).where(Membership.organisation_id == organisation.id)
            )
            for user_id in member_ids.scalars():
                await revoke_user_sessions(db, user_id, now)
        logger.info(
            "organisation_status_changed",
            extra={"organisation_id": str(organisation.id), "status": status},
        )
    organisation.updated_at = now
    await db.commit()
    return organisation
