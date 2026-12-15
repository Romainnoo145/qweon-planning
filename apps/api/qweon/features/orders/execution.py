"""Uitvoering afleiden uit actuele vrijgegeven ritstops, in één query per lijst."""
import uuid
from typing import Literal
from sqlalchemy import func
from sqlalchemy.ext.asyncio import AsyncSession
from qweon.core.roles import Principal
from qweon.core.scoping import scoped_select
from qweon.features.planning.models import Trip, TripStop, Proposal

Execution = Literal['not_started', 'in_progress', 'completed']

async def execution_by_order(db:AsyncSession, principal:Principal, order_ids:list[uuid.UUID]) -> dict[uuid.UUID,Execution]:
    if not order_ids:
        return {}
    org=principal.require_organisation()
    statement=(scoped_select(TripStop,principal)
        .join(Trip,Trip.id==TripStop.trip_id).join(Proposal,Proposal.id==Trip.proposal_id)
        .where(TripStop.order_id.in_(order_ids),Trip.organisation_id==org,Proposal.organisation_id==org,Proposal.status=='released',Trip.status.in_(('released','in_progress','completed')))
        .with_only_columns(TripStop.order_id,func.count(),func.count().filter(TripStop.status=='completed'))
        .group_by(TripStop.order_id))
    return {order_id: ('completed' if done==total else 'in_progress' if done else 'not_started') for order_id,total,done in (await db.execute(statement))}
