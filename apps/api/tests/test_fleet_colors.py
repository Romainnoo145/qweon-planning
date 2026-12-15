"""Vaste kleur per busje: automatisch bij aanmaken, blijft bij wijzigen, zelf te kiezen."""

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.core.roles import Role
from qweon.features.fleet.colors import VAN_COLORS, next_color
from tests.factories import make_org, signed_in

VAN = {"name": "Bus", "capacityKg": 900}


async def _headers(db: AsyncSession, clock: FakeClock, name: str = "Transport A") -> dict[str, str]:
    org = await make_org(db, clock, name)
    _, headers = await signed_in(db, clock, Role.PLANNER, org)
    return headers


@pytest.mark.parametrize(
    ("in_use", "expected"),
    [
        ([], "petrol"),
        (["petrol", "pruim"], "bos"),
        (list(VAN_COLORS), "petrol"),
        ([*VAN_COLORS, "petrol", "bos"], "pruim"),
    ],
)
def test_next_color_takes_the_least_used_colour_in_palette_order(
    in_use: list[str], expected: str
) -> None:
    # Act
    color = next_color(in_use)

    # Assert
    assert color == expected


async def test_new_vans_get_consecutive_colours_per_organisation(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    first = await _headers(db, clock, "Transport A")
    other = await _headers(db, clock, "Transport B")

    # Act
    colors = [
        (await client.post("/api/fleet/vehicles", json=VAN, headers=first)).json()["color"]
        for _ in range(3)
    ]
    other_color = (await client.post("/api/fleet/vehicles", json=VAN, headers=other)).json()[
        "color"
    ]

    # Assert
    assert colors == ["petrol", "pruim", "bos"]
    assert other_color == "petrol"


async def test_colour_stays_on_edit_and_can_be_chosen(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    headers = await _headers(db, clock)
    van = (await client.post("/api/fleet/vehicles", json=VAN, headers=headers)).json()
    url = f"/api/fleet/vehicles/{van['id']}"

    # Act
    renamed = await client.put(
        url, json={**VAN, "name": "Bus 7", "revision": van["revision"]}, headers=headers
    )
    chosen = await client.put(
        url, json={**VAN, "color": "oker", "revision": renamed.json()["revision"]}, headers=headers
    )

    # Assert
    assert renamed.json()["color"] == "petrol"
    assert chosen.status_code == 200
    assert chosen.json()["color"] == "oker"


async def test_unknown_colour_is_rejected(
    client: httpx.AsyncClient, db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    headers = await _headers(db, clock)

    # Act
    response = await client.post(
        "/api/fleet/vehicles", json={**VAN, "color": "#ff0000"}, headers=headers
    )

    # Assert
    assert response.status_code == 422
