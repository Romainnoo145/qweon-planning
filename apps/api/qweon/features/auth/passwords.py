"""Authenticated password changes, with current-password verification and session revocation."""
from datetime import datetime, timedelta
import logging
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from qweon.core.errors import DomainError
from qweon.core.roles import Principal
from qweon.core.security import hash_password, verify_password
from qweon.core.settings import Settings
from qweon.features.auth import throttle
from qweon.features.auth.models import AuthSession, AuthToken, User
from qweon.features.auth.service import AuthError, THROTTLED, revoke_user_sessions
logger = logging.getLogger("qweon.auth")

async def change_password(db: AsyncSession, settings: Settings, now: datetime, principal: Principal, current: str, password: str) -> None:
    user = (await db.execute(select(User).where(User.id == principal.user_id).with_for_update()
        .execution_options(populate_existing=True))).scalar_one()
    session = (await db.execute(select(AuthSession.id).where(
        AuthSession.id == principal.session_id, AuthSession.user_id == user.id,
        AuthSession.revoked_at.is_(None), AuthSession.expires_at > now,
    ))).scalar_one_or_none()
    if not user.is_active or session is None:
        raise DomainError(401, "session_expired", "Je sessie is verlopen. Log opnieuw in.")
    key = throttle.throttle_key("change-password-user", str(user.id))
    window = timedelta(minutes=settings.throttle_window_minutes)
    if await throttle.is_blocked(db, key, now, settings.login_max_failures_per_email, window):
        raise AuthError(*THROTTLED)
    if not await verify_password(current, user.password_hash):
        await throttle.record_failure(db, key, now, window)
        await db.commit()
        raise DomainError(422, "current_password_invalid", "Je huidige wachtwoord klopt niet.")
    user.password_hash = await hash_password(password, settings.bcrypt_rounds)
    user.updated_at = now
    await throttle.clear(db, key)
    await revoke_user_sessions(db, user.id, now)
    await db.execute(update(AuthToken).where(AuthToken.user_id == user.id, AuthToken.used_at.is_(None)).values(used_at=now))
    await db.commit()
    logger.info("password_changed", extra={"user_id": str(user.id)})
