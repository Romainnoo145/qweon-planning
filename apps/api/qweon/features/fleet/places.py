"""Adresboek: vaste adressen, waarvan hooguit één het standaard vertrekadres is."""

import logging
import uuid
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError, check_revision, not_found
from qweon.core.roles import Principal
from qweon.core.scoping import get_scoped, scoped_select, scoped_update
from qweon.features.fleet.models import Place, Vehicle
from qweon.features.fleet.schemas import PlaceIn, PlaceOut, PlaceUpdate

logger = logging.getLogger("qweon.fleet")


def place_out(place: Place) -> PlaceOut:
    return PlaceOut(
        id=place.id,
        name=place.name,
        address=place.address,
        country_code=place.country_code,
        latitude=float(place.latitude),
        longitude=float(place.longitude),
        active=place.active,
        is_default=place.is_default,
        revision=place.revision,
    )


async def list_places(db: AsyncSession, principal: Principal) -> list[PlaceOut]:
    rows = await db.execute(
        scoped_select(Place, principal).order_by(
            Place.is_default.desc(), func.lower(Place.name), Place.id
        )
    )
    return [place_out(place) for place in rows.scalars()]


async def _clear_default(
    db: AsyncSession, principal: Principal, now: datetime, keep: uuid.UUID
) -> None:
    await db.execute(
        scoped_update(Place, principal)
        .where(Place.is_default.is_(True), Place.id != keep)
        .values(is_default=False, revision=Place.revision + 1, updated_at=now)
    )


async def _has_default(db: AsyncSession, principal: Principal) -> bool:
    rows = await db.execute(scoped_select(Place, principal).where(Place.is_default.is_(True)))
    return rows.first() is not None


async def _commit(db: AsyncSession) -> None:
    try:
        await db.commit()
    except IntegrityError as error:
        await db.rollback()
        raise DomainError(
            409,
            "default_conflict",
            "Er is net een ander standaard vertrekadres gekozen. Laad opnieuw en probeer het nog eens.",
        ) from error


async def create_place(
    db: AsyncSession, principal: Principal, now: datetime, data: PlaceIn
) -> PlaceOut:
    place = Place(
        id=uuid.uuid4(),
        organisation_id=principal.require_organisation(),
        name=data.name,
        address=data.address,
        country_code=data.country_code,
        latitude=data.latitude,
        longitude=data.longitude,
        active=data.active,
        # Het eerste actieve adres wordt vanzelf het standaard vertrekadres.
        is_default=data.is_default or (data.active and not await _has_default(db, principal)),
        created_at=now,
        updated_at=now,
    )
    if place.is_default:
        await _clear_default(db, principal, now, keep=place.id)
    db.add(place)
    await _commit(db)
    logger.info("place_created", extra={"place_id": str(place.id)})
    return place_out(place)


async def _vehicles_departing_from(
    db: AsyncSession, principal: Principal, place_id: uuid.UUID
) -> int:
    in_use = (
        scoped_select(Vehicle, principal)
        .where(Vehicle.depot_id == place_id, Vehicle.active.is_(True))
        .subquery()
    )
    return (await db.execute(select(func.count()).select_from(in_use))).scalar_one()


async def update_place(
    db: AsyncSession, principal: Principal, now: datetime, place_id: uuid.UUID, data: PlaceUpdate
) -> PlaceOut:
    place = await get_scoped(db, Place, place_id, principal, for_update=True)
    if place is None:
        raise not_found("Dit adres")
    check_revision(data.revision, place.revision)
    if place.active and not data.active:
        count = await _vehicles_departing_from(db, principal, place.id)
        if count:
            raise DomainError(
                409,
                "place_in_use",
                f"Dit adres is het vertrekadres van {count} "
                f"{'busje' if count == 1 else 'busjes'}. Kies daar eerst een ander vertrekadres.",
            )
    if data.is_default and not place.is_default:
        await _clear_default(db, principal, now, keep=place.id)
    place.name, place.address = data.name, data.address
    place.country_code = data.country_code
    place.latitude, place.longitude = data.latitude, data.longitude
    place.active, place.is_default = data.active, data.is_default
    place.revision += 1
    place.updated_at = now
    await _commit(db)
    return place_out(place)
