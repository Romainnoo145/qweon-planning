"""A dated copy of the versioned synthetic fixture; never based on the server's next boot."""
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ConfigDict, Field
from qweon.features.orders.schemas import OrderRowIn, StopIn

ROOT = Path(__file__).resolve().parents[5]


class Config(BaseModel):
    model_config = ConfigDict(extra='forbid')
    version: str
    organisationName: str
    loginEmail: str
    sourceFixture: str
    drivers: list[str] = Field(min_length=6, max_length=6)
    vehicleNames: list[str] = Field(min_length=6, max_length=6)


class Capacity(BaseModel):
    weightKg: int = Field(gt=0)
    volumeLiters: int = Field(gt=0)


class VehicleInput(BaseModel):
    id: str
    capacity: Capacity


class DemoData(BaseModel):
    fictional: Literal[True]
    depot: StopIn
    places: list[StopIn] = Field(min_length=36, max_length=36)
    orders: list[OrderRowIn] = Field(min_length=60, max_length=60)
    addressSource: str
    addressVerifiedOn: date


class Source(BaseModel):
    vehicles: list[VehicleInput] = Field(min_length=6, max_length=6)
    demo: DemoData


class ScenarioDay(BaseModel):
    date: date
    orders: list[OrderRowIn]


class Scenario(BaseModel):
    config: Config
    depot: StopIn
    places: list[StopIn]
    vehicles: list[VehicleInput]
    drivers: list[str]
    days: dict[str, ScenarioDay]


def brussels_date(now: datetime) -> date:
    return now.astimezone(ZoneInfo('Europe/Brussels')).date()


def load_scenario(anchor: date) -> Scenario:
    config = Config.model_validate_json((ROOT / 'scripts/demo/scenarios/belgie.json').read_text())
    source = Source.model_validate_json((ROOT / config.sourceFixture).read_text())
    days = {}
    for offset, name in enumerate(('example', 'practice', 'exceptions', 'empty')):
        rows = []
        originals = source.demo.orders if offset < 2 else source.demo.orders[:6] if offset == 2 else []
        for index, original in enumerate(originals):
            row = original.model_dump(mode='python', by_alias=True)
            row['id'] = f'{name.upper()}-{index+1:03}'
            if name == 'exceptions':
                labels = ['Adres controleren', 'Gewicht ontbreekt', 'Volume ontbreekt', 'Te groot voor elk busje', 'Geannuleerd', 'Correcte opdracht']
                row['reference'] = f'{labels[index]} · voorbeeld'
                if index == 0:
                    row['delivery'].update(address='Stationsstraat, België', coordinates=None)
                elif index == 1:
                    row['weightKg'] = None
                elif index == 2:
                    row['volumeM3'] = None
                elif index == 3:
                    row.update(weightKg=1500, volumeM3=15)
            rows.append(OrderRowIn.model_validate(row))
        days[name] = ScenarioDay(date=anchor+timedelta(days=offset), orders=rows)
    return Scenario(config=config, depot=source.demo.depot, places=source.demo.places, vehicles=source.vehicles, drivers=config.drivers, days=days)
