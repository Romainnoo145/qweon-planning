"""Gedeelde controles voor chauffeur kiezen, vrijgeven en intrekken.

Ieder van die acties vergrendelt eerst de dag (dezelfde vergrendeling per organisatie en dag als
een nieuwe berekening) en daarna de rij van het voorstel, zodat revisie en status tot de commit
kloppen. Een busje of chauffeur met een vrijgegeven of lopende rit op die dag is bezet.
"""

import datetime as dt
import uuid

from sqlalchemy import or_
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError, not_found
from qweon.core.roles import Principal
from qweon.core.scoping import get_scoped, scoped_select
from qweon.features.fleet.models import Driver, Vehicle
from qweon.features.planning.models import Proposal, Trip
from qweon.features.planning.service import lock_day
from qweon.features.planning.snapshot import build_snapshot
from qweon.features.planning.vans import BUSY


def stale() -> DomainError:
    return DomainError(
        409,
        "PROPOSAL_STALE",
        "De opdrachten of busjes zijn gewijzigd sinds dit voorstel. Bereken opnieuw.",
    )


def driver_inactive(driver: Driver) -> DomainError:
    return DomainError(
        422, "DRIVER_INACTIVE", f"{driver.name} is niet actief. Kies een andere chauffeur."
    )


def driver_twice(driver: Driver, vehicle: Vehicle) -> DomainError:
    return DomainError(422, "DRIVER_TWICE", f"{driver.name} rijdt al met {vehicle.name}.")


async def locked_proposal(
    db: AsyncSession, principal: Principal, proposal_id: uuid.UUID
) -> Proposal:
    """Voorstel ophalen (404 ook bij een andere organisatie), dag en rij vergrendelen."""
    proposal = await get_scoped(db, Proposal, proposal_id, principal)
    if proposal is None:
        raise not_found("Dit voorstel")
    await lock_day(db, principal, proposal.planning_date)
    await db.refresh(proposal, with_for_update=True)
    return proposal


def require_draft(proposal: Proposal) -> None:
    if proposal.status != "draft":
        raise DomainError(
            409,
            "PROPOSAL_RELEASED",
            "Dit voorstel is al vrijgegeven of vervangen en kan niet meer worden aangepast.",
        )


async def check_busy(
    db: AsyncSession,
    principal: Principal,
    day: dt.date,
    vehicles: dict[uuid.UUID, str],
    drivers: dict[uuid.UUID, str],
) -> None:
    """409 VEHICLE_BUSY of DRIVER_BUSY bij een vrijgegeven of lopende rit op deze dag."""
    statement = (
        scoped_select(Trip, principal)
        .where(
            Trip.planning_date == day,
            Trip.status.in_(BUSY),
            or_(Trip.vehicle_id.in_(list(vehicles)), Trip.driver_id.in_(list(drivers))),
        )
        .order_by(Trip.released_at)
    )
    for trip in (await db.execute(statement)).scalars():
        if trip.vehicle_id in vehicles:
            raise DomainError(
                409,
                "VEHICLE_BUSY",
                f"{vehicles[trip.vehicle_id]} heeft op deze dag al een vrijgegeven rit.",
            )
        raise DomainError(
            409,
            "DRIVER_BUSY",
            f"{drivers[trip.driver_id]} rijdt op deze dag al een vrijgegeven rit.",
        )


async def fingerprint_now(db: AsyncSession, principal: Principal, proposal: Proposal) -> str | None:
    """Vingerafdruk van de huidige gegevens voor dezelfde dag, busjes en maten; None als die
    keuze nu niet meer te plannen is (dan is het voorstel hoe dan ook verouderd)."""
    try:
        snapshot = await build_snapshot(
            db,
            principal,
            proposal.planning_date,
            [uuid.UUID(vehicle_id) for vehicle_id in proposal.vehicle_ids],
            proposal.dimensions,
            proposal.round_mode,
        )
    except DomainError:
        return None
    return snapshot.fingerprint
