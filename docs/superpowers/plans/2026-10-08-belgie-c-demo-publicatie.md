# België-demo C — scenario, hosting en oplevering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Native uitvoering heeft de voorkeur; dit plan is geen opdracht om subagents te starten.

**Goal:** Een beveiligde, blijvende desktopdemo met België-scenario via een URL opleveren, inclusief testbewijs en klikhandleiding.

**Architecture:** Een aparte demo-omgeving gebruikt dezelfde applicatie-images als live, met een gecontroleerde scenariofixture en server-side afgeschermde simulatie. Eén EU-server draait de bestaande diensten achter Caddy. Seed/reset is een expliciete beheeractie, nooit een bijeffect van starten of deployen.

**Tech Stack:** Bestaande React/FastAPI/Node-stack, Postgres, Docker Compose, Caddy, OSRM/VROOM, bestaande back-upscripts, Playwright.

> **Stand 15 december 2026:** dit plan is van 8 oktober 2026 en is daarna niet bijgewerkt. Waar de code afwijkt, geldt de code. Het opleverbewijs van de demo staat in `docs/acceptance/belgie-demo.md`. De hosting is anders uitgevoerd dan C3 beschrijft: op 8 oktober 2026 is gekozen voor Vercel in plaats van één server met Docker Compose en Caddy (zie `docs/operations/belgie-hosting.md`, `vercel.json`, `Dockerfile.vercel` en `deployment/app/`). De Compose-, Caddy- en env-bestanden uit C3 zijn nooit gemaakt.

**Spec:** [Ontwerp en acceptatie](../specs/2026-10-08-belgie-demo.md), met name C, hosting en acceptatie. **Dependencies:** [A](2026-10-08-belgie-a-routing.md) en [B](2026-10-08-belgie-b-desktop.md).

## Global Constraints

- Gebruik dezelfde productcode voor demo en live; alleen scenario-inrichting en simulatie zijn demospecifiek.
- Alle demo-opdrachten, klantnamen, chauffeurs, kentekens en capaciteiten zijn fictief en als voorbeeld herkenbaar.
- Desktopacceptatie op 1366×768 en 1440×900; de demo mag geen telefoon of JSON-bestand vereisen.
- Behoud een echte systeemklok voor authenticatie; demodatums worden expliciet getoond en niet iedere nacht verschoven.
- Publieke demo draait met productiebeveiliging, eigen database en eigen geheimen; simulatie staat standaard uit.
- Geen klantmail versturen, betaald abonnement afsluiten of live-data wijzigen als onderdeel van alleen dit plan.
- Overige projectbrede eisen uit de spec gelden onverkort. Volg de CLI/accountchecks in AGENTS bij externe tools; toon nooit geheimen.

## Review Focus

- Een deploy, nachtelijke datumwisseling of zeven dagen wachten mag het scenario niet wissen/verbergen — C1/C2/C4.
- Reset op een verkeerde database of organisatie moet weigeren vóór de eerste mutatie — C1.
- Dubbel klikken/retry op simulatie mag nooit twee opeenvolgende stops uitvoeren — C2.
- Iemand buiten de demo-organisatie of een live-deployment mag de simulator niet kunnen aanroepen — C2.
- Een dienstherstart of teruggedraaide release mag geen accounts, voorstellen, voortgang of nieuwe gebruikerswijzigingen verliezen — C3/C4.

## Bestandsgrenzen

- `scripts/demo/scenarios/belgie.json`: enige bron voor synthetische organisatie-, fleet-, adres- en orderdata.
- `apps/api/qweon/features/demo/scenario.py`: valideer fixture en bouw gedateerde scenario-invoer.
- `apps/api/qweon/features/demo/seed.py`: gecontroleerde transactionele inrichting/herstart.
- `apps/api/qweon/features/demo/{api,service,schemas,models}.py`: metadata, afgeschermde simulatie en idempotency.
- `apps/web/src/features/demo/`: banner, scenarioselectie, simulatieknoppen en datumcontext.
- `deployment/app/`: publiceerbare nieuwe stack.
- `docs/demo/belgie.md` en `docs/acceptance/belgie-demo.md`: klantklikpad respectievelijk controleerbaar opleverbewijs.

## C1 — Deterministisch scenario en beheerbare herstart

**Files:** Create `scripts/demo/scenarios/belgie.json`, `apps/api/qweon/features/demo/{__init__,scenario,seed,models}.py`, `apps/api/tests/test_demo_seed.py`, `apps/api/migrations/versions/20261008_b742ca3096de_demo_scenarios.py`, `scripts/demo/belgie.mjs`. Modify `apps/api/qweon/cli.py`, `apps/api/qweon/core/settings.py`, `apps/api/qweon/models.py`, `package.json`; reuse `scripts/lib/processes.mjs` and A5's fixture. Use the actual migration head as parent and keep a single chain.

**Interfaces:** `Settings.demo_enabled: bool=False`, `demo_organisation_id: UUID|None`, `demo_database_name: str|None`; prefix validation requires a dedicated `qweon_demo_` database and an exact name match for seed/reset. `DemoScenario` stores org ID, fixture version, anchor date and revision. `build_scenario(fixture: DemoFixture, anchor: date) -> ScenarioInput` returns the four named dates and their data. CLI subcommands `demo-init` and `demo-reset` take `--organisation-id`, `--anchor-date`, and exactly one of `--dry-run`/`--apply`. Anchor defaults only on initial setup to current Brussels calendar date; reset requires an explicit date.

- [ ] Define a schema-validated fixture with six vans/drivers; 60 example and 60 practice orders (36 delivery/24 pickup each); six exact exception cases; no orders on the empty day. Reuse A5 coordinates and attach data-source/verification metadata. Use the spec's 900/10, 1000/11 and 1200/12 capacities twice each. Driver/customer identities and plates are clearly synthetic; do not use the customer's email as a seed-recipient.
- [ ] Add failing tests `test_demo_counts_and_delivery_pickup_mix`, `test_seed_repeat_is_idempotent`, `test_reset_preserves_accounts`, `test_reset_refuses_wrong_database_and_org_before_write`, `test_seed_failure_rolls_back`, `test_anchor_uses_brussels_calendar_across_dst`.

```python
assert len(scenario.practice.orders) == 60
assert len(scenario.example.orders) == 60
assert len(scenario.exceptions.orders) == 6
assert len(scenario.empty.orders) == 0
assert len(scenario.vehicles) == len(scenario.drivers) == 6
assert reset_result.user_ids == before.user_ids
```

- [ ] Run `cd apps/api && QWEON_ENV_FILE=../../data/dev/api.env .venv/bin/python -m pytest -q tests/test_demo_seed.py`; confirm new behavior fails before implementation. Tests use their own guarded test database; fixture setup may explicitly configure a demo database name under test.
- [ ] Implement scenario construction and guarded CLI. Non-reset init is idempotent and refuses incompatible existing business data. Precompute/validate routes before transactionally replacing only this demo organisation's business graph. Seed directly through validated model construction within one transaction; do not chain domain functions that commit halfway through reset. Preserve auth users/memberships/passwords; replace scenario business rows with new IDs. Driver records may be replaced, driver login users retained/relinked if applicable.
- [ ] Seed example-day real proposals/trips/stops with bus 1 completed, buses 2–4 in progress, buses 5–6 released. Practice day starts unplanned. Derive all snapshot/load/progress data from actual planner results and validators; do not manufacture route geometry or bypass capacity validation. Exceptions remain separate from the clean 60-order day.
- [ ] Add `demo:belgie` as a local desktop-only launcher using existing process helpers and separate ports/database. Never start Metro/Android for this entry point. Server startup does not reset; reset is only explicit CLI after pausing demo writes at the proxy. Report counts/scenario version, keep generated passwords in a mode-0600 file outside Git and avoid logging them.
- [ ] Run seed tests and migration check. Run init twice and prove business counts unchanged; dry-run shows the expected scope; apply-reset in the isolated test environment preserves login and restores the scenario. Commit C1.

## C2 — Desktopscenario en afgeschermde simulatie

**Files:** Create `apps/api/qweon/features/demo/{api,service,schemas}.py`, `apps/api/qweon/features/driver/completion.py`, `apps/api/tests/test_demo_api.py`, `apps/api/migrations/versions/20261008_c653db4187ef_demo_actions.py`, `apps/web/src/features/demo/api.ts`, `DemoBanner.tsx`, `DemoControls.tsx`, `context.ts`. Modify `apps/api/qweon/features/demo/models.py`, `apps/api/qweon/main.py`, `apps/api/qweon/features/auth/{schemas,api}.py`, `apps/api/qweon/features/driver/service.py`, `apps/api/access-policy-manifest.json`, `apps/api/qweon/tools/access_manifest.py`; web auth `api.ts`, `app/AppShell.tsx`, `pages/{DagplanningPage,OpdrachtenPage}.tsx`, planning query invalidations. Create `apps/web/src/features/demo/DemoControls.test.tsx`, `apps/web/src/features/demo/context.test.ts`.

**Interfaces:** Files are exactly `api.ts`, `DemoBanner.tsx`, `DemoControls.tsx`, `context.ts`. `MeOut.demo`/web `Me.demo` is null by default, otherwise `{scenarioId,revision,days:{example,practice,exceptions,empty}}`. `POST /api/demo/trips/{trip_id}/advance` accepts `{revision:number,idempotencyKey:UUID}` and returns `{tripId,completedStopId,tripRevision,status}`. Register demo router only when enabled; also require matching server-configured organisation and planner/org_admin role. Browser cannot supply organisation or driver IDs.

The `DemoAction` table has unique `(organisation_id,idempotency_key)` and stores trip ID, input revision, chosen stop and response for replay. Reuse of a key for a different payload is 409. Extract `complete_stop_in_transaction(...) -> Trip` from the existing completion code, with the same parameters and validation but no commit; normal driver `complete_stop` wraps it and commits as before. Simulator writes action and completion in the same transaction under a trip lock.

- [ ] Add failing API tests: enabled own-org succeeds; disabled route 404; other org 404; anonymous 401 when registered; insufficient role denied; completed trip gives `DEMO_TRIP_COMPLETED`; mismatched revision 409. Two concurrent requests with the same key return the same completed stop and increment completion once. Different keys with the same old revision must not advance twice. Reusing one key for another trip fails.
- [ ] Run `cd apps/api && QWEON_ENV_FILE=../../data/dev/api.env .venv/bin/python -m pytest -q tests/test_demo_api.py tests/test_driver_api.py`; verify the new tests fail while baseline driver semantics remain known.
- [ ] Implement transaction-safe simulation. Resolve the trip's driver on the server, use existing organisation scope and completion rules, complete the first still-pending task in route order. Handle unique-key races by replaying the committed matching result. Log the acting user and demo action without credentials or address data. Do not expose driver credentials or an arbitrary 'execute as user' endpoint.
- [ ] Add a persistent 'Demo — fictieve gegevens' banner, links 'Voorbeeld onderweg', 'Zelf plannen', 'Uitzonderingen', 'Lege dag', and a 'Simuleer volgende stop' action. Label that action as simulation; disable while pending; retain its idempotency key across retries. Show a completed-state message when no stops remain. Explain that team emails are captured and demo-password reset goes through the administrator.
- [ ] Share selected `date` through URL query parameters across Orders/Dayplanning. Initial demo landing is the practice date from server metadata; ordinary live defaults stay intact. Never freeze the auth clock or continuously reseed old dates. Invalidate proposal/trips/orders after simulation so B4 status updates appear.
- [ ] Add web tests for pending/retry, state refresh, absent demo controls with `demo=null`, and scenario visibility seven days after seeding. Run focused API/web tests, driver regression, `npm run api:manifest`, access-policy tests and typecheck. Extend manifest validation to check both enabled and disabled router configurations, so conditional demo endpoints cannot escape access-policy coverage. Commit C2.

## C3 — Verpak een publiceerbare demo en bevestig hosting

**Files:** Create `deployment/app/{compose.yaml,Caddyfile,Dockerfile.api,Dockerfile.web,Dockerfile.planner,README.md,env.example}`, `scripts/demo/hosted-smoke.mjs`, `docs/operations/belgie-hosting.md`. Modify `.dockerignore` (create if missing) and `deployment/backup/RUNBOOK.md` to distinguish the new stack and demo state.

**Interfaces:** Compose project `qweon-belgie-demo`; private services `api`, `planner`, `postgres`, `osrm`, `vroom`, `mailcatcher`; only `web`/Caddy binds 80/443. Env example contains names and safe placeholders only: `DEMO_HOST`, `APP_ENV`, `DEMO_ENABLED`, `DEMO_ORGANISATION_ID`, `DEMO_DATABASE_NAME`, database credentials, internal routing URLs and mail settings. Use `APP_ENV=production` with internal SMTP catcher, never development cookies. Static frontend and `/api` share the same origin.

- [ ] Build deploy images for Node 24 and Python 3.12 with locked dependencies, non-root application processes and persistent database/cache/OSRM/Caddy volumes. Keep OSRM preprocessing a separate maintenance job. Do not place `.env`, generated credentials, local data, proposal assets or `.git` in images. Set restart policies, healthchecks and bounded logs.
- [ ] Configure Caddy automatic HTTPS, SPA fallback and API proxying. Block access to SMTP UI, planner, OSRM, VROOM and Postgres from the internet; expose no public optimisation proxy. Add demo maintenance mode for controlled CLI reset. Put authenticated pages behind application login and set demo `noindex` headers.
- [ ] Validate configuration without printing resolved secrets (`docker compose config --quiet` after capability checks). Build and run the same images locally with a test hostname/config; smoke-test login, static deep link, API call and persisted state across restart. Confirm `DEMO_ENABLED=false` removes simulation in these images.
- [ ] Produce the concrete order proposal: available EU x86 machine meeting measured RAM/CPU/storage requirements, IPv4, server backups, external DB backup destination, selected existing DNS domain and total monthly price. Reference the spec's €20/month ex-VAT provisional budget. The CX33 €8.49 reference is not guaranteed availability; do not silently substitute a materially dearer plan. Record who operates updates/backups and which provider account owns resources.
- [ ] Once implementation/build artifacts and the order proposal are reviewable, obtain only still-missing account/DNS information and explicit approval for new recurring spending. Continue local work while that is pending. Never infer domain ownership. No payment or new recurring resource may be created just from this plan.
- [ ] With that authorization, provision the isolated host, restrict access, deploy pinned images, run migrations explicitly and initialize the scenario once. Use existing backup scripts with the actual new-stack service/database names; perform a restore to a separate database and verify it. Update hosting runbook with non-secret values, measured resource use and rollback steps. Rollback restores an earlier image and retains data; schema changes require their documented compatible rollback path.
- [ ] Commit packaging and runbook changes separately from any infrastructure secrets. Record the actual demo URL only after HTTPS and account smoke tests succeed.

## C4 — Acceptatie op de echte URL en overdracht

**Files:** Extend `e2e/tests/belgie-desktop.spec.ts`, `e2e/playwright.config.ts`, `e2e/tests/toegang.spec.ts`; create `docs/demo/belgie.md`, `docs/acceptance/belgie-demo.md`. Update the spec status only with real evidence.

**Interfaces:** Hosted browser tests use `E2E_BASE_URL`/`E2E_API_URL` and a separate disposable demo/test organisation or explicit maintenance reset; they must not overwrite the customer's in-progress session. Do not expose credentials in Playwright reports/traces. `hosted-smoke.mjs` outputs a compact pass/fail report without response bodies or tokens.

- [ ] Run the complete path as the customer: login → practice day → add/edit/correct → calculate 60/6 with volume → reorder/pin/recalculate → assign → release → simulate pickup/delivery → check execution → logout/login. Verify example, exception and empty days; fleet/addressbook/team forms; tenant boundaries; capture of invite emails; inaccessible platform area.
- [ ] Run Chromium at 1366×768 and 1440×900. Add Firefox and WebKit projects for login, map, planning, core form actions and reload. Use fresh isolated fixture data per run and one worker where state is shared. Record actual supported browser results, not just project configuration.
- [ ] On target hosting, repeat A5's five 60/6 calculations and record timings ≤30 s plus memory and dataset version. Restart app services and confirm created order, proposal, progress and login still work. Test database restore separately. Verify cached known addresses remain usable if the geocoder is unavailable; show a recoverable error for a new address.
- [ ] Run relevant final gates once after changes settle: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run typecheck:e2e`, `npm run test:web`, planner tests, `npm run test:api`, migration check, web production build. Include driver tests/typecheck when shared API changes affect it. Run the repository's applicable license/secrets checks.
- [ ] Self-review changes against all spec acceptance items and collect an independent review under the applicable review workflow before merging. Fix findings, then repeat only affected checks. Follow the user's chosen execution method; do not create chats or send messages to other tasks without authorization.
- [ ] Write a short Dutch customer guide: URL, how to obtain credentials safely, the three named scenarios, 8–10 click steps, fictitious-data notice, simulation explanation and limitations (no traffic ETA, no mobile-install requirement, no live CMS sync). Keep internal implementation details out of the customer guide. Put full test evidence, commit, environment, scenario/dataset version and reset/rollback details in the separate acceptance document.
- [ ] Return the tested URL and secure access instructions to the user. Do not email the customer automatically. Mark the demo delivered only after the public URL and customer flow have passed; if hosting/account access remains pending, describe the local ready state accurately and retain the outstanding deployment tasks.
