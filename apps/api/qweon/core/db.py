"""Database: declaratieve basis, engine en sessie per verzoek."""

from collections.abc import AsyncIterator
from datetime import datetime
import ssl
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import DateTime, MetaData, URL, make_url
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)
    type_annotation_map = {datetime: DateTime(timezone=True)}


def connection_options(value: str) -> tuple[URL, dict]:
    url = make_url(value)
    if url.drivername in ('postgres', 'postgresql'):
        url = url.set(drivername='postgresql+asyncpg')
    options = {}
    if url.query.get('sslmode'):
        if url.query['sslmode'] not in ('require', 'verify-ca', 'verify-full'):
            raise ValueError('Gebruik geverifieerde TLS voor een beheerde database.')
        options['ssl'] = ssl.create_default_context()
        url = url.difference_update_query(['sslmode', 'channel_binding'])
    return url, options


def make_engine(url: str) -> AsyncEngine:
    target, options = connection_options(url)
    return create_async_engine(target, connect_args=options, pool_pre_ping=True, pool_size=3, max_overflow=2)


def make_session_factory(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(engine, expire_on_commit=False)


async def get_db(request: Request) -> AsyncIterator[AsyncSession]:
    factory: async_sessionmaker[AsyncSession] = request.app.state.sessions
    async with factory() as session:
        yield session


DbSession = Annotated[AsyncSession, Depends(get_db)]
