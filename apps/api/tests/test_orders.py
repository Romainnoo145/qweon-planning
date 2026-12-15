"""Opdrachten: JSON-import, handmatige invoer, correcties, organisatiescheiding en rollen."""

import copy
import json
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any
from urllib.error import URLError

import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.core.roles import Role
from fastapi import FastAPI

from qweon.features.auth.models import Organisation
from qweon.features.orders.imports import MAX_IMPORT_BYTES
from qweon.features.orders.models import Order, OrderStop
from qweon.features.orders.normalise import fingerprint, row_source
from qweon.features.orders.planner_client import PlannerClient
from qweon.features.orders.schemas import ImportIn
from tests.factories import make_org, signed_in

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "orders"
DAY = "2026-09-25"
PREVIEW = "/api/orders/imports/preview"
COMMIT = "/api/orders/imports/commit"


def fixture(name: str) -> dict[str, Any]:
    data: dict[str, Any] = json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))
    return data


async def _planner(
    db: AsyncSession, clock: FakeClock, name: str = "Transport A"
) -> tuple[Organisation, dict[str, str]]:
    org = await make_org(db, clock, name)
    _, headers = await signed_in(db, clock, Role.PLANNER, org)
    return org, headers


async def _count(db: AsyncSession, model: type[Order] | type[OrderStop]) -> int:
    # Test telt bewust over alle organisaties heen.
    return (await db.execute(select(func.count()).select_from(model))).scalar_one()


async def _day(client: httpx.AsyncClient, headers: dict[str, str]) -> dict[str, Any]:
    response = await client.get("/api/orders", params={"date": DAY}, headers=headers)
    assert response.status_code == 200
    body: dict[str, Any] = response.json()
    return body


async def test_preview_normalises_rows_and_stores_nothing(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)

    # Act
    response = await client.post(PREVIEW, json=fixture("valid"), headers=headers)

    # Assert
    assert response.status_code == 200
    body = response.json()
    first, second = body["orders"]
    assert first | {"pickup": None, "delivery": None} == {
        "id": "SO-1001",
        "reference": "Bakkerij De Vries",
        "note": "Via de achteringang.",
        "weightKg": 250,
        "volumeLiters": 1250,
        "loadMeterHundredths": 80,
        "packages": None,
        "goods": None,
        "pickup": None,
        "delivery": None,
        "issues": [],
        "existing": None,
    }
    assert second["reference"] == "SO-1002"
    assert second["pickup"] == {
        "countryCode": "NL",
        "name": None,
        "address": "Industrieweg 1, 3542 AD Utrecht",
        "coordinates": {"lat": 52.1135, "lng": 5.0567},
    }
    assert body["summary"] == {
        "total": 2, "ready": 2, "draft": 0, "new": 2, "same": 0, "changed": 0
    }
    assert await _count(db, Order) == 0
    assert await _count(db, OrderStop) == 0


async def test_package_count_is_imported_shown_and_patchable(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    data = fixture("valid")
    data["orders"][0]["packages"] = 3

    # Act
    preview = await client.post(PREVIEW, json=data, headers=headers)
    committed = await client.post(COMMIT, json=data, headers=headers)
    first, second = (await _day(client, headers))["orders"]
    patched = await client.patch(
        f"/api/orders/{second['id']}",
        json={"revision": second["revision"], "packages": 12},
        headers=headers,
    )
    cleared = await client.patch(
        f"/api/orders/{second['id']}",
        json={"revision": patched.json()["revision"], "packages": None},
        headers=headers,
    )

    # Assert
    assert [row["packages"] for row in preview.json()["orders"]] == [3, None]
    assert committed.status_code == 200
    assert (first["packages"], second["packages"]) == (3, None)
    assert (patched.status_code, patched.json()["packages"]) == (200, 12)
    assert cleared.json()["packages"] is None
    # Geen pakketjes is geen probleem: de opdracht blijft klaar om te plannen.
    assert cleared.json()["status"] == "ready"


async def test_goods_are_imported_trimmed_shown_and_patchable(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange: de aard der goederen, zoals op een CMR-vrachtbrief.
    _, headers = await _planner(db, clock)
    data = fixture("valid")
    data["orders"][0]["goods"] = "  Koffiebonen  "
    data["orders"][1]["goods"] = ""

    # Act
    preview = await client.post(PREVIEW, json=data, headers=headers)
    await client.post(COMMIT, json=data, headers=headers)
    first, second = (await _day(client, headers))["orders"]
    patched = await client.patch(
        f"/api/orders/{second['id']}",
        json={"revision": second["revision"], "goods": "Drukwerk"},
        headers=headers,
    )

    # Assert
    assert [row["goods"] for row in preview.json()["orders"]] == ["Koffiebonen", None]
    assert (first["goods"], second["goods"]) == ("Koffiebonen", None)
    assert patched.json()["goods"] == "Drukwerk"


async def test_goods_longer_than_200_characters_are_refused(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    data = fixture("valid")
    data["orders"][0]["goods"] = "x" * 201

    # Act
    response = await client.post(COMMIT, json=data, headers=headers)

    # Assert
    assert response.status_code == 422
    assert await _count(db, Order) == 0


@pytest.mark.parametrize("packages", [0, -1, 1.5, "drie", 10_001])
async def test_a_package_count_must_be_a_whole_number_from_1_to_10000(
    packages: object, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    data = fixture("valid")
    data["orders"][0]["packages"] = packages

    # Act
    response = await client.post(COMMIT, json=data, headers=headers)

    # Assert
    assert response.status_code == 422
    assert await _count(db, Order) == 0


def test_orders_without_packages_keep_the_fingerprint_they_had_before_packages_existed() -> None:
    # Arrange: vingerafdrukken van valid.json, berekend vóór het veld pakketjes bestond. Zouden ze
    # veranderen, dan geeft het opnieuw importeren van een oud bestand een IMPORT_CONFLICT.
    before = [
        "4a03148b0de95870b98a8827a0bee38f027a6e48937e1802a277ea467f3143fa",
        "41b598031090cbc0fede4056ea081683865222776234420659944b11b7f48ade",
    ]

    # Act
    rows = ImportIn.model_validate(fixture("valid")).orders

    # Assert
    assert [fingerprint(row_source(row)) for row in rows] == before


async def test_missing_weight_or_location_is_a_draft_with_issues_not_an_error(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)

    # Act
    no_weight = await client.post(COMMIT, json=fixture("missing_weight"), headers=headers)
    no_location = await client.post(COMMIT, json=fixture("missing_coordinates"), headers=headers)
    day = await _day(client, headers)

    # Assert
    assert no_weight.status_code == no_location.status_code == 200
    orders = {order["externalId"]: order for order in day["orders"]}
    assert orders["SO-2001"]["status"] == "draft"
    assert orders["SO-2001"]["issues"] == ["Gewicht ontbreekt."]
    assert orders["SO-2001"]["pickup"]["geocodeStatus"] == "manual"
    assert orders["SO-3001"]["status"] == "draft"
    assert orders["SO-3001"]["issues"] == [
        "Laadadres: locatie ontbreekt.",
        "Losadres: locatie ontbreekt.",
    ]
    assert orders["SO-3001"]["delivery"]["geocodeStatus"] == "pending"
    assert day["counts"] == {"draft": 2, "ready": 0, "planned": 0, "cancelled": 0}


@pytest.mark.parametrize("name", ["duplicate_id", "bad_precision", "too_many"])
async def test_invalid_files_are_rejected_and_store_nothing(
    name: str, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)

    # Act
    preview = await client.post(PREVIEW, json=fixture(name), headers=headers)
    commit = await client.post(COMMIT, json=fixture(name), headers=headers)

    # Assert
    assert preview.status_code == commit.status_code == 422
    assert await _count(db, Order) == 0


async def test_commit_is_idempotent_on_the_external_id(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)

    # Act
    first = await client.post(COMMIT, json=fixture("valid"), headers=headers)
    second = await client.post(COMMIT, json=fixture("valid"), headers=headers)
    preview = await client.post(PREVIEW, json=fixture("valid"), headers=headers)

    # Assert
    assert first.json() == {"created": ["SO-1001", "SO-1002"], "unchanged": []}
    assert second.json() == {"created": [], "unchanged": ["SO-1001", "SO-1002"]}
    assert [row["existing"] for row in preview.json()["orders"]] == ["same", "same"]
    assert await _count(db, Order) == 2
    assert await _count(db, OrderStop) == 4
    day = await _day(client, headers)
    assert [order["status"] for order in day["orders"]] == ["ready", "ready"]
    assert day["orders"][0]["volumeM3"] == 1.25


async def test_a_changed_source_rolls_back_the_whole_commit(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    await client.post(COMMIT, json=fixture("valid"), headers=headers)
    changed = fixture("valid")
    changed["orders"][0]["weightKg"] = 300
    extra = copy.deepcopy(changed["orders"][1]) | {"id": "SO-9999"}
    changed["orders"].append(extra)

    # Act
    preview = await client.post(PREVIEW, json=changed, headers=headers)
    response = await client.post(COMMIT, json=changed, headers=headers)

    # Assert
    assert [row["existing"] for row in preview.json()["orders"]] == ["changed", "same", None]
    assert response.status_code == 409
    detail = response.json()["detail"]
    assert detail["code"] == "IMPORT_CONFLICT"
    assert detail["ids"] == ["SO-1001"]
    assert "Opdrachten" in detail["message"]
    assert await _count(db, Order) == 2
    day = await _day(client, headers)
    assert [order["weightKg"] for order in day["orders"]] == [250, 80]


async def test_organisations_cannot_see_each_others_orders(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers_a = await _planner(db, clock, "Transport A")
    _, headers_b = await _planner(db, clock, "Transport B")
    await client.post(COMMIT, json=fixture("valid"), headers=headers_a)
    order = (await _day(client, headers_a))["orders"][0]

    # Act
    seen = await client.get(f"/api/orders/{order['id']}", headers=headers_b)
    patched = await client.patch(
        f"/api/orders/{order['id']}", json={"revision": 1, "note": "x"}, headers=headers_b
    )
    listed = await _day(client, headers_b)
    preview_b = await client.post(PREVIEW, json=fixture("valid"), headers=headers_b)
    commit_b = await client.post(COMMIT, json=fixture("valid"), headers=headers_b)

    # Assert
    assert seen.status_code == patched.status_code == 404
    assert listed["orders"] == []
    assert [row["existing"] for row in preview_b.json()["orders"]] == [None, None]
    assert commit_b.json() == {"created": ["SO-1001", "SO-1002"], "unchanged": []}
    assert await _count(db, Order) == 4
    unchanged = (await client.get(f"/api/orders/{order['id']}", headers=headers_a)).json()
    assert unchanged["note"] == "Via de achteringang." and unchanged["revision"] == 1


@pytest.mark.parametrize("role", [Role.DRIVER, Role.PLATFORM_ADMIN])
async def test_only_admins_and_planners_reach_orders(
    role: Role, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org = await make_org(db, clock)
    _, headers = await signed_in(db, clock, role, None if role == Role.PLATFORM_ADMIN else org)

    # Act
    listed = await client.get("/api/orders", params={"date": DAY}, headers=headers)
    preview = await client.post(PREVIEW, json=fixture("valid"), headers=headers)

    # Assert
    assert listed.status_code == preview.status_code == 403


async def test_org_admin_can_import(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org = await make_org(db, clock)
    _, headers = await signed_in(db, clock, Role.ORG_ADMIN, org)

    # Act
    response = await client.post(COMMIT, json=fixture("valid"), headers=headers)

    # Assert
    assert response.status_code == 200


async def test_import_over_one_megabyte_is_refused_before_parsing(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    body = b" " * MAX_IMPORT_BYTES + b"{}"

    async def streamed() -> AsyncIterator[bytes]:
        for start in range(0, len(body), 65536):
            yield body[start : start + 65536]

    # Act
    declared = await client.post(
        COMMIT, content=body, headers=headers | {"Content-Type": "application/json"}
    )
    chunked = await client.post(
        PREVIEW, content=streamed(), headers=headers | {"Content-Type": "application/json"}
    )

    # Assert
    assert declared.status_code == chunked.status_code == 413
    assert declared.json()["detail"]["code"] == "IMPORT_TOO_LARGE"
    assert chunked.json()["detail"]["code"] == "IMPORT_TOO_LARGE"
    assert await _count(db, Order) == 0


def _manual(**changes: Any) -> dict[str, Any]:
    order = fixture("missing_coordinates")["orders"][0]
    return order | {"id": "HAND-1", "date": DAY} | changes


async def _imported(
    client: httpx.AsyncClient, headers: dict[str, str], name: str
) -> dict[str, Any]:
    await client.post(COMMIT, json=fixture(name), headers=headers)
    order: dict[str, Any] = (await _day(client, headers))["orders"][0]
    return order


async def test_manual_order_uses_import_rules_and_refuses_a_duplicate_id(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)

    # Act
    created = await client.post("/api/orders", json=_manual(), headers=headers)
    again = await client.post("/api/orders", json=_manual(), headers=headers)
    precise = await client.post(
        "/api/orders", json=_manual(id="HAND-2", loadMeters=1.234), headers=headers
    )

    # Assert
    assert created.status_code == 201
    assert created.json()["status"] == "draft"
    assert created.json()["externalId"] == "HAND-1"
    assert again.status_code == 409
    assert again.json()["detail"]["code"] == "ORDER_EXISTS"
    assert precise.status_code == 422
    assert await _count(db, Order) == 1


async def test_patch_with_a_stale_revision_changes_nothing(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    order = (await client.post("/api/orders", json=_manual(), headers=headers)).json()
    url = f"/api/orders/{order['id']}"

    # Act
    first = await client.patch(url, json={"revision": 1, "note": "Bellen"}, headers=headers)
    stale = await client.patch(url, json={"revision": 1, "note": "Anders"}, headers=headers)
    renamed = await client.patch(url, json={"revision": 2, "id": "NIEUW"}, headers=headers)

    # Assert
    assert first.status_code == 200 and first.json()["revision"] == 2
    assert stale.status_code == 409
    assert stale.json()["detail"]["code"] == "stale_revision"
    assert renamed.status_code == 422
    assert renamed.json()["detail"]["code"] == "EXTERNAL_ID_IMMUTABLE"
    current = (await client.get(url, headers=headers)).json()
    assert (current["note"], current["revision"]) == ("Bellen", 2)


async def test_patch_recomputes_status_and_fingerprint(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    order = await _imported(client, headers, "missing_weight")
    url = f"/api/orders/{order['id']}"

    # Act
    weighed = await client.patch(url, json={"revision": 1, "weightKg": 40}, headers=headers)
    preview = await client.post(PREVIEW, json=fixture("missing_weight"), headers=headers)
    moved = await client.patch(
        url, json={"revision": 2, "delivery": {"address": "Nieuwstraat 2, Utrecht"}}, headers=headers
    )
    pinned = await client.patch(
        url,
        json={"revision": 3, "delivery": {"coordinates": {"lat": 52.09, "lng": 5.12}}},
        headers=headers,
    )

    # Assert
    assert (weighed.json()["status"], weighed.json()["issues"]) == ("ready", [])
    assert preview.json()["orders"][0]["existing"] == "changed"
    assert moved.json()["status"] == "draft"
    assert moved.json()["delivery"] | {"name": None} == {
        "countryCode": "NL",
        "kind": "delivery",
        "name": None,
        "address": "Nieuwstraat 2, Utrecht",
        "coordinates": None,
        "geocodeStatus": "pending",
        "geocodeNote": None,
        "candidates": None,
    }
    assert pinned.json()["status"] == "ready"
    assert pinned.json()["delivery"]["geocodeStatus"] == "manual"


async def test_a_cancelled_order_is_locked(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    order = await _imported(client, headers, "valid")
    url = f"/api/orders/{order['id']}"

    # Act
    cancelled = await client.post(f"{url}/cancel", json={"revision": 1}, headers=headers)
    patched = await client.patch(url, json={"revision": 2, "note": "x"}, headers=headers)
    listed = await client.get(
        "/api/orders", params={"date": DAY, "status": "cancelled"}, headers=headers
    )

    # Assert
    assert cancelled.json()["status"] == "cancelled"
    assert patched.status_code == 409
    assert patched.json()["detail"]["code"] == "ORDER_LOCKED"
    assert [o["externalId"] for o in listed.json()["orders"]] == [order["externalId"]]
    assert listed.json()["counts"] == {"draft": 0, "ready": 1, "planned": 0, "cancelled": 1}


def _planner_answers(
    app: FastAPI, answer: tuple[int, dict[str, Any]] | Exception
) -> list[dict[str, Any]]:
    """Vervangt de plandienst; geeft de ontvangen verzoeken terug."""
    received: list[dict[str, Any]] = []

    async def send(url: str, body: bytes, *, timeout: float) -> tuple[int, bytes]:
        assert url == "http://planner.test/resolve"
        received.append(json.loads(body))
        if isinstance(answer, Exception):
            raise answer
        status, payload = answer
        return status, json.dumps(payload).encode()

    app.state.planner = PlannerClient("http://planner.test", send=send)
    return received


async def test_resolving_both_stops_makes_the_order_ready(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    order = await _imported(client, headers, "missing_coordinates")
    found = {"address": {"street": "Oudegracht", "coordinates": {"lat": 52.0907, "lng": 5.1214}}}
    received = _planner_answers(app, (200, found))
    url = f"/api/orders/{order['id']}/stops"

    # Act
    pickup = await client.post(f"{url}/pickup/resolve", headers=headers)
    delivery = await client.post(f"{url}/delivery/resolve", json={}, headers=headers)

    # Assert
    assert pickup.status_code == 200
    assert pickup.json()["status"] == "draft"
    assert pickup.json()["pickup"]["geocodeStatus"] == "resolved"
    assert delivery.json()["status"] == "ready"
    assert delivery.json()["delivery"]["coordinates"] == {"lat": 52.0907, "lng": 5.1214}
    assert delivery.json()["revision"] == 3
    assert received[0] == {"name": "Magazijn Noord", "address": "Industrieweg 1, 3542 AD Utrecht"}
    preview = await client.post(PREVIEW, json=fixture("missing_coordinates"), headers=headers)
    assert preview.json()["orders"][0]["existing"] == "same"


@pytest.mark.parametrize(
    ("reason", "expected"),
    [
        ("Meerdere adressen passen bij deze invoer. Vul een huisnummer in.", "ambiguous"),
        ("Dit adres is niet gevonden. Controleer postcode en huisnummer.", "not_found"),
    ],
)
async def test_an_unclear_address_keeps_the_order_a_draft_with_the_reason(
    reason: str,
    expected: str,
    app: FastAPI,
    client: httpx.AsyncClient,
    db: AsyncSession,
    clock: FakeClock,
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    order = await _imported(client, headers, "missing_coordinates")
    received = _planner_answers(app, (200, {"reason": reason}))

    # Act
    response = await client.post(
        f"/api/orders/{order['id']}/stops/delivery/resolve",
        json={"address": "Oudegracht 4, Utrecht"},
        headers=headers,
    )

    # Assert
    stop = response.json()["delivery"]
    assert (stop["geocodeStatus"], stop["geocodeNote"]) == (expected, reason)
    assert (stop["address"], stop["coordinates"]) == ("Oudegracht 4, Utrecht", None)
    assert response.json()["status"] == "draft"
    assert received[0]["address"] == "Oudegracht 4, Utrecht"


@pytest.mark.parametrize(
    "answer",
    [URLError(ConnectionRefusedError("geweigerd")), TimeoutError(), (503, {"code": "X"})],
)
async def test_a_planner_outage_is_503_and_leaves_the_stop_unchanged(
    answer: tuple[int, dict[str, Any]] | Exception,
    app: FastAPI,
    client: httpx.AsyncClient,
    db: AsyncSession,
    clock: FakeClock,
) -> None:
    # Arrange
    _, headers = await _planner(db, clock)
    order = await _imported(client, headers, "missing_coordinates")
    _planner_answers(app, answer)

    # Act
    response = await client.post(
        f"/api/orders/{order['id']}/stops/pickup/resolve",
        json={"address": "Ergens 1, Utrecht"},
        headers=headers,
    )

    # Assert
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "PLANNER_UNAVAILABLE"
    after = (await client.get(f"/api/orders/{order['id']}", headers=headers)).json()
    assert after == order
