"""Locatie zoeken voor het adresboek: via de plandienst, slaat niets op."""

import json
from typing import Any
from urllib.error import URLError

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.core.roles import Role
from qweon.features.fleet.models import Place
from qweon.features.orders.planner_client import PlannerClient
from tests.factories import make_org, signed_in

URL = "/api/fleet/places/lookup"


def _planner_answers(app: FastAPI, answer: tuple[int, Any] | Exception) -> list[dict[str, Any]]:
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


async def _headers(db: AsyncSession, clock: FakeClock, role: Role = Role.PLANNER) -> dict[str, str]:
    org = await make_org(db, clock)
    _, headers = await signed_in(db, clock, role, org)
    return headers


async def test_found_address_returns_coordinates_and_stores_nothing(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    headers = await _headers(db, clock)
    found = {"address": {"address": "Oudegracht 40, Utrecht", "coordinates": {"lat": 52.09, "lng": 5.12}}}
    received = _planner_answers(app, (200, found))

    # Act
    response = await client.post(URL, json={"address": " Oudegracht 40, Utrecht "}, headers=headers)

    # Assert
    assert response.status_code == 200
    assert response.json() == {"coordinates": {"lat": 52.09, "lng": 5.12}, "reason": None}
    assert received == [{"address": "Oudegracht 40, Utrecht"}]
    assert (await db.execute(select(func.count()).select_from(Place))).scalar_one() == 0


async def test_found_coordinates_can_be_saved_as_a_place_unchanged(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange: PDOK geeft meer decimalen dan het adresboek bewaart (6, ongeveer 10 cm).
    headers = await _headers(db, clock)
    found = {"address": {"coordinates": {"lat": 52.0901811, "lng": 5.11041888}}}
    _planner_answers(app, (200, found))

    # Act
    looked_up = await client.post(URL, json={"address": "Stationsplein 2, Utrecht"}, headers=headers)
    coordinates = looked_up.json()["coordinates"]
    saved = await client.post(
        "/api/fleet/places",
        json={
            "name": "Depot",
            "address": "Stationsplein 2, Utrecht",
            "latitude": coordinates["lat"],
            "longitude": coordinates["lng"],
        },
        headers=headers,
    )

    # Assert
    assert coordinates == {"lat": 52.090181, "lng": 5.110419}
    assert saved.status_code == 201, saved.text


async def test_unknown_address_returns_the_reason(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    headers = await _headers(db, clock)
    reason = "Adres niet gevonden. Controleer straat, huisnummer en plaats."
    _planner_answers(app, (200, {"reason": reason}))

    # Act
    response = await client.post(URL, json={"address": "Nergensweg 1, Nergens"}, headers=headers)

    # Assert
    assert response.status_code == 200
    assert response.json() == {"coordinates": None, "reason": reason}


@pytest.mark.parametrize("answer", [URLError(ConnectionRefusedError()), (503, {"code": "X"})])
async def test_planner_outage_is_503(
    answer: tuple[int, Any] | Exception,
    app: FastAPI,
    client: httpx.AsyncClient,
    db: AsyncSession,
    clock: FakeClock,
) -> None:
    # Arrange
    headers = await _headers(db, clock)
    _planner_answers(app, answer)

    # Act
    response = await client.post(URL, json={"address": "Oudegracht 40, Utrecht"}, headers=headers)

    # Assert
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "PLANNER_UNAVAILABLE"


async def test_driver_cannot_look_up_and_the_planner_is_not_called(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    headers = await _headers(db, clock, Role.DRIVER)
    received = _planner_answers(app, (200, {"reason": "x"}))

    # Act
    response = await client.post(URL, json={"address": "Oudegracht 40, Utrecht"}, headers=headers)

    # Assert
    assert response.status_code == 403
    assert received == []


async def test_empty_or_unknown_fields_are_422(
    app: FastAPI, client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    headers = await _headers(db, clock)
    received = _planner_answers(app, (200, {"reason": "x"}))

    # Act
    short = await client.post(URL, json={"address": "a"}, headers=headers)
    extra = await client.post(URL, json={"address": "Weg 1", "lat": 1}, headers=headers)

    # Assert
    assert (short.status_code, extra.status_code) == (422, 422)
    assert received == []
