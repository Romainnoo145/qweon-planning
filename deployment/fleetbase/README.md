# Installatie en beheer

De console wordt uit bron gebouwd, inclusief `@qweon/planning`; de officiële console-image levert nginx. Laravel/MySQL is de operationele administratie. De oude React-app en SQLite worden niet gestart.

## Bouwen en starten

Benodigd: Docker Compose, pnpm, Node 22 voor Ember, Node 24 voor de scripts/planner. Broncode en lockfiles staan in de afzonderlijke Git-repositories; zie `../versions.json`.

```sh
pnpm --dir fleetbase/console install --frozen-lockfile
npm run build:ui
npm start
```

`QWEON_EMBER_NODE` kiest het Node22-pad (standaard `/usr/bin/node`). Builds komen onder `data/fleetbase/releases/`; `current` wijst naar de nieuwste geslaagde build. Buildlogs staan in `data/fleetbase/product-frontend-build.log`. `npm run build:activate` bouwt en herstart alleen de console. `fleetbase-prepare.mjs` behoudt bestaande sleutels en weigert een bestaande database met ontbrekende privéconfiguratie.

Console: `http://localhost:5175/planning`. API: `http://localhost:8000`. Socket: localhost38000. Alle hostpoorten zijn alleen lokaal bereikbaar. Planner en VROOM hebben geen hostpoort.

## Database en toegang

Bij een bestaande installatie:

```sh
docker compose -f deployment/fleetbase/compose.yaml exec -T application php artisan migrate --force
docker compose -f deployment/fleetbase/compose.yaml exec -T application php artisan octane:reload
```

Bij een nieuwe database eerst Fleetbase initialiseren (`mysql:createdb`, `migrate --force`, `sandbox:migrate --force`, `fleetbase:seed`, `fleetbase:create-permissions`, `storage:link`), dan `node scripts/fleetbase-onboard.mjs`. Geef de lokale beheerder de eigen Qweon-rol met `php /fleetbase/qweon/tests/bootstrap-local.php` in de applicationcontainer. Dit script is uitsluitend voor deze ontwikkelinstallatie. Klantplanner-, chauffeur- en Qweon-rollen worden serverzijdig gecontroleerd in `qweon_members`; de gewone Fleetbase-rollen blijven daarnaast bestaan.

Chauffeurs worden aangemaakt in Beheer. Het eenmalige wachtwoord verschijnt daar; er wordt geen uitnodigingsmail gestuurd. Hun persoonlijke Navigator-token geeft alleen toegang tot eigen ritten. Developers en gebruikersbeheer zijn Qweon-beheer. Native ritmutaties zijn afgeschermd tegen omzeilen van pickup-, revisie- en capaciteitsregels.

## Gegevens en providers

- JSON-opdracht-ID is uniek binnen het bedrijf. Herhalen maakt geen duplicaat, ook na automatische adresaanvulling. Gewijzigde broninhoud vraagt een expliciete correctie.
- De plandatum filtert zowel Dagplanning als Opdrachten. Geïmporteerde laad-/losadressen worden opgeslagen. Het vertrekadres van ieder busje is een eenmalige keuze in Beheer.
- Een import berekent automatisch een voorstel voor geselecteerde beschikbare busjes. Vrijgeven blijft expliciet. Ontbrekende of ambigue gegevens blijven zichtbaar en bewerkbaar.
- VROOM draait intern. OSRM staat lokaal ingesteld op de publieke referentieserver; voor klantgebruik een eigen/geschikte provider configureren via `OSRM_URL`. Geocodering gebruikt `NOMINATIM_URL` (Nominatim, maximaal één verzoek per seconde en cache); controleer de providerinstellingen in `services/qweon-planner/src/providers.ts`.
- Kaart: MapLibre/OpenFreeMap Positron, bronvermelding zichtbaar. Kaartuitval mag opdrachten en ritbediening niet blokkeren.
- Grens: 40 opdrachten/100 coördinaatpunten per berekening. Een beperking wordt gemeld, niet met een fictieve route vervangen.

## Controle

```sh
npm test
docker compose -f deployment/fleetbase/compose.yaml exec -T application php /fleetbase/qweon/tests/import.php
# Alleen lokale fictieve testorganisaties; tokens uitsluitend privé opslaan:
umask 077
docker compose -f deployment/fleetbase/compose.yaml exec -T application php /fleetbase/qweon/tests/fixtures.php > data/fleetbase/acceptance-accounts.json
npm run test:integration
node scripts/qweon-regressions.mjs
```

Tests bewaren hun fictieve orders in aparte acceptatieorganisaties. Geen klantgegevens verwijderen. De integratiecontrole gebruikt echte VROOM/OSRM, zes geselecteerde busjes, twee chauffeurs en gelijktijdige vrijgave/afmelding.

## Back-up, terugzetten en klantomgeving

Maak voor migraties een MySQL-dump via de bestaande containerconfiguratie en bewaar hem privé, samen met de uploads en `data/fleetbase/*.env`. De bestaande backup vóór deze verbouwing staat onder `data/fleetbase/backups/`. Geef geheimen niet mee als shellargument en publiceer ze niet in logs.

Stoppen (`npm run stop`) behoudt volumes. Gebruik geen `down -v`. Een frontend terugzetten gebeurt door `current` naar een bestaande release te wijzen en de console te recreëren; databasewijzigingen en APIbron moeten daarbij compatibel blijven. Operationele migraties hebben bewust geen destructieve down-methode.

Voor klantgebruik moeten API/console via HTTPS bereikbaar zijn en runtimeconfiguratie, CORS, cookies, mail, back-ups en routingproviders op die omgeving worden ingesteld. De mobiele app bevat geen organisatie-API-sleutel. Zie `../../mobile/navigator-app/QWEON.md` voor de toesteltest en builds. Localhost en de publieke OSRM-testserver zijn geen productieoplevering.
