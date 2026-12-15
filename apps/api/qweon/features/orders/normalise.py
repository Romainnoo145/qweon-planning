"""Genormaliseerde bronregel, vingerafdruk, meldingen en status van een opdracht.

Eén vorm voor import, handmatige invoer en correcties, zodat dezelfde gegevens altijd dezelfde
vingerafdruk geven.
"""

import hashlib
import json

from qweon.features.orders.models import Order, OrderStop
from qweon.features.orders.schemas import (
    Coordinates,
    OrderOut,
    OrderRowIn,
    OrderSource,
    StopIn,
    StopOut,
    StopSource,
    scaled,
)

STOP_LABELS = {"pickup": "Laadadres", "delivery": "Losadres"}


def _stop_source(stop: StopIn) -> StopSource:
    return StopSource(name=stop.name, address=stop.address, country_code=stop.country_code, coordinates=stop.coordinates)


def row_source(row: OrderRowIn) -> OrderSource:
    return OrderSource(
        id=row.id,
        reference=row.reference or row.id,
        note=row.note,
        weight_kg=scaled(row.weight_kg, 1, "Gewicht"),
        volume_liters=scaled(row.volume_m3, 1000, "Volume"),
        load_meter_hundredths=scaled(row.load_meters, 100, "Laadmeters"),
        packages=row.packages,
        goods=row.goods,
        pickup=_stop_source(row.pickup),
        delivery=_stop_source(row.delivery),
    )


def coordinates_of(stop: OrderStop) -> Coordinates | None:
    if stop.lat is None or stop.lng is None:
        return None
    return Coordinates(lat=stop.lat, lng=stop.lng)


def order_source(order: Order, stops: dict[str, OrderStop]) -> OrderSource:
    def stop_source(kind: str) -> StopSource:
        stop = stops[kind]
        return StopSource(name=stop.name, address=stop.address, country_code=stop.country_code, coordinates=coordinates_of(stop))

    return OrderSource(
        id=order.external_id,
        reference=order.reference,
        note=order.note,
        weight_kg=order.weight_kg,
        volume_liters=order.volume_liters,
        load_meter_hundredths=order.load_meter_hundredths,
        packages=order.packages,
        goods=order.goods,
        pickup=stop_source("pickup"),
        delivery=stop_source("delivery"),
    )


def fingerprint(source: OrderSource) -> str:
    """sha256 van de canonieke JSON: gesorteerde sleutels, geen witruimte. Velden die later zijn
    bijgekomen (pakketjes, inhoud) tellen alleen mee als ze zijn ingevuld; zo verandert de
    vingerafdruk van bestaande opdrachten niet en geeft een oud bestand opnieuw importeren geen
    conflict."""
    data = source.model_dump(mode="json", by_alias=True)
    for kind in ('pickup', 'delivery'):
        if data[kind]['countryCode'] == 'NL':
            del data[kind]['countryCode']
    for later in ("packages", "goods"):
        if data[later] is None:
            del data[later]
    canonical = json.dumps(
        data,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def issues(source: OrderSource) -> list[str]:
    found = [] if source.weight_kg is not None else ["Gewicht ontbreekt."]
    for kind, label in STOP_LABELS.items():
        stop: StopSource = getattr(source, kind)
        if stop.coordinates is None:
            found.append(f"{label}: locatie ontbreekt.")
    return found


def status_for(source: OrderSource) -> str:
    """Klaar voor planning alleen met gewicht en beide locaties; anders een concept."""
    return "draft" if issues(source) else "ready"


def order_out(order: Order, stops: dict[str, OrderStop]) -> OrderOut:
    def stop_out(kind: str) -> StopOut:
        stop = stops[kind]
        return StopOut(
            kind=kind,  # type: ignore[arg-type]  # altijd pickup of delivery
            name=stop.name,
            address=stop.address,
            country_code=stop.country_code,
            coordinates=coordinates_of(stop),
            geocode_status=stop.geocode_status,
            geocode_note=stop.geocode_note,
            candidates=stop.candidates,
        )

    liters, hundredths = order.volume_liters, order.load_meter_hundredths
    return OrderOut(
        id=order.id,
        external_id=order.external_id,
        reference=order.reference,
        note=order.note,
        date=order.planning_date,
        weight_kg=order.weight_kg,
        volume_m3=None if liters is None else liters / 1000,
        load_meters=None if hundredths is None else hundredths / 100,
        packages=order.packages,
        goods=order.goods,
        preferred_vehicle_id=order.preferred_vehicle_id,
        status=order.status,
        issues=issues(order_source(order, stops)),
        revision=order.revision,
        pickup=stop_out("pickup"),
        delivery=stop_out("delivery"),
    )
