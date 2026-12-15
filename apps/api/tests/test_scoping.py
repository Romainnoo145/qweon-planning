import uuid

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.clock import FakeClock
from qweon.core.roles import Principal, Role
from qweon.core.scoping import get_scoped, scoped_select
from qweon.features.auth.models import Membership
from tests.factories import make_org, make_user


def _principal(organisation_id: uuid.UUID | None, role: Role = Role.PLANNER) -> Principal:
    return Principal(
        user_id=uuid.uuid4(),
        session_id=uuid.uuid4(),
        role=role,
        organisation_id=organisation_id,
        email="x@a.nl",
        name="X",
    )


async def test_scoped_queries_only_see_the_own_organisation(
    db: AsyncSession, clock: FakeClock
) -> None:
    # Arrange
    org_a = await make_org(db, clock, "A")
    org_b = await make_org(db, clock, "B")
    await make_user(db, clock, email="p@a.nl", role=Role.PLANNER, organisation=org_a)
    user_b = await make_user(db, clock, email="p@b.nl", role=Role.PLANNER, organisation=org_b)
    membership_b = (
        await db.execute(scoped_select(Membership, _principal(org_b.id)))
    ).scalar_one()
    assert membership_b.user_id == user_b.id

    # Act
    visible_to_a = (await db.execute(scoped_select(Membership, _principal(org_a.id)))).scalars()
    cross = await get_scoped(db, Membership, membership_b.id, _principal(org_a.id))
    own = await get_scoped(db, Membership, membership_b.id, _principal(org_b.id))

    # Assert
    assert [m.organisation_id for m in visible_to_a] == [org_a.id]
    assert cross is None
    assert own is not None and own.id == membership_b.id


def test_platform_principal_has_no_organisation_scope() -> None:
    # Act + Assert
    with pytest.raises(PermissionError):
        scoped_select(Membership, _principal(None, Role.PLATFORM_ADMIN))
