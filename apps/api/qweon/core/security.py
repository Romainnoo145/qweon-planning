"""Wachtwoorden (bcrypt) en ondoorzichtige tokens (sha256-digest)."""

import asyncio
import hashlib
import secrets

import bcrypt

# bcrypt verwerkt maximaal 72 bytes; langer weigeren we aan de rand (schema's).
PASSWORD_MIN_CHARS = 12
PASSWORD_MAX_BYTES = 72

# Vergelijkingshash zodat een onbekend e-mailadres even lang duurt als een fout wachtwoord.
_DUMMY_HASH = bcrypt.hashpw(b"qweon-timing-equaliser", bcrypt.gensalt(rounds=12))


def _hash(password: str, rounds: int) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=rounds)).decode("ascii")


def _verify(password: str, password_hash: str | None) -> bool:
    candidate = password.encode("utf-8")
    if password_hash is None:
        bcrypt.checkpw(candidate, _DUMMY_HASH)
        return False
    return bcrypt.checkpw(candidate, password_hash.encode("ascii"))


async def hash_password(password: str, rounds: int) -> str:
    return await asyncio.to_thread(_hash, password, rounds)


async def verify_password(password: str, password_hash: str | None) -> bool:
    return await asyncio.to_thread(_verify, password, password_hash)


def new_token() -> tuple[str, str]:
    """Geeft (ruwe token voor de gebruiker, digest voor de database)."""
    raw = secrets.token_urlsafe(32)
    return raw, token_digest(raw)


def token_digest(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def password_problem(password: str) -> str | None:
    if len(password) < PASSWORD_MIN_CHARS:
        return f"Gebruik minimaal {PASSWORD_MIN_CHARS} tekens."
    if len(password.encode("utf-8")) > PASSWORD_MAX_BYTES:
        return "Dit wachtwoord is te lang."
    return None
