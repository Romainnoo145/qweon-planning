"""Maakt de demodatabase opnieuw aan (python reset_db.py, met DATABASE_URL in de omgeving).

Weigert alles behalve een database met de naam `qweon_demo`, zodat een verkeerde DATABASE_URL
nooit de dev- of productiedatabase leegmaakt.
"""

import asyncio
import os
import sys

from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine

DEMO_DATABASE = "qweon_demo"


async def recreate(url: str) -> None:
    target = make_url(url)
    if target.database != DEMO_DATABASE:
        sys.exit(f"Weiger: database {target.database!r} is niet {DEMO_DATABASE!r}.")
    admin = create_async_engine(target.set(database="postgres"), isolation_level="AUTOCOMMIT")
    async with admin.connect() as connection:
        await connection.execute(text(f'DROP DATABASE IF EXISTS "{DEMO_DATABASE}" WITH (FORCE)'))
        await connection.execute(text(f'CREATE DATABASE "{DEMO_DATABASE}"'))
    await admin.dispose()


if __name__ == "__main__":
    asyncio.run(recreate(os.environ["DATABASE_URL"]))
