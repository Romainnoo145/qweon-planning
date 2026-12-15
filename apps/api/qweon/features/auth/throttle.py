"""Grens op mislukte pogingen, atomisch in Postgres (geldt over alle workers)."""

import hashlib
from datetime import datetime, timedelta

from sqlalchemy import case, delete
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.features.auth.models import AuthThrottle


def throttle_key(scope: str, value: str) -> str:
    return hashlib.sha256(f"{scope}:{value}".encode()).hexdigest()


async def is_blocked(
    db: AsyncSession, key: str, now: datetime, limit: int, window: timedelta
) -> bool:
    row = await db.get(AuthThrottle, key, populate_existing=True)
    return row is not None and row.window_started_at > now - window and row.failures >= limit


async def record_failure(db: AsyncSession, key: str, now: datetime, window: timedelta) -> None:
    expired = AuthThrottle.window_started_at <= now - window
    stmt = insert(AuthThrottle).values(key=key, window_started_at=now, failures=1)
    stmt = stmt.on_conflict_do_update(
        index_elements=[AuthThrottle.key],
        set_={
            "failures": case((expired, 1), else_=AuthThrottle.failures + 1),
            "window_started_at": case((expired, now), else_=AuthThrottle.window_started_at),
        },
    )
    await db.execute(stmt)


async def clear(db: AsyncSession, key: str) -> None:
    await db.execute(delete(AuthThrottle).where(AuthThrottle.key == key))
