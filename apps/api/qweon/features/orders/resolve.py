"""Adrescontrole van een laad- of losadres via de plandienst."""

import datetime as dt
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import check_revision
from qweon.core.roles import Principal
from qweon.features.orders.normalise import order_out
from qweon.features.orders.planner_client import PlannerClient, Resolved
from qweon.features.orders.schemas import OrderOut
from qweon.features.orders.service import editable, load, refresh, set_geocode


async def resolve_stop(
    db: AsyncSession,
    principal: Principal,
    planner: PlannerClient,
    now: dt.datetime,
    order_id: uuid.UUID,
    kind: str,
    address: str | None,
) -> OrderOut:
    """Adres laten controleren. Tijdens de aanroep is er geen transactie of vergrendeling open;
    daarna wordt gecontroleerd dat de opdracht intussen niet is gewijzigd."""
    order, stops = await load(db, principal, order_id)
    editable(order)
    seen_revision, stop = order.revision, stops[kind]
    lookup = address or stop.address
    await db.commit()
    outcome = await planner.resolve(name=stop.name, address=lookup, country_code=stop.country_code)

    db.expire_all()
    order, stops = await load(db, principal, order_id, for_update=True)
    check_revision(seen_revision, order.revision)
    stop = stops[kind]
    moved = lookup != stop.address
    if isinstance(outcome, Resolved):
        stop.lat, stop.lng = outcome.lat, outcome.lng
        set_geocode(stop, "resolved")
    else:
        if moved:
            stop.lat = stop.lng = None
        status = "ambiguous" if outcome.reason.startswith("Meerdere") else "not_found"
        set_geocode(stop, status, outcome.reason[:500], outcome.candidates)
    stop.address = lookup
    # Een ander adres is een correctie van de bron; alleen een locatie erbij niet.
    refresh(order, stops, now, source_changed=moved)
    await db.commit()
    return order_out(order, stops)
