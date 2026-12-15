"""Gebruikers van de eigen organisatie (alleen beheerders)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Request, status

from qweon.core.db import DbSession
from qweon.core.roles import Principal, Role
from qweon.features.auth.access import require
from qweon.features.organisation import members
from qweon.features.organisation.members import MemberInvite, MemberOut, MemberUpdate

router = APIRouter(prefix="/api/organisation", tags=["organisation"])

OrgAdmin = Annotated[Principal, Depends(require(Role.ORG_ADMIN))]


@router.get("/members")
async def list_members(principal: OrgAdmin, db: DbSession) -> list[MemberOut]:
    return await members.list_members(db, principal)


@router.post("/members", status_code=status.HTTP_201_CREATED)
async def invite_member(
    body: MemberInvite, principal: OrgAdmin, request: Request, db: DbSession
) -> MemberOut:
    state = request.app.state
    return await members.invite(db, state.settings, state.mail, principal, state.clock.now(), body)


@router.patch("/members/{user_id}")
async def update_member(
    user_id: uuid.UUID, body: MemberUpdate, principal: OrgAdmin, request: Request, db: DbSession
) -> MemberOut:
    return await members.update_member(
        db, principal, request.app.state.clock.now(), user_id, body
    )


@router.post("/members/{user_id}/invitation", status_code=status.HTTP_202_ACCEPTED)
async def resend_invitation(
    user_id: uuid.UUID, principal: OrgAdmin, request: Request, db: DbSession
) -> None:
    state = request.app.state
    await members.resend_invitation(
        db, state.settings, state.mail, principal, state.clock.now(), user_id
    )


@router.delete("/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_member(user_id: uuid.UUID, principal: OrgAdmin, request: Request, db: DbSession) -> None:
    await members.remove_member(db, principal, request.app.state.clock.now(), user_id)


@router.post("/members/{user_id}/password-reset", status_code=status.HTTP_202_ACCEPTED)
async def reset_member_password(user_id: uuid.UUID, principal: OrgAdmin, request: Request, db: DbSession) -> None:
    state = request.app.state
    await members.reset_member_password(db, state.settings, state.mail, principal, state.clock.now(), user_id)
