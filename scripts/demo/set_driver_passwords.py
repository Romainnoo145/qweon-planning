"""Geeft de chauffeurs van de demo hetzelfde vaste demowachtwoord als de webaccounts.

Alleen voor `npm run demo`: de API kent bewust geen eigen gekozen wachtwoord voor chauffeurs
(alleen een gegenereerd), maar een presentatie heeft een wachtwoord nodig dat na herstarten gelijk
blijft. Weigert alles behalve de database `qweon_demo`. Gebruik:

    DATABASE_URL=... DEMO_PASSWORD=... python set_driver_passwords.py henk@... ahmed@...
"""

import asyncio
import os
import sys

from sqlalchemy import update
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine

from qweon.core.security import hash_password
from qweon.features.auth.models import User

DEMO_DATABASE = "qweon_demo"


async def main(url: str, password: str, emails: list[str]) -> None:
    target = make_url(url)
    if target.database != DEMO_DATABASE:
        sys.exit(f"Weiger: database {target.database!r} is niet {DEMO_DATABASE!r}.")
    password_hash = await hash_password(password, 12)
    engine = create_async_engine(target)
    async with engine.begin() as connection:
        result = await connection.execute(
            update(User).where(User.email.in_(emails)).values(password_hash=password_hash)
        )
    await engine.dispose()
    if result.rowcount != len(emails):
        sys.exit(f"Verwacht {len(emails)} chauffeurs, {result.rowcount} bijgewerkt.")


if __name__ == "__main__":
    asyncio.run(main(os.environ["DATABASE_URL"], os.environ["DEMO_PASSWORD"], sys.argv[1:]))
