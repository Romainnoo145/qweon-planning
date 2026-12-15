"""Auth-endpoints voor de webwerkplek (chauffeurs loggen in via /api/driver, taak 8)."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from qweon.core.db import DbSession
from qweon.core.roles import Principal, Role
from qweon.features.auth import service, passwords
from qweon.features.auth.access import SESSION_COOKIE, public, require
from qweon.features.auth.models import Organisation, User
from qweon.features.demo.service import metadata as demo_metadata
from qweon.features.auth.schemas import (
    AcceptInvitationIn,
    ChangePasswordIn,
    ForgotPasswordIn,
    LoginIn,
    MeOut,
    OrganisationOut,
    ResetPasswordIn,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])

WebUser = Annotated[Principal, Depends(require(Role.PLATFORM_ADMIN, Role.ORG_ADMIN, Role.PLANNER))]


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _raise(error: service.AuthError) -> None:
    code = {
        "invalid_credentials": status.HTTP_401_UNAUTHORIZED,
        "throttled": status.HTTP_429_TOO_MANY_REQUESTS,
        "driver_uses_app": status.HTTP_403_FORBIDDEN,
        "invalid_link": status.HTTP_400_BAD_REQUEST,
    }[error.code]
    headers = {"Retry-After": "900"} if error.code == "throttled" else None
    raise HTTPException(code, detail={"code": error.code, "message": error.message}, headers=headers)


def _me(user: User, role: Role, organisation: Organisation | None) -> MeOut:
    return MeOut(
        id=user.id,
        email=user.email,
        name=user.name,
        avatar_url=f"/api/auth/avatar?v={user.avatar_revision}" if user.avatar_revision else None,
        role=role.value,
        organisation=OrganisationOut(id=organisation.id, name=organisation.name)
        if organisation
        else None,
    )


@router.post("/login", dependencies=[Depends(public)])
async def login(body: LoginIn, request: Request, response: Response, db: DbSession) -> MeOut:
    settings = request.app.state.settings
    now = request.app.state.clock.now()
    try:
        issued = await service.login_web(
            db, settings, now, body.email, body.password, _client_ip(request)
        )
    except service.AuthError as error:
        _raise(error)
        raise
    response.set_cookie(
        SESSION_COOKIE,
        issued.token,
        max_age=int((issued.expires_at - now).total_seconds()),
        httponly=True,
        secure=settings.cookie_secure,
        samesite="strict",
        path="/api",
    )
    identity = issued.identity
    result = _me(identity.user, identity.role, identity.organisation)
    result.demo = await demo_metadata(db, settings, identity.organisation.id if identity.organisation else None)
    return result


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(principal: WebUser, request: Request, response: Response, db: DbSession) -> None:
    await service.revoke_session(db, principal.session_id, request.app.state.clock.now())
    response.delete_cookie(SESSION_COOKIE, path="/api")


@router.get("/me")
async def me(principal: WebUser, request: Request, db: DbSession) -> MeOut:
    user = await db.get(User, principal.user_id)
    identity = await service.load_identity(db, user) if user else None
    if identity is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Log opnieuw in.")
    result = _me(identity.user, identity.role, identity.organisation)
    result.demo = await demo_metadata(db, request.app.state.settings, principal.organisation_id)
    return result


@router.post(
    "/password/forgot", status_code=status.HTTP_202_ACCEPTED, dependencies=[Depends(public)]
)
async def forgot_password(body: ForgotPasswordIn, request: Request, db: DbSession) -> None:
    state = request.app.state
    await service.request_password_reset(
        db, state.settings, state.mail, state.clock.now(), body.email, _client_ip(request)
    )


@router.post(
    "/password/reset", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(public)]
)
async def reset_password(body: ResetPasswordIn, request: Request, db: DbSession) -> None:
    state = request.app.state
    try:
        await service.reset_password(
            db, state.settings, state.clock.now(), body.token, body.password
        )
    except service.AuthError as error:
        _raise(error)


@router.post(
    "/invitations/accept",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(public)],
)
async def accept_invitation(body: AcceptInvitationIn, request: Request, db: DbSession) -> None:
    state = request.app.state
    try:
        await service.accept_invitation(
            db, state.settings, state.clock.now(), body.token, body.name, body.password
        )
    except service.AuthError as error:
        _raise(error)


@router.post("/password/change", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(body: ChangePasswordIn, principal: WebUser, request: Request, response: Response, db: DbSession) -> None:
    state = request.app.state
    try:
        await passwords.change_password(db, state.settings, state.clock.now(), principal, body.current_password, body.password)
    except service.AuthError as error:
        _raise(error)
    response.delete_cookie(SESSION_COOKIE, path="/api")
