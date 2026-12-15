# Qweon-plandienst: API-contract

Interne dienst achter de Qweon-API (D12). Geen eigen authenticatie: luistert standaard alleen op `127.0.0.1`; in een container `HOST=0.0.0.0` op een privénetwerk. Alle antwoorden zijn JSON met `Cache-Control: no-store`.

## Omgevingsvariabelen

| Naam                     | Verplicht | Standaard                                           | Betekenis                                                                                                                     |
| ------------------------ | --------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `OSRM_URL`               | ja        | geen                                                | Eigen OSRM-server (lokaal `http://127.0.0.1:5001`). Geen publieke fallback: zonder deze waarde stopt de dienst bij opstarten. |
| `VROOM_URL`              | ja        | geen                                                | Eigen VROOM-server (lokaal `http://127.0.0.1:3301`). Idem.                                                                    |
| `PDOK_LOCATIESERVER_URL` | nee       | `https://api.pdok.nl/bzk/locatieserver/search/v3_1` | PDOK Locatieserver voor Nederlandse adressen.                                                                                 |
| `GEOCODE_CACHE_PATH`     | nee       | `data/planner/geocode.sqlite`                       | Blijvende adrescache (SQLite); `:memory:` voor tests.                                                                         |
| `HOST`                   | nee       | `127.0.0.1`                                         | Luisteradres.                                                                                                                 |
| `PORT`                   | nee       | `3100`                                              | Poort.                                                                                                                        |

Bij een ontbrekende of ongeldige waarde schrijft de dienst één regel `{"level":"fatal","event":"config_invalid",...}` naar stderr en stopt met code 1.

## Grenzen

| Grens                                 | Waarde | Fout                 |
| ------------------------------------- | ------ | -------------------- |
| Opdrachten per berekening             | 40     | 422 `LIMIT_ORDERS`   |
| Busjes per berekening                 | 10     | 422 `LIMIT_VANS`     |
| Laad-, los-, vertrek- en retourpunten | 100    | 422 `LIMIT_POINTS`   |
| Grootte van de invoer                 | 256 kB | 413 `BODY_TOO_LARGE` |

De opdracht- en busjesgrenzen gaan vóór de veldcontrole en vóór elk verzoek aan OSRM of VROOM. Een overschreden grens levert nooit een (gedeeltelijke) route op.

## Routes

### `GET /health`

`200 {"status":"ok"}`. Controleert alleen dat de dienst draait, niet OSRM/VROOM.

### `POST /plan`

Berekent een voorstel. Coördinaten zijn `[lng, lat]`.

```json
{
  "revision": "string",
  "date": "JJJJ-MM-DD",
  "dimensions": ["weightKg", "volumeLiters?", "loadMeterHundredths?"],
  "orders": [
    {
      "id": "O1",
      "pickup": [5.12, 52.09],
      "delivery": [4.48, 51.92],
      "demand": { "weightKg": 120 },
      "vehicleId": "V1 (optioneel: vast busje)"
    }
  ],
  "vehicles": [
    {
      "id": "V1",
      "driverId": "D1 (optioneel)",
      "capacity": { "weightKg": 1000 },
      "start": [5.12, 52.09],
      "end": "[lng, lat] (optioneel)"
    }
  ]
}
```

`dimensions` begint altijd met `weightKg`. Een opdracht zonder gecontroleerde locatie, zonder geldige hoeveelheid of die in geen enkel busje past, komt in `unassigned` met een reden; er wordt nooit een waarde verzonnen.

Antwoord `200`:

```json
{
  "revision": "string",
  "date": "JJJJ-MM-DD",
  "dimensions": ["weightKg"],
  "engine": "VROOM + OSRM",
  "calculatedAt": "ISO-tijd",
  "routes": [
    {
      "vehicleId": "V1",
      "driverId": "D1",
      "capacity": { "weightKg": 1000 },
      "stops": [
        {
          "id": "V1:O1:pickup",
          "orderId": "O1",
          "kind": "pickup",
          "coordinates": [5.12, 52.09],
          "load": { "weightKg": 120 },
          "remaining": { "weightKg": 880 }
        }
      ],
      "distanceMeters": 0,
      "durationSeconds": 0,
      "geometry": { "type": "LineString", "coordinates": [] }
    }
  ],
  "unassigned": [{ "orderId": "O9", "reason": "Een gecontroleerde laad- of loslocatie ontbreekt." }]
}
```

Het antwoord van VROOM wordt onafhankelijk nagerekend: ophalen vóór afleveren in hetzelfde busje, lading nooit boven de capaciteit en iedere opdracht precies één keer. Klopt iets niet, dan volgt 422 `PLANNING_FAILED` in plaats van een route.

### `POST /reorder`

Handmatige volgorde voor één busje, zonder de andere ritten of het opgeslagen voorstel te wijzigen.

```json
{
  "input": { "...": "zelfde vorm als /plan" },
  "proposal": { "routes": [] },
  "vehicleId": "V1",
  "stopIds": ["V1:O1:pickup", "V1:O1:delivery"]
}
```

`stopIds` moet precies de stops van dat busje bevatten. Antwoord: het bijgewerkte voorstel (zelfde vorm als `/plan`). Afleveren vóór ophalen of tijdelijke overbelading geeft 422 `PLANNING_FAILED`.

### `POST /resolve`

Zoekt de locatie van een Nederlands adres via PDOK.

```json
{
  "name": "optioneel",
  "address": "Oudegracht 40, 3511 AR Utrecht",
  "coordinates": { "lat": 52.09, "lng": 5.11 }
}
```

- Met `coordinates`: die worden gecontroleerd en overgenomen (handmatige correctie), zonder PDOK.
- Buitenlandse of onleesbare adressen gaan **nergens** heen; het antwoord vraagt om handmatige coördinaten.
- PDOK geeft altijd iets terug, ook bij onzin. Een kandidaat telt alleen als postcode, huisnummer, huisletter/toevoeging, plaats en straat overeenkomen met wat is ingevuld. Meerdere passende kandidaten of alleen een ander adres leveren een reden op, geen gok.
- Gevonden locaties komen in de adrescache (genormaliseerd adres, coördinaten, bron, tijdstip) en overleven een herstart.

Antwoord `200`: `{"address": {..., "coordinates": {"lat", "lng"}}}` of `{"reason": "..."}` (het adres moet worden gecorrigeerd).

## Fouten

Altijd `{"error": "Nederlandse melding", "code": "STABIELE_CODE", "issues"?: [{"path": "orders.0.pickup.0", "message": "..."}]}`.

| Code                                           | Status    | Wanneer                                                    |
| ---------------------------------------------- | --------- | ---------------------------------------------------------- |
| `INVALID_JSON`                                 | 400       | Invoer is geen JSON                                        |
| `INVALID_INPUT`                                | 422       | Velden kloppen niet; `issues` noemt de velden (hooguit 20) |
| `LIMIT_ORDERS` / `LIMIT_VANS` / `LIMIT_POINTS` | 422       | Grens overschreden                                         |
| `PLANNING_FAILED`                              | 422       | Planning kan niet of VROOM gaf een onveilige uitkomst      |
| `BODY_TOO_LARGE`                               | 413       | Invoer groter dan 256 kB                                   |
| `NOT_FOUND` / `METHOD_NOT_ALLOWED`             | 404 / 405 | Onbekende route of verkeerde methode (`Allow`-header)      |
| `PROVIDER_UNAVAILABLE`                         | 503       | OSRM, VROOM of PDOK onbereikbaar of fout; opnieuw proberen |
| `PROVIDER_INVALID_RESPONSE`                    | 502       | Onbruikbaar antwoord van OSRM, VROOM of PDOK               |
| `CONFIG_MISSING` / `INTERNAL_ERROR`            | 500       | Configuratie- of programmafout                             |

Bij iedere fout blijft een eerder opgeslagen voorstel ongewijzigd; de dienst slaat zelf niets op behalve de adrescache.

## Logging

Eén JSON-regel per verzoek op stdout: `time`, `method`, `route`, `status`, `duration_ms` en bij een fout `error_code`. Nooit adressen, namen of andere inhoud van het verzoek.
