# België-demo B — complete desktopflow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Native uitvoering heeft de voorkeur; dit plan is geen opdracht om subagents te starten.

**Goal:** De klant kan zonder JSON of telefoon opdrachten beheren, zes ritten plannen, aanpassen en vrijgeven, en de uitvoering begrijpen.

**Architecture:** Breid de bestaande schermen uit; geen aparte namaakapp. Gebruik A's country/roundMode-contracten, bestaande preferredVehicleId/reorder/release-flow en een afgeleide uitvoeringsstatus uit echte ritstops. De simulator zelf wordt in C toegevoegd.

**Tech Stack:** React 19, TypeScript, TanStack Query, bestaande componenten, MapLibre, FastAPI/Postgres, Vitest/Playwright.

> **Stand 15 december 2026:** dit plan is van 8 oktober 2026 en is daarna niet bijgewerkt. Waar de code afwijkt, geldt de code. Het opleverbewijs van de demo staat in `docs/acceptance/belgie-demo.md`.

**Spec:** [Ontwerp en acceptatie](../specs/2026-10-08-belgie-demo.md), met name B. **Dependency:** [Plan A](2026-10-08-belgie-a-routing.md).

## Global Constraints

- Gebruik dezelfde productcode voor demo en live; alleen scenario-inrichting en simulatie zijn demospecifiek.
- Behoud Nederlandse adresondersteuning, tenantisolatie, revisions, pickup-before-delivery en capaciteitsvalidatie.
- Gewicht telt altijd mee; de België-demo rekent met gewicht en volume; ontbrekend volume wordt geen nul.
- Desktopacceptatie op 1366×768 en 1440×900; de demo mag geen telefoon of JSON-bestand vereisen.
- Gebruik de bestaande React/TypeScript-, FastAPI/Postgres- en Node 24-stack; geen nieuwe applicatiebibliotheken tenzij aantoonbaar nodig.
- Overige projectbrede eisen uit de spec gelden onverkort; wijzig geen design-systemtokens voor deze functionele uitbreiding.

## Review Focus

- Een adresboekkeuze gevolgd door typen mag geen oude coördinaten bewaren — B1.
- Een ontbrekend volume mag niet als voldoende vrije ruimte worden weergegeven — B2.
- Dezelfde garage kan later in de rit terugkomen; niet-aangrenzende bezoeken blijven afzonderlijk — B3.
- Een eerdere rit met hetzelfde busje mag geen voortgang aan het huidige voorstel geven — B3/B4.
- Een klant die na vrijgave of in een verouderd tabblad wijzigt, krijgt uitleg en behoudt de opgeslagen planning — B4/B5.

## Bestandsgrenzen

- `features/orders/AddressPicker.tsx`: adresboekkeuze plus handmatige invoer; geen geocoder in de browser.
- `features/planning/PlanningOptions.tsx`: dimensies en rondekeuze.
- `features/planning/visits.ts`: uitsluitend visuele groepering van aaneengesloten taken.
- `apps/api/qweon/features/orders/execution.py`: gebatchte read-modelquery voor uitvoering.
- Bestaande order-, fleet- en planningspagina's blijven de productroutes.

## B1 — Opdrachten en adressen invullen zonder import

**Files:** Create `apps/web/src/features/orders/AddressPicker.tsx`, `AddressPicker.test.tsx`. Modify `features/orders/{OrderForm,CorrectionPanel,OrderDetail,OrdersList}.tsx`, `orders/{api,labels}.ts`, `features/fleet/{api,forms}.ts`, `fleet/components/PlacePanel.tsx`, `features/map/MapCanvas.tsx`, `features/orders/OpdrachtenPage.test.tsx`, `helpers.test.ts`, `features/fleet/forms.test.ts`.

**Interfaces:** `AddressPicker` receives `{value: {name,address,countryCode,coordinates?}, places: Place[], onChange(value)}` using A2's exact JSON shape. Active places only; selecting a place copies country and verified coordinates. Editing address/country clears coordinates. Backend remains authoritative.

- [ ] Add tests `select Belgian addressbook entry`, `typed address clears selected coordinates`, `country persists through order edit`, `manual create needs no import`, and `map starts at organisation depot`. Assert serialized BE and cleared coordinates after edits.
- [ ] Run `npm run test --workspace @qweon/web -- src/features/orders/AddressPicker.test.tsx src/features/orders/OpdrachtenPage.test.tsx`; confirm new cases fail.
- [ ] Implement the picker in both order endpoints and place forms. Keep manual text input and correction possible when addressbook is empty. Use depot/fleet coordinates for initial map bounds, with existing NL fallback only when no location is known. Never center a loaded Belgian scenario on Utrecht.
- [ ] Replace customer-facing 'Pakketjes' with 'Aantal stuks' and counts with 'stuk/stuks'; keep JSON `packages` backward compatible. Use a generic goods hint, with bands/wheels examples in demo data. Apply shared copy to route detail and affected driver display helpers where the same quantity appears, without changing mobile layout.
- [ ] Run focused web tests, `npm run typecheck`, and affected driver unit/type checks only if shared contract/copy changed. Commit B1.

## B2 — Capaciteit en rondekeuze daadwerkelijk meesturen

**Files:** Create `apps/web/src/features/planning/PlanningOptions.tsx`. Modify `apps/web/src/features/planning/{api,queries,model}.ts`, `apps/web/src/pages/DagplanningPage.tsx`, `apps/web/src/features/planning/{RouteCard,StopShipment}.tsx`, `apps/web/src/features/planning/DagplanningPage.test.tsx`, `apps/web/src/features/planning/model.test.ts`.

**Interfaces:** `calculateProposal(day: string, vehicleIds: string[], options: {dimensions: Dimension[]; roundMode: RoundMode}): Promise<Proposal>`. `Dimension='weightKg'|'volumeLiters'|'loadMeterHundredths'`; import/export a single web type. `Proposal` includes A4's `roundMode` and `warnings` defaults for older responses.

- [ ] Add tests that weight cannot be unchecked, volume selection sends `['weightKg','volumeLiters']`, round mode is posted, missing vehicle volume is explained, and warnings remain visible. Assert a missing quantity renders 'Onbekend', not `0`.
- [ ] Run `npm run test --workspace @qweon/web -- src/features/planning/DagplanningPage.test.tsx src/features/planning/model.test.ts`; confirm the new request assertions fail.
- [ ] Implement controls with exact labels 'Gewicht', 'Volume', 'Laadmeters', 'Eén depotronde', 'Losse transporten'. Default to single-depot mode only for a common start/return depot. The demo default from C is weight+volume. Reflect actual persisted proposal options after reload; changing options invalidates the displayed concept and requires a new calculation.
- [ ] Show kg and m³ capacity/load consistently, convert liters to m³ for display only, preserve integer planning quantities. Show 'Geschatte rijtijd' and explain that loading/unloading time is excluded. Surface not-plannable, unassigned and spread warnings near the action area.
- [ ] Run focused tests and typecheck; verify the missing-volume exception through the real API in B5. Commit B2.

## B3 — Leesbare bezoeken en juiste ritvoortgang

**Files:** Create `apps/web/src/features/planning/visits.ts`, `visits.test.ts`. Modify `planning/{StopTimeline,StopShipment,RouteCard,ProposalView}.tsx`, `planning/model.ts`, `planning/model.test.ts`.

**Interfaces:** `groupAdjacentVisits(stops: PlannedStop[]): VisitGroup[]`; `VisitGroup={key:string, stops:PlannedStop[], coordinates:LatLng|null}`. `key` is derived from the first task ID, never customer name. Progress uses `route.tripId === trip.id`; no vehicle-only fallback for released routes with a known trip ID. Reorder expands every group back to the complete original `orderStopId[]` contract.

- [ ] Add cases: ten depot pickup tasks display one expandable group while keeping ten IDs; same garage pickup/delivery on adjacent rows shows both; non-adjacent same location remains two groups; different trip same vehicle has no effect.

```ts
expect(groupAdjacentVisits([a, b, c]).map(g => g.stops.length)).toEqual([2, 1]);
expect(groupAdjacentVisits([a, c, b])).toHaveLength(3);
expect(progressForRoute(route, [unrelatedTrip])).toBeNull();
```

- [ ] Run `npm run test --workspace @qweon/web -- src/features/planning/visits.test.ts src/features/planning/model.test.ts`; require failing new cases first.
- [ ] Implement presentation grouping without merging storage records. Depot groups stay pinned before/after customer visits in single-round mode; users reorder customer visits. The backend still validates every expanded task order. Keep an accessible keyboard alternative for sorting.
- [ ] Run focused tests and `npm run typecheck`. Visually inspect six route cards, depot groups and an expanded garage visit at both desktop sizes. Commit B3.

## B4 — Planbaar is niet hetzelfde als afgerond

**Files:** Create `apps/api/qweon/features/orders/execution.py`, `apps/api/tests/test_order_execution.py`. Modify `features/orders/{schemas,service}.py`, web `features/orders/{api,labels}.ts`, `orders/{OrdersList,OrderDetail}.tsx`, `planning/ProposalView.tsx`, related tests.

**Interfaces:** `execution_by_order(db: AsyncSession, principal: Principal, order_ids: list[UUID]) -> dict[UUID, Literal['not_started','in_progress','completed']]`; query only relevant released trip records. `OrderOut.executionStatus` is nullable for no active/relevant released trip. Do not change `Order.status` or persist a second completion state.

- [ ] Add failing API tests for release/no completed tasks, pickup only, both tasks completed, undo, withdrawn/re-released plans and tenant isolation. Assert values respectively `not_started`, `in_progress`, `completed`; old withdrawn trips must not determine new status. Assert a list request uses a batched read, not one query per order.
- [ ] Run `cd apps/api && QWEON_ENV_FILE=../../data/dev/api.env .venv/bin/python -m pytest -q tests/test_order_execution.py`; verify the new contract fails.
- [ ] Implement the read model and propagate to list/detail. Rename the ready label to 'Planbaar' everywhere on desktop. Render execution as 'Nog niet gestart', 'Onderweg' or 'Afgerond' beside planning status. Keep cancel distinct and show an accurate reason when a started release cannot be withdrawn.
- [ ] Test shared-cache invalidation after release/withdraw/progress updates. Run API execution/release/driver tests and focused web order/planning tests. Commit B4.

## B5 — Verifieer de hele productflow op desktop

**Files:** Create `e2e/tests/belgie-desktop.spec.ts`; modify `e2e/tests/support.ts`, `e2e/README.md`; create `docs/acceptance/belgie-desktop.md`. C extends this test for scenario selection and simulation.

**Interfaces:** Tests provision a dedicated test organisation with A5 data via test helpers; customer browser actions never use JSON import. Existing production endpoints remain the only way to edit/release.

- [ ] Cover create/edit/cancel, addressbook reuse and BE correction, weight+volume calculation, pin to other van then recalculate, customer-stop reorder, driver assignment, release, withdraw before start and rejection after start. Change the source order in another tab and prove revision conflict preserves the valid stored plan.
- [ ] Run `node e2e/support/stack.mjs -- npx playwright test -c e2e/playwright.config.ts e2e/tests/belgie-desktop.spec.ts` against the dedicated Belgian test stack. Configure the stack's existing internal provider URLs for that dataset; do not replace shared developer routing services.
- [ ] Test 1366×768 and 1440×900 explicitly; inspect screenshots for usable tables, route cards, modal actions and map. Verify no horizontal overflow, blocked action buttons or browser exceptions. Use representative real browser interaction in addition to API assertions.
- [ ] Record successful flows, measured limitations and screenshots in the acceptance document; no pass claims based solely on mocked tests. Commit B5. Then continue with C's seed/simulator/publication flow.
