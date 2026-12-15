"""Bewaartermijnen (taak 16): verlopen of ingetrokken sessies, gebruikte of verlopen linktokens en
oude teller-rijen worden na 30 dagen verwijderd; al het andere blijft staan."""

import uuid
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.core.roles import Role
from qweon.features.auth.models import AuthSession, AuthThrottle, AuthToken
from qweon.features.auth.retention import RETENTION, purge_expired
from tests.factories import make_user

DAY = timedelta(days=1)


def _session(user_id: uuid.UUID, created, expires, revoked=None) -> AuthSession:
    return AuthSession(
        user_id=user_id,
        token_hash=uuid.uuid4().hex + uuid.uuid4().hex,
        kind="web",
        created_at=created,
        expires_at=expires,
        revoked_at=revoked,
    )


def _token(user_id: uuid.UUID, created, expires, used=None) -> AuthToken:
    return AuthToken(
        user_id=user_id,
        purpose="invite",
        token_hash=uuid.uuid4().hex + uuid.uuid4().hex,
        created_at=created,
        expires_at=expires,
        used_at=used,
    )


async def _count(db: AsyncSession, model) -> int:
    return (await db.execute(select(func.count()).select_from(model))).scalar_one()


async def test_purge_removes_only_what_is_past_the_retention_period(
    db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    user = await make_user(db, clock, email="bewaar@a.nl", role=Role.PLATFORM_ADMIN)
    now = clock.now()
    old = now - RETENTION - 5 * DAY
    recent = now - RETENTION + DAY
    db.add_all(
        [
            _session(user.id, old, old + DAY),  # verlopen, lang geleden: weg
            _session(user.id, old, now + DAY, revoked=old),  # lang geleden ingetrokken: weg
            _session(user.id, recent, recent + DAY),  # verlopen, maar recent: blijft (onderzoek)
            _session(user.id, now, now + 30 * DAY),  # actief: blijft
            _token(user.id, old, old + DAY),  # verlopen, lang geleden: weg
            _token(user.id, old, now + DAY, used=old),  # lang geleden gebruikt: weg
            _token(user.id, now, now + DAY),  # openstaande uitnodiging: blijft
            AuthThrottle(key="a" * 64, window_started_at=old, failures=3),  # oud: weg
            AuthThrottle(key="b" * 64, window_started_at=now, failures=1),  # lopend: blijft
        ]
    )
    await db.commit()

    # Act
    result = await purge_expired(db, now)

    # Assert
    assert result == {"sessions": 2, "tokens": 2, "throttle": 1}
    assert await _count(db, AuthSession) == 2
    assert await _count(db, AuthToken) == 1
    assert await _count(db, AuthThrottle) == 1


async def test_purge_twice_is_harmless(db: AsyncSession, clock: FakeClock) -> None:
    # Arrange
    user = await make_user(db, clock, email="twee@a.nl", role=Role.PLATFORM_ADMIN)
    old = clock.now() - RETENTION - 5 * DAY
    db.add(_session(user.id, old, old + DAY))
    await db.commit()

    # Act
    first = await purge_expired(db, clock.now())
    second = await purge_expired(db, clock.now())

    # Assert
    assert first["sessions"] == 1
    assert second == {"sessions": 0, "tokens": 0, "throttle": 0}


async def test_something_that_expired_exactly_at_the_boundary_stays(
    db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange: precies op de grens telt nog als binnen de bewaartermijn.
    user = await make_user(db, clock, email="grens@a.nl", role=Role.PLATFORM_ADMIN)
    boundary = clock.now() - RETENTION
    db.add(_session(user.id, boundary - DAY, boundary))
    await db.commit()

    # Act
    result = await purge_expired(db, clock.now())

    # Assert
    assert result["sessions"] == 0
    assert await _count(db, AuthSession) == 1
