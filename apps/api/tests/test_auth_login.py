from datetime import timedelta

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.core.roles import Role
from tests.factories import PASSWORD, login, make_org, make_user


async def test_planner_logs_in_with_session_cookie(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org = await make_org(db, clock, "Van Dijk Transport")
    await make_user(db, clock, email="planner@vandijk.nl", role=Role.PLANNER, organisation=org)

    # Act
    response = await login(client, "Planner@VanDijk.nl")
    me = await client.get("/api/auth/me")

    # Assert
    assert response.status_code == 200
    assert response.json()["role"] == "planner"
    assert response.json()["organisation"]["name"] == "Van Dijk Transport"
    cookie = response.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie and "path=/api" in cookie
    assert me.status_code == 200
    assert me.json()["email"] == "planner@vandijk.nl"


async def test_wrong_password_and_unknown_email_look_identical(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org = await make_org(db, clock)
    await make_user(db, clock, email="planner@a.nl", role=Role.PLANNER, organisation=org)

    # Act
    wrong = await login(client, "planner@a.nl", "fout-wachtwoord-123")
    unknown = await login(client, "niemand@a.nl", "fout-wachtwoord-123")

    # Assert
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()
    assert wrong.json()["detail"]["code"] == "invalid_credentials"


@pytest.mark.parametrize("case", ["inactive_user", "suspended_org", "invited_without_password"])
async def test_blocked_accounts_cannot_log_in(
    case: str, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org = await make_org(db, clock, status="suspended" if case == "suspended_org" else "active")
    await make_user(
        db,
        clock,
        email="planner@a.nl",
        role=Role.PLANNER,
        organisation=org,
        active=case != "inactive_user",
        password=None if case == "invited_without_password" else PASSWORD,
    )

    # Act
    response = await login(client, "planner@a.nl")

    # Assert
    assert response.status_code == 401
    assert "set-cookie" not in response.headers


async def test_driver_is_sent_to_the_app_only_after_correct_password(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org = await make_org(db, clock)
    await make_user(db, clock, email="chauffeur@a.nl", role=Role.DRIVER, organisation=org)

    # Act
    correct = await login(client, "chauffeur@a.nl")
    wrong = await login(client, "chauffeur@a.nl", "fout-wachtwoord-123")

    # Assert
    assert correct.status_code == 403
    assert correct.json()["detail"]["code"] == "driver_uses_app"
    assert "set-cookie" not in correct.headers
    assert wrong.status_code == 401


async def test_login_is_throttled_after_five_failures_until_window_passes(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org = await make_org(db, clock)
    await make_user(db, clock, email="planner@a.nl", role=Role.PLANNER, organisation=org)
    for _ in range(5):
        await login(client, "planner@a.nl", "fout-wachtwoord-123")

    # Act
    blocked = await login(client, "planner@a.nl")
    clock.advance(timedelta(minutes=16))
    after_window = await login(client, "planner@a.nl")

    # Assert
    assert blocked.status_code == 429
    assert blocked.headers["retry-after"] == "900"
    assert after_window.status_code == 200


async def test_validation_errors_never_echo_the_password(client: httpx.AsyncClient) -> None:
    # Act
    response = await client.post(
        "/api/auth/login", json={"email": "geen-email", "password": "NIET-ECHT-testwachtwoord"}
    )

    # Assert
    assert response.status_code == 422
    assert "NIET-ECHT-testwachtwoord" not in response.text
