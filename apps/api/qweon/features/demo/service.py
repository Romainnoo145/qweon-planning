import logging
import uuid
from datetime import datetime, timedelta

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError, check_revision, not_found
from qweon.core.roles import Principal
from qweon.core.scoping import get_scoped, scoped_select, organisation_select
from qweon.core.settings import Settings
from qweon.features.demo.models import DemoAction, DemoScenario
from qweon.features.demo.schemas import AdvanceIn, AdvanceOut, DemoDays, DemoMetadata
from qweon.features.driver.completion import complete_stop_in_transaction
from qweon.features.driver.service import trip_stops
from qweon.features.fleet.models import Driver
from qweon.features.planning.models import Trip

logger = logging.getLogger('qweon.demo')


async def metadata(db: AsyncSession, settings: Settings, organisation_id: uuid.UUID | None) -> DemoMetadata | None:
    if not settings.demo_enabled or organisation_id is None or organisation_id != settings.demo_organisation_id:
        return None
    scenario = (await db.execute(organisation_select(DemoScenario, organisation_id))).scalar_one_or_none()
    if scenario is None:
        return None
    anchor = scenario.anchor_date
    return DemoMetadata(scenarioId=scenario.version, revision=scenario.revision, days=DemoDays(
        example=anchor, practice=anchor + timedelta(days=1), exceptions=anchor + timedelta(days=2), empty=anchor + timedelta(days=3),
    ))


async def advance(db: AsyncSession, settings: Settings, principal: Principal, trip_id: uuid.UUID, data: AdvanceIn, now: datetime) -> AdvanceOut:
    org_id = principal.require_organisation()
    if not settings.demo_enabled or org_id != settings.demo_organisation_id:
        raise not_found('Deze demosimulatie')
    # Serialize a retry key even when two requests target different trips. The trip lock
    # then serializes different keys. Both locks and the receipt live in one transaction.
    await db.execute(text('SELECT pg_advisory_xact_lock(hashtext(:key))'), {'key': f'demo:{org_id}:{data.idempotencyKey}'})
    previous = (await db.execute(scoped_select(DemoAction, principal).where(DemoAction.idempotency_key == data.idempotencyKey))).scalar_one_or_none()
    if previous:
        if previous.trip_id != trip_id or previous.input_revision != data.revision:
            raise DomainError(409, 'DEMO_KEY_REUSED', 'Deze simulatieactie hoort bij een ander verzoek. Vernieuw de pagina.')
        return AdvanceOut.model_validate(previous.response)
    trip = await get_scoped(db, Trip, trip_id, principal, for_update=True)
    if trip is None:
        raise not_found('Deze rit')
    if trip.status == 'completed':
        raise DomainError(409, 'DEMO_TRIP_COMPLETED', 'Alle stops van deze demorit zijn afgerond.')
    check_revision(data.revision, trip.revision)
    driver = await get_scoped(db, Driver, trip.driver_id, principal)
    if driver is None:
        raise not_found('Deze chauffeur')
    stop = next((s for s in await trip_stops(db, principal, trip) if s.status == 'pending'), None)
    if stop is None:
        raise DomainError(409, 'DEMO_TRIP_COMPLETED', 'Alle stops van deze demorit zijn afgerond.')
    trip = await complete_stop_in_transaction(db, principal, driver, stop.id, data.idempotencyKey, None, now)
    result = AdvanceOut(tripId=trip.id, completedStopId=stop.id, tripRevision=trip.revision, status=trip.status)
    db.add(DemoAction(organisation_id=org_id, idempotency_key=data.idempotencyKey, trip_id=trip.id, input_revision=data.revision, response=result.model_dump(mode='json'), actor_id=principal.user_id, created_at=now))
    await db.commit()
    logger.info('demo_stop_simulated', extra={'actor_id': str(principal.user_id), 'trip_id': str(trip.id), 'stop_id': str(stop.id)})
    return result
