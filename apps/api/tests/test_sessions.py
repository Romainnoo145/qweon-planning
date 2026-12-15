from datetime import timedelta

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.core.roles import Role
from qweon.features.auth.access import SESSION_COOKIE
from qweon.features.auth.service import revoke_user_sessions
from tests.factories import bearer, login, make_org, make_session, make_user

CLIENT = {"X-Qweon-Client": "web"}


async def test_logout_revokes_the_session_even_if_the_cookie_is_replayed(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org = await make_org(db, clock)
    await make_user(db, clock, email="planner@a.nl", role=Role.PLANNER, organisation=org)
    await login(client, "planner@a.nl")
    token = client.cookies.get(SESSION_COOKIE)
    assert token

    # Act
    logout = await client.post("/api/auth/logout", headers=CLIENT)
    replay = await client.get("/api/auth/me", headers=bearer(token))

    # Assert
    assert logout.status_code == 204
    assert replay.status_code == 401


async def test_session_expires_after_its_lifetime(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org = await make_org(db, clock)
    user = await make_user(db, clock, email="planner@a.nl", role=Role.PLANNER, organisation=org)
    token = await make_session(db, clock, user, hours=12)

    # Act
    before = await client.get("/api/auth/me", headers=bearer(token))
    clock.advance(timedelta(hours=12, seconds=1))
    after = await client.get("/api/auth/me", headers=bearer(token))

    # Assert
    assert before.status_code == 200
    assert after.status_code == 401


async def test_cookie_mutations_require_the_client_header(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org = await make_org(db, clock)
    await make_user(db, clock, email="planner@a.nl", role=Role.PLANNER, organisation=org)
    await login(client, "planner@a.nl")

    # Act
    without_header = await client.post("/api/auth/logout")
    with_header = await client.post("/api/auth/logout", headers=CLIENT)

    # Assert
    assert without_header.status_code == 403
    assert with_header.status_code == 204


async def test_revoking_all_sessions_logs_the_user_out_everywhere(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org = await make_org(db, clock)
    user = await make_user(db, clock, email="planner@a.nl", role=Role.PLANNER, organisation=org)
    first = await make_session(db, clock, user)
    second = await make_session(db, clock, user)

    # Act
    await revoke_user_sessions(db, user.id, clock.now())
    await db.commit()
    responses = [await client.get("/api/auth/me", headers=bearer(t)) for t in (first, second)]

    # Assert
    assert [r.status_code for r in responses] == [401, 401]


async def test_driver_session_is_not_accepted_by_web_endpoints(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org = await make_org(db, clock)
    driver = await make_user(db, clock, email="chauffeur@a.nl", role=Role.DRIVER, organisation=org)
    token = await make_session(db, clock, driver, kind="driver")

    # Act
    response = await client.get("/api/auth/me", headers=bearer(token))

    # Assert
    assert response.status_code == 403


async def test_unknown_or_malformed_tokens_are_unauthenticated(client: httpx.AsyncClient) -> None:
    # Act
    responses = [
        await client.get("/api/auth/me", headers=bearer("x" * 43)),
        await client.get("/api/auth/me", headers={"Authorization": "Bearer "}),
        await client.get("/api/auth/me"),
    ]

    # Assert
    assert [r.status_code for r in responses] == [401, 401, 401]
