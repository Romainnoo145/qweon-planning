"""Maakt de e2e-database opnieuw aan (python -m e2e_db, vanuit e2e/support).

Alleen een database met de naam `qweon_e2e` of eindigend op `_e2e`; iets anders weigert het script,
zodat een verkeerde DATABASE_URL nooit de dev- of productiedatabase leegmaakt.
"""

import asyncio
import os
import sys

from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine


async def recreate(url: str) -> None:
    target = make_url(url)
    if not target.database or not target.database.endswith("_e2e"):
        sys.exit(f"Weiger: database {target.database!r} eindigt niet op _e2e.")
    admin = create_async_engine(target.set(database="postgres"), isolation_level="AUTOCOMMIT")
    async with admin.connect() as connection:
        await connection.execute(text(f'DROP DATABASE IF EXISTS "{target.database}" WITH (FORCE)'))
        await connection.execute(text(f'CREATE DATABASE "{target.database}"'))
    await admin.dispose()


if __name__ == "__main__":
    asyncio.run(recreate(os.environ["DATABASE_URL"]))
