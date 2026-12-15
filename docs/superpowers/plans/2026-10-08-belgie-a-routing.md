# België-demo A — België en routeberekening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Native uitvoering heeft de voorkeur; dit plan is geen opdracht om subagents te starten.

**Goal:** Zestig Belgische leveringen/ophalingen betrouwbaar over zes busjes plannen, in één depotronde per busje.

**Architecture:** Behoud VROOM/OSRM en Qweons bestaande pickup/delivery-uitvoercontract. Voeg landbewuste adrescontrole, een optionele depotronde-adapter en een deduplicerende matrix-index toe. De Python-API controleert resultaten onafhankelijk voordat een voorstel wordt opgeslagen.

**Tech Stack:** Node 24/TypeScript, Zod, FastAPI/Pydantic, SQLAlchemy/Postgres/Alembic, bestaande OSRM/VROOM-images.

> **Stand 15 december 2026:** dit plan is van 8 oktober 2026 en is daarna niet bijgewerkt. Waar de code afwijkt, geldt de code. Het opleverbewijs van de demo staat in `docs/acceptance/belgie-demo.md`.

**Spec:** [Ontwerp en acceptatie](../specs/2026-10-08-belgie-demo.md), met name A en de projectbrede eisen.

## Global Constraints

- Gebruik dezelfde productcode voor demo en live; alleen scenario-inrichting en simulatie zijn demospecifiek.
- Maximaal 100 opdrachten, 10 voertuigen en 220 unieke matrixlocaties per berekening; geen stilzwijgende gedeeltelijke planning.
- Behoud Nederlandse adresondersteuning, tenantisolatie, revisions, pickup-before-delivery en capaciteitsvalidatie.
- Gewicht telt altijd mee; de België-demo rekent met gewicht en volume; ontbrekend volume wordt geen nul.
- Gebruik de bestaande React/TypeScript-, FastAPI/Postgres- en Node 24-stack; geen nieuwe applicatiebibliotheken tenzij aantoonbaar nodig.
- Overige projectbrede eisen uit de spec gelden onverkort. Dit plan maakt geen externe resources aan.

## Review Focus

- Een Belgische postcode naast een Nederlands cacheadres mag nooit een NL-cachehit krijgen — A1.
- Adres of land wijzigen mag eerder gevonden coördinaten niet laten doorleven — A2.
- Twee orders op dezelfde locatie moeten hun eigen IDs, hoeveelheden en afmelding houden — A3.
- Een te volle begin- of retourlading mag niet worden opgelost door een verborgen extra depotrit — A4.
- Handmatig sorteren, provideruitval of een vervalst solverantwoord mag geen ongeldige of half opgeslagen planning geven — A4/A5.

## Bestandsgrenzen

- `services/qweon-planner/src/geocoding/best.ts`: Belgische provideradapter en strikte matching.
- `services/qweon-planner/src/geocoding/country.ts`: NL/BE-typen en landgebonden cache-identiteit.
- `services/qweon-planner/src/matrix-points.ts`: deduplicatie en locatie-indexen; geen businessregels.
- `services/qweon-planner/src/single-depot.ts`: depotronde naar jobs en terug naar Qweon-taken.
- `services/qweon-planner/src/optimizer.ts`: orkestratie, spreiding en gedeelde resultaatcontrole; bestaande exports blijven bereikbaar.
- `apps/api/qweon/features/orders/` en `fleet/`: landopslag, contracts en adrescorrectie.
- `apps/api/qweon/features/planning/`: limieten, modus in snapshot en onafhankelijke validatie.
- `deployment/dev/compose.yaml`, `scripts/osrm-prepare.mjs`: regionale routingconfiguratie.

## A1 — Bewijs en implementeer Belgische adrescontrole

**Files:** Create `services/qweon-planner/src/geocoding/best.ts`, `src/geocoding/country.ts`, `tests/best.test.mjs`, `tests/fixtures/best/valid.json`, `tests/fixtures/best/ambiguous.json`, `docs/architecture/belgian-geocoding.md`. Modify planner `src/types.ts`, `providers.ts`, `config.ts`, `app.ts`, `server.ts`, `schemas.ts`, `geocode-cache.ts`, `tests/geocode.test.mjs`, `tests/http.test.mjs`, `API.md`.

**Interfaces:** `CountryCode = 'NL' | 'BE'`; `Address.countryCode?: CountryCode` (default NL). `resolveBelgianAddress(address: Address, options: ProviderOptions): Promise<{address: Address} | {reason: string}>`. `ProviderOptions.bestUrl?: string`; config env `BEST_ADDRESS_URL`. `geocodeCacheKey(country: CountryCode, address: string): string`. Existing `resolveAddress` remains the public entry point.

- [ ] Read the official BOSA OpenAPI/user guide and perform bounded lookups for one complete address in each region. Record endpoint/query fields, WGS84 ordering, exact-match criteria, attribution, response samples and timeout behavior in the architecture note. Only public sample addresses; no customer data. If the hosted service cannot support exact address lookup, record the failure and resolve that provider choice before implementing the adapter; do not substitute fabricated results.
- [ ] Add failing tests named `BE bypasses PDOK`, `Belgian house suffix must match`, `ambiguous address needs correction`, `provider failure never invents coordinates`, `NL and BE caches cannot collide`. Pin the boundary with:

```js
assert.notEqual(geocodeCacheKey('NL', text), geocodeCacheKey('BE', text));
assert.equal('coordinates' in unresolved, false);
assert.equal(pdokCallsForBelgianInput, 0);
```

- [ ] Run `node --test services/qweon-planner/tests/best.test.mjs services/qweon-planner/tests/geocode.test.mjs`; confirm the new contract fails before implementation.
- [ ] Implement the interfaces above using the proven BOSA response contract. Match street/house number/suffix/postcode/locality; preserve accents and supported language variants. Return a reason on ambiguity; never auto-accept postcode/municipality centroids. Keep the existing NL path. Prefix new cache keys by country and provider version; legacy cache reads are NL-only.
- [ ] Run the same tests plus `node --test services/qweon-planner/tests/http.test.mjs`; require all passing. Record that live-provider smoke checks are separate from deterministic unit tests. Commit the bounded A1 scope.

## A2 — Carry country through persistence and API

**Files:** Modify `apps/api/qweon/features/orders/{models,schemas,normalise,service,resolve,planner_client}.py`, `apps/api/qweon/features/fleet/{models,schemas,places,lookup}.py`, affected import mappings in `orders/imports.py`. Create `apps/api/migrations/versions/20261008_a8311bf2041c_address_country.py`, setting its parent to the actual current head at execution time. Test `apps/api/tests/test_orders.py`, `test_fleet.py`, `test_fleet_lookup.py`, `test_migrations.py`.

**Interfaces:** API JSON `countryCode: 'NL' | 'BE'` on stop inputs/outputs and place inputs/outputs; database `country_code` non-null, default `'NL'`, constrained to NL/BE. `PlannerClient.resolve(*, name, address, country_code='NL')` forwards `countryCode`. Existing imports without country remain NL. A new source fingerprint includes BE; omitted/default NL preserves historical import identity.

- [ ] Add failing tests `test_country_survives_create_patch_get_and_import`, `test_country_change_clears_old_geocode`, `test_default_nl_import_is_unchanged`, `test_be_lookup_reaches_belgian_provider`, and `test_country_patch_is_tenant_scoped`. Assert BE round-trip, null old coordinates after country-only change, unchanged legacy import, and 404 across tenants.
- [ ] Run `cd apps/api && QWEON_ENV_FILE=../../data/dev/api.env .venv/bin/python -m pytest -q tests/test_orders.py tests/test_fleet_lookup.py`; confirm new cases fail. Use only the test database from the existing fixture setup.
- [ ] Add the migration and propagate country through every address write/read/lookup. Treat land change like address change for invalidation. Keep explicitly submitted valid coordinates only with their updated address/country input.
- [ ] Run the affected API tests, then `npm run api:migrate` and `npm run api:check` against the local development database only; confirm migrations agree with metadata and legacy rows are NL. Commit A2.

## A3 — Lift limits coherently and reuse matrix coordinates

**Files:** Create `services/qweon-planner/src/matrix-points.ts`, `tests/matrix-points.test.mjs`. Modify `src/optimizer.ts`, `providers.ts`, `schemas.ts`, `app.ts`, `tests/{optimizer,http,reorder}.test.mjs`, `apps/api/qweon/features/planning/snapshot.py`, `apps/api/tests/test_planning.py`, `services/qweon-planner/API.md`, `deployment/dev/compose.yaml`.

**Interfaces:** `MatrixPoints` exposes `points: [number, number][]` and `index(point: [number, number]): number`; indexes use normalized six-decimal coordinates. `LIMITS={orders:100,vans:10,points:220}` and API `MAX_ORDERS=100`; 101 orders or 11 vehicles fail before any network call. One unique matrix point produces a 1×1 zero matrix locally.

- [ ] Add failing cases for 60/6, 100/10, 101/10, repeated depot coordinates, all addresses identical and two distinct order IDs sharing coordinates. Assert:

```js
assert.equal(points.index([3.25, 50.92]), points.index([3.25, 50.92]));
assert.equal(new Set(result.routes.flatMap(r => r.stops.map(s => s.orderId))).size, 60);
assert.equal(providerCallsAfterOverLimit, 0);
```

- [ ] Run `node --test services/qweon-planner/tests/matrix-points.test.mjs services/qweon-planner/tests/optimizer.test.mjs`; verify the boundary tests fail on the old limits.
- [ ] Route every job/shipment/vehicle location through `MatrixPoints`. Raise guards consistently; retain independent response limits. Because reorder resubmits the stored geometry, use a 12 MiB request limit for `/reorder` and retain 256 KiB for `/plan` and `/resolve`; test both declared and streamed oversize rejection before buffering. The API already limits planner responses to 8 MiB. Confirm the pinned OSRM binary supports matrix and route limits of 220, then configure those values. Maximum customer-task reorder remains 200 because 100 orders have 200 tasks; start/end add at most two routepoints.
- [ ] Run planner tests and `apps/api/tests/test_planning.py` using the A2 command pattern. Verify no task IDs or quantities are deduplicated. Commit A3.

## A4 — Model one depot round without intermediate reloads

**Files:** Create `services/qweon-planner/src/single-depot.ts`, `tests/single-depot.test.mjs`. Modify planner `src/{optimizer,reorder,schemas}.ts`, `tests/reorder.test.mjs`; API `features/planning/{schemas,snapshot,answer,service,reorder,out}.py`; API tests `test_planning.py`, `test_planning_reorder.py`, `fake_planner.py`.

**Interfaces:** `RoundMode='paired'|'single_depot_round'`; optional `PlanInput.roundMode` and `ProposalIn.round_mode`, default `paired`. `ProposalOut.roundMode` is derived from stored input snapshot. `compileSingleDepotRound(input: PlanInput)` returns a typed VROOM jobs/vehicles problem and task mapping. `expandSingleDepotRoute(...)` returns the existing Qweon route stop shape (two tasks per assigned order). Export these types from `single-depot.ts`; output route/stop IDs do not change format. Add optional proposal `warnings: string[]` end-to-end, default empty, for reduced spread.

- [ ] Add failing tests with 36 depot deliveries and 24 depot pickups, six vehicles. Add adversarial cases: total outbound load above capacity, return pickups above capacity, different depots, off-depot paired order in this mode, pinned vehicle, forged load, duplicate/missing task, and depot block dragged into the middle.
- [ ] Assert that every depot pickup precedes every customer task, every depot delivery follows it, and loads start/end at zero after normalized task expansion. Every transport has exactly one pickup and one delivery on one vehicle. Insufficient capacity leaves an explicit unassigned reason; it cannot add a depot visit. Run the failing tests before implementation.
- [ ] Compile depot-linked orders into jobs with delivery/pickup quantities. Reconstruct depot tasks around the solver's customer order; verify solver begin/end loads against reconstructed totals. Reuse independent load/pair validation after reconstruction. In `paired`, keep the existing shipment model.
- [ ] Use actual VROOM task counts for `max_tasks` in each mode. Preserve pinned assignments. If removing the spread limit is needed, expose a warning and keep capacity/round rules. Validate the same depot ordering in `reorder.ts` and independently in the Python answer parser. Include mode in snapshot fingerprints so stale proposals cannot cross modes.
- [ ] Run `node --test services/qweon-planner/tests/single-depot.test.mjs services/qweon-planner/tests/optimizer.test.mjs services/qweon-planner/tests/reorder.test.mjs` and focused API planning/reorder/release tests. Existing `paired` tests must keep their semantics. Commit A4.

## A5 — Prove routes on Belgian roads

**Files:** Create `deployment/dev/fixtures/belgie-60x6.json`, `scripts/belgie-routing-bench.mjs`, `docs/acceptance/belgie-routing.md`. Modify `scripts/osrm-prepare.mjs`, `deployment/dev/compose.yaml`, `.github/workflows/ci.yml` only for regional test configuration as needed. Fixture uses the `PlanInput` contract; C1 will reuse it.

**Interfaces:** `node scripts/belgie-routing-bench.mjs --fixture <path> --planner-url <internal-url> --runs 5` outputs counts, route lengths, elapsed milliseconds, validation results and dataset version, no addresses or credentials. This benchmark calls Qweon's `/plan`, not VROOM directly.

- [ ] First run CLI capability/account checks required by AGENTS before using Docker. Prepare `europe/belgium` separately; change healthcheck coordinates according to dataset. Preserve Utrecht test routing by explicit dataset configuration, not overwriting it silently.
- [ ] Run five requests using the feasible 60/6 fixture. Assert 60 unique assigned order IDs, 120 tasks, six non-empty routes, zero unassigned, valid kg/volume at every step, no intermediate depot tasks and real road geometry. Target each run ≤30 seconds; record measurements and actual host resources.
- [ ] Repeat a request after stopping only the test planner/provider: expected readable 503 and no new persisted proposal. Restart and verify recovery. Use the dedicated test environment, never interrupt a shared service.
- [ ] Record dataset provenance, address-provider proof, timing and remaining limitations in the acceptance document. Add the Belgian integration check to the appropriate CI/staging lane without removing NL checks. Commit A5 and hand its contracts to B/C.
