"""Gebruikers van de eigen organisatie (beheerders en planners) beheren door een beheerder.

Chauffeurs staan niet in deze lijst; die beheert de planner onder Beheer.
Regels: je wijzigt je eigen account hier niet, en er blijft altijd minstens één actieve
beheerder over.
"""

import logging
import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from sqlalchemy import Select, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError, not_found
from qweon.core.roles import Principal, Role
from qweon.core.scoping import scoped_select
from qweon.core.settings import Settings
from qweon.features.auth.models import AuthToken, Membership, Organisation, User
from qweon.features.auth.service import revoke_user_sessions, send_invitation, send_password_reset
from qweon.features.mail.sender import MailSender
from qweon.features.platform.service import invite_member

logger = logging.getLogger("qweon.organisation")

MemberRole = Literal["org_admin", "planner"]


class MemberInvite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    name: str = Field(max_length=200)
    role: MemberRole

    @field_validator("email", mode="after")
    @classmethod
    def _email(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Vul een naam in.")
        return value


class MemberUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: MemberRole | None = None
    active: bool | None = None
    name: str | None = Field(default=None, max_length=200)

    @field_validator("name")
    @classmethod
    def _name(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("Vul een naam in.")
        return value.strip() if value is not None else None


class MemberOut(BaseModel):
    user_id: uuid.UUID = Field(serialization_alias="userId")
    name: str
    email: str
    role: Role
    active: bool
    invitation_pending: bool = Field(serialization_alias="invitationPending")


def _out(membership: Membership, user: User) -> MemberOut:
    return MemberOut(
        user_id=user.id,
        name=user.name,
        email=user.email,
        role=Role(membership.role),
        active=user.is_active,
        invitation_pending=user.password_hash is None,
    )


def _members(principal: Principal) -> Select[Any]:
    return (
        scoped_select(Membership, principal)
        .join(User, User.id == Membership.user_id)
        .add_columns(User)
        .where(Membership.role != Role.DRIVER.value)
    )


async def list_members(db: AsyncSession, principal: Principal) -> list[MemberOut]:
    rows = await db.execute(_members(principal).order_by(func.lower(User.name), User.id))
    return [_out(membership, user) for membership, user in rows.tuples()]


async def invite(
    db: AsyncSession,
    settings: Settings,
    mail: MailSender,
    principal: Principal,
    now: datetime,
    data: MemberInvite,
) -> MemberOut:
    user = await invite_member(
        db,
        settings,
        mail,
        now,
        principal.require_organisation(),
        data.email,
        data.name,
        Role(data.role),
    )
    membership, found = await _locked_member(db, principal, user.id)
    return _out(membership, found)


async def _locked_member(
    db: AsyncSession, principal: Principal, user_id: uuid.UUID
) -> tuple[Membership, User]:
    row = (
        await db.execute(_members(principal).where(User.id == user_id).with_for_update().execution_options(populate_existing=True))
    ).tuples().one_or_none()
    if row is None:
        raise not_found("Deze gebruiker")
    return row


async def _active_admins(db: AsyncSession, principal: Principal) -> int:
    rows = await db.execute(
        _members(principal).where(
            Membership.role == Role.ORG_ADMIN.value, User.is_active.is_(True)
        )
    )
    return len(rows.all())


async def update_member(
    db: AsyncSession, principal: Principal, now: datetime, user_id: uuid.UUID, data: MemberUpdate
) -> MemberOut:
    await _lock_team(db, principal)
    if user_id == principal.user_id:
        raise DomainError(
            409, "own_account", "Je eigen rol of toegang kan alleen een andere beheerder wijzigen."
        )
    membership, user = await _locked_member(db, principal, user_id)
    loses_admin = membership.role == Role.ORG_ADMIN.value and (
        (data.role is not None and data.role != Role.ORG_ADMIN.value) or data.active is False
    )
    if loses_admin and user.is_active and await _active_admins(db, principal) <= 1:
        raise DomainError(409, "last_admin", "Er moet minstens één actieve beheerder blijven.")
    if data.name is not None:
        user.name = data.name
    if data.role is not None:
        membership.role = data.role
    if data.active is not None and data.active != user.is_active:
        user.is_active = data.active
        if not data.active:
            await revoke_user_sessions(db, user.id, now)
    user.updated_at = now
    await db.commit()
    logger.info("member_updated", extra={"user_id": str(user.id)})
    return _out(membership, user)


async def resend_invitation(
    db: AsyncSession,
    settings: Settings,
    mail: MailSender,
    principal: Principal,
    now: datetime,
    user_id: uuid.UUID,
) -> None:
    _, user = await _locked_member(db, principal, user_id)
    if user.password_hash is not None:
        raise DomainError(409, "already_active", "Deze gebruiker heeft zijn account al geactiveerd.")
    await send_invitation(db, settings, mail, now, user)


async def _lock_team(db: AsyncSession, principal: Principal) -> None:
    # Serialise membership changes per organisation, then recheck the acting admin.
    await db.execute(select(Organisation.id).where(Organisation.id == principal.require_organisation()).with_for_update())
    actor = (await db.execute(_members(principal).where(User.id == principal.user_id, User.is_active.is_(True), Membership.role == Role.ORG_ADMIN.value))).first()
    if actor is None:
        raise DomainError(403, "admin_required", "Je hebt geen beheertoegang meer. Vernieuw de pagina.")


async def remove_member(db: AsyncSession, principal: Principal, now: datetime, user_id: uuid.UUID) -> None:
    await _lock_team(db, principal)
    if user_id == principal.user_id:
        raise DomainError(409, "own_account", "Je kunt jezelf niet uit het team verwijderen.")
    membership, user = await _locked_member(db, principal, user_id)
    if membership.role == Role.ORG_ADMIN.value and user.is_active and await _active_admins(db, principal) <= 1:
        raise DomainError(409, "last_admin", "Er moet minstens één actieve beheerder blijven.")
    await revoke_user_sessions(db, user.id, now)
    await db.execute(update(AuthToken).where(AuthToken.user_id == user.id, AuthToken.used_at.is_(None)).values(used_at=now))
    user.is_active = False
    user.password_hash = None
    user.email = f"removed-{user.id}@removed.invalid"
    user.updated_at = now
    await db.delete(membership)
    # Keep user id/name for existing audit/route references, but remove login and contact address.
    await db.commit()
    logger.info("member_removed", extra={"user_id": str(user.id), "actor_id": str(principal.user_id)})


async def reset_member_password(db: AsyncSession, settings: Settings, mail: MailSender, principal: Principal, now: datetime, user_id: uuid.UUID) -> None:
    await _lock_team(db, principal)
    _, user = await _locked_member(db, principal, user_id)
    if not user.is_active or user.password_hash is None:
        raise DomainError(409, "member_not_active", "Alleen een geactiveerd teamlid kan een herstellink ontvangen. Verstuur bij een open uitnodiging de uitnodiging opnieuw.")
    await send_password_reset(db, settings, mail, now, user)
