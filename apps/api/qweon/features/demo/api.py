import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Request

from qweon.core.db import DbSession
from qweon.core.roles import Principal, Role
from qweon.features.auth.access import require
from qweon.features.demo.schemas import AdvanceIn, AdvanceOut
from qweon.features.demo.service import advance

router = APIRouter(prefix='/api/demo', tags=['demo'])
DemoUser = Annotated[Principal, Depends(require(Role.ORG_ADMIN, Role.PLANNER))]


@router.post('/trips/{trip_id}/advance')
async def simulate(trip_id: uuid.UUID, body: AdvanceIn, principal: DemoUser, request: Request, db: DbSession) -> AdvanceOut:
    return await advance(db, request.app.state.settings, principal, trip_id, body, request.app.state.clock.now())
