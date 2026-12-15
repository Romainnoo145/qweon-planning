import uuid
from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class DemoDays(BaseModel):
    example: date
    practice: date
    exceptions: date
    empty: date


class DemoMetadata(BaseModel):
    scenarioId: str
    revision: int
    days: DemoDays


class AdvanceIn(BaseModel):
    model_config = ConfigDict(extra='forbid')
    revision: int = Field(ge=1)
    idempotencyKey: uuid.UUID


class AdvanceOut(BaseModel):
    tripId: uuid.UUID
    completedStopId: uuid.UUID
    tripRevision: int
    status: Literal['released', 'in_progress', 'completed']
