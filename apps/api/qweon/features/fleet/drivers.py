"""Chauffeurs, met of zonder app-toegang.

Naam en contact staan bij de chauffeur. App-toegang maakt (of heractiveert) een login: een
gebruiker met rol driver en een eenmalig getoond wachtwoord, dat nergens bewaard of gelogd
wordt. De login werkt alleen zolang de chauffeur actief is en app-toegang heeft; uitzetten,
deactiveren en een nieuw wachtwoord beëindigen alle sessies. App-toegang opnieuw aanzetten
geeft altijd een nieuw wachtwoord.
"""

import logging
import secrets
import uuid
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError, check_revision, not_found
from qweon.core.roles import Principal, Role
from qweon.core.scoping import get_scoped, scoped_select
from qweon.core.security import hash_password
from qweon.core.settings import Settings
from qweon.features.auth.models import Membership, User
from qweon.features.auth.service import revoke_user_sessions
from qweon.features.fleet.models import Driver
from qweon.features.fleet.schemas import DriverIn, DriverOut, DriverUpdate
from qweon.features.platform.service import email_in_use

logger = logging.getLogger("qweon.fleet")

# Zonder tekens die op een telefoon op elkaar lijken (0/o, 1/l/i).
_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"


def generate_driver_password() -> str:
    """Vier groepen van vier tekens (ongeveer 79 bits), makkelijk over te typen op een telefoon."""
    groups = ("".join(secrets.choice(_ALPHABET) for _ in range(4)) for _ in range(4))
    return "-".join(groups)


def driver_out(driver: Driver, initial_password: str | None = None) -> DriverOut:
    return DriverOut(
        id=driver.id,
        name=driver.name,
        email=driver.email,
        phone=driver.phone,
        active=driver.active,
        app_access=driver.app_access,
        revision=driver.revision,
        initial_password=initial_password,
    )


async def list_drivers(db: AsyncSession, principal: Principal) -> list[DriverOut]:
    rows = await db.execute(
        scoped_select(Driver, principal).order_by(func.lower(Driver.name), Driver.id)
    )
    return [driver_out(driver) for driver in rows.scalars()]


async def _ensure_login_email_free(
    db: AsyncSession, email: str, own_user_id: uuid.UUID | None
) -> None:
    query = select(User.id).where(User.email == email)
    if own_user_id is not None:
        query = query.where(User.id != own_user_id)
    if (await db.execute(query)).scalar_one_or_none() is not None:
        raise email_in_use()


async def _create_login(
    db: AsyncSession, settings: Settings, organisation_id: uuid.UUID, driver: Driver, now: datetime
) -> str:
    assert driver.email is not None  # afgedwongen door DriverIn
    password = generate_driver_password()
    user = User(
        email=driver.email,
        name=driver.name,
        password_hash=await hash_password(password, settings.bcrypt_rounds),
        is_active=driver.active,
        created_at=now,
        updated_at=now,
    )
    db.add(user)
    await db.flush()
    db.add(
        Membership(
            user_id=user.id,
            organisation_id=organisation_id,
            role=Role.DRIVER.value,
            created_at=now,
        )
    )
    driver.user_id = user.id
    return password


async def _renew_password(db: AsyncSession, settings: Settings, user: User, now: datetime) -> str:
    password = generate_driver_password()
    user.password_hash = await hash_password(password, settings.bcrypt_rounds)
    await revoke_user_sessions(db, user.id, now)
    return password


def _sync_login(user: User, driver: Driver, now: datetime) -> None:
    user.name = driver.name
    if driver.app_access and driver.email is not None:
        user.email = driver.email
    user.is_active = driver.active and driver.app_access
    user.updated_at = now


async def create_driver(
    db: AsyncSession, settings: Settings, principal: Principal, now: datetime, data: DriverIn
) -> DriverOut:
    organisation_id = principal.require_organisation()
    driver = Driver(
        id=uuid.uuid4(),
        organisation_id=organisation_id,
        name=data.name,
        email=data.email,
        phone=data.phone,
        active=data.active,
        app_access=False,
        created_at=now,
        updated_at=now,
    )
    password = None
    if data.app_access and data.email is not None:
        await _ensure_login_email_free(db, data.email, None)
        password = await _create_login(db, settings, organisation_id, driver, now)
        driver.app_access = True
    db.add(driver)
    await db.commit()
    logger.info(
        "driver_created", extra={"driver_id": str(driver.id), "app_access": driver.app_access}
    )
    return driver_out(driver, initial_password=password)


async def update_driver(
    db: AsyncSession,
    settings: Settings,
    principal: Principal,
    now: datetime,
    driver_id: uuid.UUID,
    data: DriverUpdate,
) -> DriverOut:
    driver = await get_scoped(db, Driver, driver_id, principal, for_update=True)
    if driver is None:
        raise not_found("Deze chauffeur")
    check_revision(data.revision, driver.revision)
    user = await db.get(User, driver.user_id, with_for_update=True) if driver.user_id else None
    turning_on = data.app_access and not driver.app_access
    loses_login = (driver.app_access and not data.app_access) or (driver.active and not data.active)

    # app_access pas als laatste zetten: de database eist een login bij app-toegang.
    driver.name, driver.email, driver.phone = data.name, data.email, data.phone
    driver.active = data.active
    password = None
    if data.app_access and data.email is not None:
        await _ensure_login_email_free(db, data.email, user.id if user else None)
        if user is None:
            password = await _create_login(
                db, settings, principal.require_organisation(), driver, now
            )
        elif turning_on:
            password = await _renew_password(db, settings, user, now)
    driver.app_access = data.app_access
    if user is not None:
        if loses_login:
            await revoke_user_sessions(db, user.id, now)
        _sync_login(user, driver, now)
    driver.revision += 1
    driver.updated_at = now
    await db.commit()
    logger.info(
        "driver_updated",
        extra={"driver_id": str(driver.id), "app_access": driver.app_access, "active": driver.active},
    )
    return driver_out(driver, initial_password=password)


async def reset_driver_password(
    db: AsyncSession,
    settings: Settings,
    principal: Principal,
    now: datetime,
    driver_id: uuid.UUID,
    revision: int,
) -> DriverOut:
    driver = await get_scoped(db, Driver, driver_id, principal, for_update=True)
    if driver is None:
        raise not_found("Deze chauffeur")
    check_revision(revision, driver.revision)
    user = await db.get(User, driver.user_id, with_for_update=True) if driver.user_id else None
    if not driver.app_access or user is None:
        raise DomainError(
            409,
            "no_app_access",
            "Deze chauffeur heeft geen app-toegang. Zet app-toegang aan om een wachtwoord te maken.",
        )
    password = await _renew_password(db, settings, user, now)
    user.updated_at = now
    driver.revision += 1
    driver.updated_at = now
    await db.commit()
    logger.info("driver_password_reset", extra={"driver_id": str(driver.id)})
    return driver_out(driver, initial_password=password)
