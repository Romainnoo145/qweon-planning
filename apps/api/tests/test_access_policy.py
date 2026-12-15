"""Standaard dicht: iedere route heeft precies één beleid, en het manifest is volledig."""

import json
import uuid

import httpx
import pytest
from fastapi import APIRouter, Depends, FastAPI
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.core.roles import Principal, Role
from qweon.features.auth.access import require
from qweon.tools.access_manifest import MANIFEST_PATH, DEMO_MANIFEST_PATH, build_manifest
from qweon.main import create_app
from tests.factories import bearer, make_org, make_session, make_user


def test_every_route_declares_exactly_one_policy(app: FastAPI) -> None:
    # Act
    manifest = build_manifest(app)

    # Assert
    assert manifest, "geen routes gevonden"
    assert all(entry["policy"] for entry in manifest)


def test_manifest_file_matches_the_application(app: FastAPI) -> None:
    # Arrange
    expected = build_manifest(app)

    # Act
    recorded = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))

    # Assert
    assert recorded == expected, (
        "access-policy-manifest.json is verouderd. Draai: npm run api:manifest"
    )


async def test_demo_manifest_includes_scoped_simulator(settings):
    configured = settings.model_copy(update={'demo_enabled':True,'demo_organisation_id':uuid.UUID(int=1)})
    app = create_app(settings=configured)
    try:
        manifest = build_manifest(app)
        assert json.loads(DEMO_MANIFEST_PATH.read_text()) == manifest
        assert [entry['path'] for entry in manifest if '/demo/' in entry['path']] == ['/api/demo/trips/{trip_id}/advance']
    finally:
        await app.state.engine.dispose()


@pytest.mark.parametrize(
    ("role", "kind", "expected"),
    [
        (Role.PLATFORM_ADMIN, "web", 403),
        (Role.ORG_ADMIN, "web", 403),
        (Role.PLANNER, "web", 200),
        (Role.DRIVER, "driver", 403),
        (None, None, 401),
    ],
)
async def test_role_guard_admits_only_the_listed_roles(
    role: Role | None,
    kind: str | None,
    expected: int,
    app: FastAPI,
    client: httpx.AsyncClient,
    db: AsyncSession,
    clock: FakeClock,
) -> None:
    # Arrange
    probe = APIRouter()

    @probe.get("/api/_probe")
    async def planner_only(
        principal: Principal = Depends(require(Role.PLANNER)),
    ) -> dict[str, str]:
        return {"role": principal.role.value}

    app.include_router(probe)
    headers: dict[str, str] = {}
    if role is not None and kind is not None:
        org = await make_org(db, clock)
        user = await make_user(
            db,
            clock,
            email=f"{role.value}@a.nl",
            role=role,
            organisation=None if role == Role.PLATFORM_ADMIN else org,
        )
        headers = bearer(await make_session(db, clock, user, kind=kind))

    # Act
    response = await client.get("/api/_probe", headers=headers)

    # Assert
    assert response.status_code == expected
