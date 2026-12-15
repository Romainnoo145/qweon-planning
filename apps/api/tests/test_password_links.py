import re
from datetime import timedelta

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.core.roles import Role
from qweon.core.settings import Settings
from qweon.features.auth.service import send_invitation
from qweon.features.mail.sender import MemoryMailSender
from tests.factories import bearer, login, make_org, make_session, make_user

NEW_PASSWORD = "nieuw-sterk-wachtwoord"


def _token(mail: MemoryMailSender) -> str:
    match = re.search(r"#token=([A-Za-z0-9_-]+)", mail.sent[-1].text)
    assert match, "mail bevat geen link"
    return match.group(1)


async def test_password_reset_replaces_password_and_ends_all_sessions(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock, mail: MemoryMailSender
) -> None:
    # Arrange
    org = await make_org(db, clock)
    user = await make_user(db, clock, email="planner@a.nl", role=Role.PLANNER, organisation=org)
    old_session = await make_session(db, clock, user)

    # Act
    forgot = await client.post("/api/auth/password/forgot", json={"email": "planner@a.nl"})
    reset = await client.post(
        "/api/auth/password/reset", json={"token": _token(mail), "password": NEW_PASSWORD}
    )

    # Assert
    assert forgot.status_code == 202
    assert reset.status_code == 204
    assert mail.sent[-1].to == "planner@a.nl"
    assert "http://web.test/wachtwoord-herstellen#token=" in mail.sent[-1].text
    assert (await client.get("/api/auth/me", headers=bearer(old_session))).status_code == 401
    assert (await login(client, "planner@a.nl")).status_code == 401
    assert (await login(client, "planner@a.nl", NEW_PASSWORD)).status_code == 200


async def test_forgot_password_does_not_reveal_unknown_accounts(
    client: httpx.AsyncClient, mail: MemoryMailSender
) -> None:
    # Act
    response = await client.post("/api/auth/password/forgot", json={"email": "niemand@a.nl"})

    # Assert
    assert response.status_code == 202
    assert mail.sent == []


async def test_reset_link_works_once_and_expires(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock, mail: MemoryMailSender
) -> None:
    # Arrange
    org = await make_org(db, clock)
    await make_user(db, clock, email="planner@a.nl", role=Role.PLANNER, organisation=org)
    await client.post("/api/auth/password/forgot", json={"email": "planner@a.nl"})
    used = _token(mail)
    await client.post("/api/auth/password/reset", json={"token": used, "password": NEW_PASSWORD})
    await client.post("/api/auth/password/forgot", json={"email": "planner@a.nl"})
    expired = _token(mail)
    clock.advance(timedelta(minutes=61))

    # Act
    reuse = await client.post(
        "/api/auth/password/reset", json={"token": used, "password": NEW_PASSWORD}
    )
    late = await client.post(
        "/api/auth/password/reset", json={"token": expired, "password": NEW_PASSWORD}
    )

    # Assert
    assert reuse.status_code == late.status_code == 400
    assert late.json()["detail"]["code"] == "invalid_link"


async def test_weak_new_password_is_rejected(client: httpx.AsyncClient) -> None:
    # Act
    response = await client.post(
        "/api/auth/password/reset", json={"token": "t" * 43, "password": "kort"}
    )

    # Assert
    assert response.status_code == 422
    assert "kort" not in response.text


async def test_forgot_password_is_limited_per_ip(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock, mail: MemoryMailSender
) -> None:
    # Arrange
    org = await make_org(db, clock)
    await make_user(db, clock, email="planner@a.nl", role=Role.PLANNER, organisation=org)

    # Act
    statuses = [
        (await client.post("/api/auth/password/forgot", json={"email": "planner@a.nl"})).status_code
        for _ in range(12)
    ]

    # Assert
    assert set(statuses) == {202}
    assert len(mail.sent) == 10


async def test_invitation_sets_name_and_password_and_newer_invite_replaces_older(
    client: httpx.AsyncClient,
    db: AsyncSession,
    clock: FakeClock,
    mail: MemoryMailSender,
    settings: Settings,
) -> None:
    # Arrange
    org = await make_org(db, clock)
    user = await make_user(
        db, clock, email="beheer@a.nl", role=Role.ORG_ADMIN, organisation=org, password=None
    )
    await send_invitation(db, settings, mail, clock.now(), user)
    first = _token(mail)
    await send_invitation(db, settings, mail, clock.now(), user)
    second = _token(mail)
    body = {"name": "  Anna de Vries ", "password": NEW_PASSWORD}

    # Act
    old = await client.post("/api/auth/invitations/accept", json={**body, "token": first})
    accepted = await client.post("/api/auth/invitations/accept", json={**body, "token": second})
    again = await client.post("/api/auth/invitations/accept", json={**body, "token": second})
    logged_in = await login(client, "beheer@a.nl", NEW_PASSWORD)

    # Assert
    assert old.status_code == 400
    assert accepted.status_code == 204
    assert again.status_code == 400
    assert logged_in.status_code == 200
    assert logged_in.json()["name"] == "Anna de Vries"
    assert logged_in.json()["role"] == "org_admin"
