"""Vaste kleur per busje: dezelfde in de lijst, op de kaart en in de chauffeursapp.

De sleutels staan ook in de migratie en als tokens in apps/web (--color-qw-van-*). Volgorde is de
volgorde waarin nieuwe busjes een kleur krijgen. Alle tien zijn getest op contrast (licht getal op
de kleur en de kleur op de kaartachtergrond ≥ 5:1) en wijken duidelijk af van ophalen (lime),
afleveren (oranje) en fout (rood).
"""

from collections import Counter
from collections.abc import Iterable
from typing import Literal, get_args

VanColor = Literal[
    "petrol", "pruim", "bos", "roest", "indigo", "oker", "framboos", "teal", "leisteen", "olijf"
]
VAN_COLORS: tuple[str, ...] = get_args(VanColor)


def next_color(in_use: Iterable[str]) -> str:
    """Eerste kleur die het minst vaak voorkomt bij de busjes van de organisatie."""
    counts = Counter(in_use)
    return min(VAN_COLORS, key=lambda color: (counts[color], VAN_COLORS.index(color)))
