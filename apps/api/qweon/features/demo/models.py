import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import Date, ForeignKey, Integer, String, UniqueConstraint, Uuid
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from qweon.core.db import Base
from qweon.core.scoping import OrgScoped


class DemoScenario(OrgScoped, Base):
    __tablename__ = 'demo_scenarios'
    __table_args__ = (UniqueConstraint('organisation_id'),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    version: Mapped[str] = mapped_column(String(60))
    anchor_date: Mapped[date] = mapped_column(Date)
    revision: Mapped[int] = mapped_column(Integer, default=1)
    updated_at: Mapped[datetime]


class DemoAction(OrgScoped, Base):
    __tablename__ = 'demo_actions'
    __table_args__ = (UniqueConstraint('organisation_id', 'idempotency_key'),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    idempotency_key: Mapped[uuid.UUID] = mapped_column(Uuid)
    trip_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('trips.id', ondelete='CASCADE'))
    input_revision: Mapped[int] = mapped_column(Integer)
    response: Mapped[Any] = mapped_column(JSONB)
    actor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id', ondelete='RESTRICT'))
    created_at: Mapped[datetime]


class DemoMail(Base):
    """Private delivery receipts only; authentication links are deliberately not retained."""
    __tablename__ = 'demo_mail'
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    recipient: Mapped[str] = mapped_column(String(254))
    subject: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime]
