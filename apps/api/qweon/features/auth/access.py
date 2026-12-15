"""Toegang per route: standaard dicht. Iedere route declareert `public` of `require(...)`.

Sessie-token via `Authorization: Bearer` (chauffeursapp) of de httpOnly-cookie (web).
Bij de cookie eisen muterende verzoeken de header X-Qweon-Client: een eigen header dwingt
een CORS-preflight af, zodat een andere site geen verzoeken namens de gebruiker kan doen.
"""

from collections.abc import Awaitable, Callable
from typing import Any

from fastapi import HTTPException, Request, status
from sqlalchemy import select

from qweon.core.db import DbSession
from qweon.core.roles import Principal, Role
from qweon.core.security import token_digest
from qweon.features.auth.models import AuthSession, Membership, Organisation, User

SESSION_COOKIE = "qweon_session"
CLIENT_HEADER = "x-qweon-client"
_SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


def _unauthenticated() -> HTTPException:
    return HTTPException(
        status.HTTP_401_UNAUTHORIZED,
        detail="Log opnieuw in.",
        headers={"WWW-Authenticate": "Bearer"},
    )


def _read_token(request: Request) -> str | None:
    header = request.headers.get("authorization", "")
    if header.lower().startswith("bearer "):
        return header[7:].strip() or None
    cookie = request.cookies.get(SESSION_COOKIE)
    if cookie and request.method not in _SAFE_METHODS and CLIENT_HEADER not in request.headers:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Verzoek geweigerd.")
    return cookie or None


async def resolve_principal(request: Request, db: DbSession) -> Principal | None:
    raw = _read_token(request)
    if raw is None:
        return None
    now = request.app.state.clock.now()
    result = await db.execute(
        select(AuthSession, User, Membership, Organisation)
        .join(User, User.id == AuthSession.user_id)
        .outerjoin(Membership, Membership.user_id == User.id)
        .outerjoin(Organisation, Organisation.id == Membership.organisation_id)
        .where(AuthSession.token_hash == token_digest(raw))
    )
    row = result.one_or_none()
    if row is None:
        return None
    session, user, membership, organisation = row
    if session.revoked_at is not None or session.expires_at <= now or not user.is_active:
        return None
    if user.is_platform_admin:
        role, organisation_id = Role.PLATFORM_ADMIN, None
    elif membership is not None and organisation is not None and organisation.status == "active":
        role, organisation_id = Role(membership.role), organisation.id
    else:
        return None
    if (session.kind == "driver") != (role == Role.DRIVER):
        return None
    return Principal(
        user_id=user.id,
        session_id=session.id,
        role=role,
        organisation_id=organisation_id,
        email=user.email,
        name=user.name,
    )


def require(*roles: Role) -> Callable[..., Awaitable[Principal]]:
    """Dependency die een ingelogde gebruiker met een van deze rollen eist."""
    if not roles:
        raise ValueError("require() heeft minstens één rol nodig")
    allowed = frozenset(roles)

    async def dependency(request: Request, db: DbSession) -> Principal:
        principal = await resolve_principal(request, db)
        if principal is None:
            raise _unauthenticated()
        if principal.role not in allowed:
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Geen toegang.")
        return principal

    policy: Any = dependency
    policy.qweon_policy = "roles:" + ",".join(sorted(role.value for role in allowed))
    return dependency


async def public() -> None:
    """Markeert een route bewust als openbaar."""


_public: Any = public
_public.qweon_policy = "public"
