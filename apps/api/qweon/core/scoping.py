"""Organisatiescheiding op de datalaag (masterprompt §5).

Ieder bedrijfsmodel erft OrgScoped. Queries op zulke modellen lopen via scoped_select,
scoped_update of get_scoped; een architectuurtest bewaakt dat er nergens anders direct op
gefilterd wordt. Een object van een andere organisatie is voor de aanroeper onvindbaar (404),
nooit 403.
"""

import uuid
from typing import Any, TypeVar

from sqlalchemy import ForeignKey, Select, Update, Delete, delete, inspect, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, declared_attr, mapped_column

from qweon.core.roles import Principal


class OrgScoped:
    @declared_attr
    def organisation_id(cls) -> Mapped[uuid.UUID]:
        return mapped_column(
            ForeignKey("organisations.id", ondelete="RESTRICT"), index=True, nullable=False
        )


M = TypeVar("M", bound=OrgScoped)


def _org_column(model: type[OrgScoped]) -> Any:
    return model.organisation_id


def scoped_select(model: type[M], principal: Principal) -> Select[tuple[M]]:
    organisation_id = principal.require_organisation()
    return select(model).where(_org_column(model) == organisation_id)


def organisation_select(model: type[M], organisation_id: uuid.UUID) -> Select[tuple[M]]:
    """For authenticated identity lookup and explicitly scoped operator commands."""
    return select(model).where(_org_column(model) == organisation_id)


def scoped_delete(model: type[M], principal: Principal) -> Delete:
    return delete(model).where(_org_column(model) == principal.require_organisation())


def scoped_update(model: type[M], principal: Principal) -> Update:
    organisation_id = principal.require_organisation()
    return update(model).where(_org_column(model) == organisation_id)


async def get_scoped(
    db: AsyncSession,
    model: type[M],
    object_id: uuid.UUID,
    principal: Principal,
    *,
    for_update: bool = False,
) -> M | None:
    primary_key = inspect(model).primary_key[0]
    statement = scoped_select(model, principal).where(primary_key == object_id)
    if for_update:
        statement = statement.with_for_update()
    result = await db.execute(statement)
    return result.scalar_one_or_none()
