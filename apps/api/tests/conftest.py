"""Tests draaien tegen een echte Postgres (TEST_DATABASE_URL), met een verse database per run.

Lokaal: npm run dev:prepare && npm run dev:db. Ontbreekt de database, dan faalt de run
bewust in plaats van stil over te slaan.
"""

import asyncio
import os
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pytest
from alembic import command
from alembic.config import Config
from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import make_url, text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from fastapi import FastAPI

from qweon.core.clock import FakeClock
from qweon.core.settings import Settings
from qweon.features.mail.sender import MemoryMailSender
from qweon.main import create_app
from qweon.models import metadata

API_DIR = Path(__file__).resolve().parents[1]
START = datetime(2026, 9, 24, 8, 0, tzinfo=UTC)


class _TestEnv(BaseSettings):
    model_config = SettingsConfigDict(env_file=os.environ.get("QWEON_ENV_FILE"), extra="ignore")
    test_database_url: SecretStr | None = None


async def _recreate_database(url: str) -> None:
    target = make_url(url)
    admin = create_async_engine(target.set(database="postgres"), isolation_level="AUTOCOMMIT")
    async with admin.connect() as connection:
        await connection.execute(text(f'DROP DATABASE IF EXISTS "{target.database}" WITH (FORCE)'))
        await connection.execute(text(f'CREATE DATABASE "{target.database}"'))
    await admin.dispose()


@pytest.fixture(scope="session")
def database_url() -> str:
    secret = _TestEnv().test_database_url
    if secret is None:
        pytest.fail("TEST_DATABASE_URL ontbreekt. Draai: npm run dev:prepare && npm run dev:db")
    url = secret.get_secret_value()
    if not make_url(url).database or not make_url(url).database.endswith("_test"):
        pytest.fail("TEST_DATABASE_URL moet naar een database eindigend op _test wijzen.")
    asyncio.run(_recreate_database(url))
    _migrate(url)
    return url


def _migrate(url: str) -> None:
    config = Config(str(API_DIR / "alembic.ini"))
    config.attributes["database_url"] = url
    command.upgrade(config, "head")


@pytest.fixture(scope="session")
def demo_database_url(database_url: str) -> str:
    """Eigen wegwerpdatabase met het verplichte voorvoegsel `qweon_demo_`, naast de testdatabase.

    De demo-inrichting weigert elke database waarvan de naam niet met `qweon_demo_` begint; zo
    toetsen de seedtests die echte bewaking in plaats van een uitzondering voor tests.
    """
    target = make_url(database_url)
    url = target.set(database=f"qweon_demo_{target.database}").render_as_string(hide_password=False)
    asyncio.run(_recreate_database(url))
    _migrate(url)
    return url


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock(START)


@pytest.fixture
def mail() -> MemoryMailSender:
    return MemoryMailSender()


@pytest.fixture
def settings(database_url: str) -> Settings:
    return Settings(
        _env_file=None,
        app_env="test",
        database_url=SecretStr(database_url),
        web_base_url="http://web.test",
        bcrypt_rounds=4,
        mail_mode="memory",
        log_level="INFO",
    )


@pytest.fixture
async def app(settings: Settings, clock: FakeClock, mail: MemoryMailSender) -> AsyncIterator[FastAPI]:
    application = create_app(settings=settings, clock=clock, mail=mail)
    tables = ", ".join(f'"{table.name}"' for table in reversed(metadata.sorted_tables))
    async with application.state.engine.begin() as connection:
        await connection.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
    yield application
    await application.state.engine.dispose()


@pytest.fixture
async def db(app: FastAPI) -> AsyncIterator[AsyncSession]:
    async with app.state.sessions() as session:
        yield session


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as http:
        yield http
