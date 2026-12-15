"""Alembic-omgeving (async). Alembic is de enige schema-autoriteit: geen create_all in de app."""

import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy.engine import Connection
from qweon.core.db import make_engine

from qweon.core.settings import load_settings
from qweon.models import metadata

config = context.config
if config.config_file_name is not None:
    # Laat bestaande loggers (zoals "qweon") aan staan; de standaard zet ze stil uit.
    fileConfig(config.config_file_name, disable_existing_loggers=False)


def _url() -> str:
    override = config.attributes.get("database_url")
    if override:
        return str(override)
    return load_settings().database_url.get_secret_value()


def run_migrations_offline() -> None:
    context.configure(url=_url(), target_metadata=metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()


def _run(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online() -> None:
    engine = make_engine(_url())
    async with engine.connect() as connection:
        await connection.run_sync(_run)
    await engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())
