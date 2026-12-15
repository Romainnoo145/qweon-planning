# Qweon Planning

Routeplanning voor transportbedrijven met een klein wagenpark, zo'n 6 tot 10 bestelbusjes. De planner zet opdrachten klaar (zelf invoeren of als JSON importeren), Qweon controleert de adressen en stelt routes voor, de planner past het voorstel aan en geeft het vrij, en de chauffeur werkt de rit af in de app.

## Wat er in deze repository staat

| Map | Inhoud |
| --- | --- |
| `apps/web` | Plannerwerkplek in de browser: Vite, React 19, TypeScript, Tailwind v4, TanStack Query en MapLibre GL |
| `apps/api` | API op FastAPI, async SQLAlchemy, Postgres en Alembic: organisaties, rollen en accounts, wagenpark, opdrachten met JSON-import, planning, de chauffeurs-API en de demoscenario's |
| `apps/driver` | Chauffeursapp voor Android op Expo, React Native en MapLibre React Native, met een eigen lockfile |
| `services/qweon-planner` | Plandienst op Node 24: routes met VROOM en OSRM en adrescontrole via PDOK (Nederland) en BeST (België). De dienst bewaart alleen een geocodecache; opdrachten en planningen staan in de API. De endpoints staan in [API.md](services/qweon-planner/API.md) |
| `deployment/dev` | Docker Compose voor Postgres, OSRM en VROOM tijdens de ontwikkeling, met testgegevens in `deployment/dev/fixtures` |
| `deployment/app` | Images voor OSRM en VROOM in de gehoste demo op Vercel. De demo zelf staat in `vercel.json`, met `Dockerfile.vercel` voor de plandienst |
| `deployment/backup` | Back-up en hersteloefening, met een [runbook](deployment/backup/RUNBOOK.md) |
| `e2e` | Playwright-tests tegen een echte stack, zie [e2e/README.md](e2e/README.md) |
| `scripts` | Scripts voor ontwikkeling, de demo's en de licentiecontrole |
| `docs` | Koers en regels in [masterprompt.md](docs/masterprompt.md), ontwerpen en plannen, opleverbewijs en hosting van de België-demo, en privacysjablonen |

De vormgeving staat in [DESIGN.md](DESIGN.md), het privacyregister in [COMPLIANCE.md](COMPLIANCE.md).

## Installeren

Nodig: Node 24 met npm 11 (npm 10.9 loopt vast op deze workspace), Python 3.12 (als `python3.12`) en Docker met Compose.

```sh
npm ci                        # web-app en plandienst (npm-workspaces)
npm ci --prefix apps/driver   # chauffeursapp, eigen lockfile
npm run api:setup             # Python-omgeving in apps/api/.venv
```

## Lokaal draaien

```sh
npm run dev:prepare           # lokale instellingen met eigen wachtwoorden in data/dev/ (buiten Git)
npm run dev:db                # Postgres op 127.0.0.1:5436
npm run dev:routing:prepare   # eenmalig: wegennet van de provincie Utrecht (OpenStreetMap, via Geofabrik)
npm run dev:routing           # OSRM op 127.0.0.1:5001 en VROOM op 127.0.0.1:3301
```

Start daarna elk van deze drie in een eigen terminal:

```sh
OSRM_URL=http://127.0.0.1:5001 VROOM_URL=http://127.0.0.1:3301 npm run start --workspace @qweon/planner
npm run dev:api               # API op http://localhost:8100, draait eerst de migraties
npm run dev:web               # werkplek op http://localhost:5180
```

De plandienst luistert op http://127.0.0.1:3100. De eerste platformbeheerder maak je met:

```sh
npm run api:cli -- create-platform-admin --email jij@example.com --name "Je naam"
```

`dev:prepare` zet de mail op loggen, dus de uitnodiging met de link om een wachtwoord te kiezen staat in de uitvoer van dit commando.

`npm run dev:db:stop` stopt Postgres weer. Alles stoppen, ook OSRM en VROOM, doe je met `docker compose -f deployment/dev/compose.yaml --profile routing stop`.

## Controleren

Dezelfde controles draaien in CI (`.github/workflows/ci.yml`):

```sh
npm run license-check && npm run test:license-check
npm run format:check          # npm run format past de opmaak aan
npm run lint
npm run typecheck && npm run typecheck:driver && npm run typecheck:e2e
npm run test:planner
npm run test:web
npm run test:driver
npm run test:api              # na dev:prepare en dev:db
npm run api:migrate && npm run api:check
npm run test:e2e              # na dev:db en dev:routing; eenmalig eerst: npx playwright install chromium
```

`npm test` draait de tests van de plandienst, het licentiebeleid, de web-app, de chauffeursapp en de API achter elkaar. Na een nieuwe of gewijzigde API-route werk je het toegangsmanifest bij met `npm run api:manifest`.

## Demo

De België-demo, met zes busjes en zestig opdrachten, staat in [docs/demo/belgie.md](docs/demo/belgie.md). Inrichting en hosting staan in [docs/operations/belgie-hosting.md](docs/operations/belgie-hosting.md).

## Licentie

Qweon is open source onder de [MIT-licentie](LICENSE). Je mag de code gebruiken, aanpassen, doorverkopen en opnemen in eigen, ook gesloten, producten, zolang de copyrightvermelding en de licentietekst erbij blijven. De software wordt geleverd zoals hij is, zonder garantie.

Code en gegevens van derden staan met hun licentie en bron in [NOTICE](NOTICE); de Apache-2.0-tekst staat in [LICENSES/Apache-2.0.txt](LICENSES/Apache-2.0.txt). `npm run license-check` bewaakt de licenties van alle productieafhankelijkheden; de uitzonderingen staan met reden in `scripts/license-exceptions.json`.
