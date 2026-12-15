"""Bewaartermijnen voor inloggegevens (taak 16, zie COMPLIANCE.md).

Een verlopen of ingetrokken sessie, een gebruikte of verlopen linktoken en een verlopen teller voor
inlogpogingen zijn na RETENTION niet meer nodig. De periode laat ruimte voor onderzoek bij een
incident ("is er ingelogd vanaf ..."). Alleen gehashte waarden en tijdstippen, maar wel gekoppeld
aan een gebruiker, dus persoonsgegevens die niet langer bewaard mogen worden dan nodig.

Draai dagelijks: `python -m qweon.cli purge-expired` (deployment/backup/systemd/qweon-retention.timer).
"""

from datetime import datetime, timedelta

from sqlalchemy import delete, or_
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.features.auth.models import AuthSession, AuthThrottle, AuthToken

RETENTION = timedelta(days=30)


async def purge_expired(db: AsyncSession, now: datetime) -> dict[str, int]:
    """Verwijdert wat ouder is dan de bewaartermijn; herhalen is onschadelijk. Eén transactie."""
    cutoff = now - RETENTION
    sessions = await db.execute(
        delete(AuthSession).where(
            or_(
                AuthSession.expires_at < cutoff,
                AuthSession.revoked_at < cutoff,
            )
        )
    )
    tokens = await db.execute(
        delete(AuthToken).where(or_(AuthToken.expires_at < cutoff, AuthToken.used_at < cutoff))
    )
    throttle = await db.execute(delete(AuthThrottle).where(AuthThrottle.window_started_at < cutoff))
    await db.commit()
    return {
        "sessions": sessions.rowcount,
        "tokens": tokens.rowcount,
        "throttle": throttle.rowcount,
    }
