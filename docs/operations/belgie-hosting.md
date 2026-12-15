# België-demo — beheer en hosting

## Inrichting

Gebruikerskeuze 8 oktober 2026: Vercel, voorlopig een vercel.app-adres, geen Railway. Het eerdere Compose/Caddy/Hetzner-voorstel is hiermee vervangen. Dezelfde React/FastAPI/Node-productcode wordt gebruikt voor live en demo; alleen DEMO_ENABLED activeert scenario-informatie en simulatie.

- Eén Vercel-project in regio fra1.
- React/Vite statisch en FastAPI achter dezelfde origin. Alleen /api en /health verwijzen publiek naar de API.
- Node-planner, OSRM en VROOM zijn private Vercel container services, gekoppeld via service bindings. Deze Vercel-functionaliteit is beta.
- Neon free_v3 in fra1; aparte database qweon_demo_belgie. QWEON_DATABASE_URL overschrijft de integratievariabele zonder die te wijzigen. TLS wordt geverifieerd. Geen betaalde nieuwe database of VM aangemaakt.
- Geen migrations, seed of reset tijdens boot/build. Deze beheeracties gebeuren expliciet vanuit de gecontroleerde broncode.
- Authenticatie gebruikt echte tijd, Secure/HttpOnly-cookie in productie, HTTPS en bcrypt 12. Demo-simulatie vereist de ingestelde organisatie plus planner/org_admin.
- MAIL_MODE=capture bewaart alleen ontvanger, onderwerp en tijdstip; nooit authenticatielinks of mailinhoud. Bij een nieuwe ontvangst worden receipts ouder dan 30 dagen opgeruimd.

Vereiste variabelen: APP_ENV=production, QWEON_DATABASE_URL, WEB_BASE_URL, DEMO_ENABLED=true, DEMO_ORGANISATION_ID, DEMO_DATABASE_NAME=qweon_demo_belgie, MAIL_MODE=capture, BCRYPT_ROUNDS=12. PLANNER_URL/OSRM_URL/VROOM_URL komen van private service bindings. Geen waarden, wachtwoorden of tokens opnemen in Git of logs.

## Wegendata en kosten

Belgium extract 2026-12-07: https://download.geofabrik.de/europe/belgium-261207.osm.pbf, SHA256 0b1a15a5caea8dfb62bf911c4781ba4ca47f179f082b54e2fcdf967f8613127f (MD5 gelijk aan Geofabrik). Het eerdere extract van 2026-10-06 is bij Geofabrik niet meer beschikbaar (404 op 8 december 2026). OSRM en VROOM zijn op image digest vastgezet in deployment/app. De cloudbuild verwerkt het vaste extract; preprocessing is geen onderdeel van een planningsaanvraag. Lokale data 868 MiB, OSRM tijdens routeberekening circa 610 MiB. Publieke OSM-attributie blijft zichtbaar.

Vercel kan verbruikskosten rekenen; dit is geen gratis onbeperkte hosting. Controleer verbruik en de huidige beta-prijzen bij Vercel voor langdurig gebruik. Houd Duitsland buiten scope op expliciet verzoek van de gebruiker. Benelux blijft de gewenste uitbreiding: de huidige demo is nog niet als volledige Benelux-dekking geaccepteerd. NL/BE-adrescontrole werkt; Luxemburg heeft nog een adapter en een grensoverschrijdende routingdataset nodig. Kaartweergave alleen bewijst geen routebereik.

## Seed en reset

Bewaar een productie-envbestand buiten Git met rechten 0600. Gebruik een afzonderlijk, mode-0600 wachtwoordbestand bij de eerste inrichting. De CLI controleert demo-organisatie, ingestelde databasenaam, URL én SELECT current_database() vóór mutaties. Init is idempotent voor dezelfde datum/versie. Vier demodagen blijven aan hun vastgelegde datum gekoppeld.

Vanuit apps/api, met QWEON_ENV_FILE naar het privébestand:

```sh
python -m alembic upgrade head
python -m qweon.cli demo-init --organisation-id "$DEMO_ORG" --anchor-date 2026-10-08 --dry-run
python -m qweon.cli demo-init --organisation-id "$DEMO_ORG" --anchor-date 2026-10-08 --apply --password-file /private/demo-password.txt
```

Deze demo bevat uitsluitend fictieve scenario’s. Reset alleen op een afgesproken moment buiten een klanttest, met dezelfde expliciete organisatie en datum. Accounts, wachtwoorden en lidmaatschappen blijven behouden; scenario-opdrachten, routes en voortgang worden vervangen. Geen automatische resets en geen extra backup- of hersteltraject voor deze wegwerpdemodata.

Neon bewaart accounts, opdrachten en voortgang over deployments heen. OSRM-data wordt opnieuw uit het vaste extract gebouwd. Reeds gekozen adresboeklocaties en ordercoördinaten blijven opgeslagen. Bij een applicatiefout kan het demo-alias terug naar een eerder geverifieerde deployment, met behoud van de additieve databasekolommen.

## Lokaal desktop starten

`QWEON_DEMO_ENV_FILE=/private/local-demo.env npm run demo:belgie` start alleen planner (3102), API (8382) en web (5382). Vereist bestaande lokale demo-Postgres, eigen België-OSRM op 5002 en VROOM op 3302. Geen automatische seed, reset, migratie of mobiel. De launcher weigert een remote/live-database. QWEON_PYTHON kan een bestaande Python 3.12-venv aanwijzen. Gebruik de oude npm run demo niet voor de België-demo: die hoort bij de eerdere mobiele ontwikkelstack.
