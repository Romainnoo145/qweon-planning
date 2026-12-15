"""Verzamelt alle modellen, zodat Alembic en tests de volledige metadata zien."""

from qweon.core.db import Base
from qweon.features.auth import models as auth_models
from qweon.features.demo import models as demo_models
from qweon.features.fleet import models as fleet_models
from qweon.features.orders import models as order_models
from qweon.features.planning import models as planning_models

metadata = Base.metadata

__all__ = ["auth_models", "demo_models", "fleet_models", "metadata", "order_models", "planning_models"]
