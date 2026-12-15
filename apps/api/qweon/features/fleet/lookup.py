"""Locatie zoeken voor een adres in het adresboek, via de plandienst (PDOK, alleen Nederland).

Slaat niets op: de planner ziet de gevonden coördinaten in het formulier, kan ze corrigeren en
slaat het adres daarna zelf op. Storing van de plandienst geeft 503 (zie planner_client).
"""

from pydantic import BaseModel, ConfigDict, Field
from typing import Literal

from qweon.features.orders.planner_client import PlannerClient, Resolved

# Zelfde precisie als het adresboek bewaart (PlaceIn: 6 decimalen, ongeveer 10 cm), zodat een
# gevonden locatie ongewijzigd kan worden opgeslagen.
PLACE_DECIMALS = 6


class LookupIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    address: str = Field(min_length=3, max_length=255)
    country_code: Literal['NL', 'BE'] = Field(default='NL', alias='countryCode')


class LookupCoordinates(BaseModel):
    lat: float
    lng: float


class LookupOut(BaseModel):
    """Precies één van beide: coördinaten, of de reden waarom het adres niet te vinden is."""

    coordinates: LookupCoordinates | None = None
    reason: str | None = None


async def lookup_place(planner: PlannerClient, data: LookupIn) -> LookupOut:
    outcome = await planner.resolve(name=None, address=data.address.strip(), country_code=data.country_code)
    if isinstance(outcome, Resolved):
        return LookupOut(
            coordinates=LookupCoordinates(
                lat=round(outcome.lat, PLACE_DECIMALS), lng=round(outcome.lng, PLACE_DECIMALS)
            )
        )
    return LookupOut(reason=outcome.reason)
