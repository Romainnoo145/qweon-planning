"""JSON-import van opdrachten: voorvertoning (slaat niets op) en vastleggen (één transactie).

Vastleggen is idempotent op het opdracht-ID: nieuw wordt aangemaakt, gelijk blijft ongemoeid,
en een bestaande opdracht met andere gegevens laat de hele import mislukken (409). Er wordt
nooit stil overschreven. De plandienst wordt hier niet aangeroepen.
"""

import datetime as dt
import logging

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.errors import DomainError
from qweon.core.roles import Principal
from qweon.core.scoping import scoped_select
from qweon.features.orders.models import Order
from qweon.features.orders.normalise import fingerprint, issues, row_source
from qweon.features.orders.schemas import (
    CommitOut,
    ImportIn,
    OrderSource,
    PreviewOut,
    PreviewRow,
    PreviewSummary,
)
from qweon.features.orders.service import new_order

logger = logging.getLogger("qweon.orders")

MAX_IMPORT_BYTES = 1024 * 1024


def _too_large() -> DomainError:
    return DomainError(413, "IMPORT_TOO_LARGE", "Het bestand is te groot: maximaal 1 MB.")


async def read_import(request: Request) -> ImportIn:
    """Leest en valideert de body, met de grootte begrensd vóór het parsen."""
    declared = request.headers.get("content-length")
    if declared is not None and (not declared.isdigit() or int(declared) > MAX_IMPORT_BYTES):
        raise _too_large()
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_IMPORT_BYTES:
            raise _too_large()
    try:
        return ImportIn.model_validate_json(bytes(body))
    except ValidationError as exc:
        raise RequestValidationError(exc.errors()) from exc


async def _existing(
    db: AsyncSession, principal: Principal, external_ids: list[str], *, for_update: bool = False
) -> dict[str, Order]:
    statement = scoped_select(Order, principal).where(Order.external_id.in_(external_ids))
    if for_update:
        statement = statement.with_for_update()
    return {order.external_id: order for order in (await db.execute(statement)).scalars()}


def _sources(data: ImportIn) -> list[tuple[OrderSource, str]]:
    return [(source, fingerprint(source)) for source in map(row_source, data.orders)]


async def preview(db: AsyncSession, principal: Principal, data: ImportIn) -> PreviewOut:
    sources = _sources(data)
    stored = await _existing(db, principal, [source.id for source, _ in sources])
    rows = []
    for source, digest in sources:
        old = stored.get(source.id)
        existing = None
        if old is not None:
            existing = "same" if old.source_fingerprint == digest else "changed"
        rows.append(PreviewRow(**source.model_dump(), issues=issues(source), existing=existing))
    draft = sum(1 for row in rows if row.issues)
    return PreviewOut(
        date=data.date,
        orders=rows,
        summary=PreviewSummary(
            total=len(rows),
            ready=len(rows) - draft,
            draft=draft,
            new=sum(1 for row in rows if row.existing is None),
            same=sum(1 for row in rows if row.existing == "same"),
            changed=sum(1 for row in rows if row.existing == "changed"),
        ),
    )


def _conflict(external_ids: list[str]) -> DomainError:
    return DomainError(
        409,
        "IMPORT_CONFLICT",
        f"Deze opdrachten bestaan al met andere gegevens: {', '.join(external_ids)}. "
        "Er is niets geïmporteerd. Wijzig deze opdrachten via Opdrachten, of haal ze uit het "
        "bestand.",
        {"ids": external_ids},
    )


async def commit(
    db: AsyncSession, principal: Principal, now: dt.datetime, data: ImportIn
) -> CommitOut:
    sources = _sources(data)
    ids = [source.id for source, _ in sources]
    stored = await _existing(db, principal, ids, for_update=True)
    conflicts = [
        source.id
        for source, digest in sources
        if source.id in stored and stored[source.id].source_fingerprint != digest
    ]
    if conflicts:
        await db.rollback()
        raise _conflict(conflicts)
    created, unchanged, new_stops = [], [], []
    for source, _ in sources:
        if source.id in stored:
            unchanged.append(source.id)
            continue
        order, stops = new_order(principal, now, source, data.date)
        db.add(order)
        new_stops += stops
        created.append(source.id)
    try:
        await db.flush()
        db.add_all(new_stops)
        await db.commit()
    except IntegrityError as exc:
        # Een gelijktijdige import legde dezelfde ID's net eerder vast.
        await db.rollback()
        raise DomainError(
            409,
            "IMPORT_CONFLICT",
            "Een andere import legde tegelijk dezelfde opdrachten vast. Er is niets "
            "geïmporteerd; bekijk de voorvertoning opnieuw.",
            {"ids": created},
        ) from exc
    logger.info(
        "orders_imported",
        extra={"created_count": len(created), "unchanged_count": len(unchanged)},
    )
    return CommitOut(created=created, unchanged=unchanged)
