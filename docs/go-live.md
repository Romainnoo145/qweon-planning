# Qweon — van lokaal naar live

Stand: 24 september 2026. Onderzocht tegen de lokale stack uit `deployment/versions.json` (release `2026-09-21-local`).
Labels: **RUNTIME** = uitgevoerd en resultaat gezien · **CODE** = gelezen in de bron · **DEDUCED** = afgeleid uit afwezigheid of context.
Dit is technisch onderzoek, geen juridisch advies.

## Kort

De planning, import, vrijgave en chauffeursuitvoering werken lokaal en zijn goed getest (48 unit-tests slagen, RUNTIME).
Wat ontbreekt is alles rond **live gaan**: productafscherming lekt, er is geen productieomgeving, geen klant-onboarding, geen back-ups, de app is niet uitrolbaar en de broncode staat alleen op deze laptop.

## Blokkerend voor live

| ID | Bevinding | Bewijs |
|---|---|---|
| K1 | **Opgelost 24-09-2026:** alle vier repo's staan privé op GitHub (zie `deployment/versions.json`). Oorspronkelijk: **Broncode staat alleen lokaal.** Root-repo heeft geen remote. De forks `fleetbase`, `fleetbase/packages/fleetops` en `mobile/navigator-app` hebben alleen de upstream als `origin`; branch `qweon/planning-product` is nergens gepusht. | RUNTIME (`git remote -v`) |
| K2 | **Productafscherming lekt buiten `v1/` en `int/v1/`.** `ServiceProvider.php` koppelt `ProductGuard` alleen aan URI's die met `v1/` of `int/v1/` beginnen. Groepen `storefront/`, `vroom/`, `valhalla/`, `ledger/`, `ai/`, `customer-portal/`, `~registry/`, `webhooks/`, `public/` vallen erbuiten. Een chauffeurstoken én een plannertoken krijgen HTTP 200 op `storefront/int/v1/actions/store-count`, `vroom/int/v1/admin-settings` en `valhalla/int/v1/admin-settings`. Wijzigen (POST) is niet getest. Ook: iedere route met `qweon` ergens in de URI slaat de guard over (`str_contains`). | RUNTIME + CODE |
| K3 | **Iedereen kan een eigen organisatie aanmaken.** `POST int/v1/onboard/create-account` (422 op lege aanvraag) en `POST int/v1/auth/sign-up` (500 op lege aanvraag) zijn bereikbaar zonder login. `~registry/v1/developer-account/register` heeft geen middleware. Echt een account aanmaken is niet geprobeerd. | RUNTIME |
| K4 | **Alles is ingericht voor localhost.** `api.env`: `APP_ENV=local`, `APP_URL=http://localhost:8000`, `SESSION_DOMAIN=localhost`, `MAIL_MAILER=log`, database-gebruiker `root`. Socket-origins alleen localhost, `SOCKETCLUSTER_SECURE=false`, frontendbuild met `API_SECURE=false`. `TrustProxies` heeft geen proxies. Geen reverse proxy of TLS. Qweon-code wordt als bind-mount in upstream-images gehangen; de frontend wordt op de laptop gebouwd. | RUNTIME (namen, geen waarden) + CODE |
| K5 | **Publieke demo-diensten voor routes en adressen.** `services/qweon-planner/src/providers.ts`, `deployment/fleetbase/compose.yaml`, `fleetbase.config.json` en `OSRM_HOST` wijzen naar `router.project-osrm.org` en `nominatim.openstreetmap.org`. De OSRM-demo is bedoeld voor niet-commercieel gebruik, max. 1 verzoek/s, zonder garanties. Nominatim staat max. 1 verzoek/s toe en eist caching. | CODE + beleid (web) |
| K6 | **Geen klant-onboarding.** Organisaties, planners en de rol `qweon` in `qweon_members` ontstaan alleen via testscripts (`server/tests/fixtures.php`, `bootstrap-local.php`). Een chauffeurswachtwoord is één keer zichtbaar; er is geen "nieuw wachtwoord". Wachtwoordherstel per e-mail werkt niet (`MAIL_MAILER=log`). | CODE + RUNTIME |
| K7 | **Geen back-ups of bewaking.** Eén handmatige back-up (`data/fleetbase/backups`, 21 sep). Geen automatische back-up, geen hersteltest, geen uptime- of foutmelding. Qweon-code logt niets (`Log::` komt niet voor). | RUNTIME + CODE |
| K8 | **Chauffeursapp niet uitrolbaar.** Alleen `debug.keystore`, geen release-signing, iOS nooit native gebouwd, fysieke toesteltests uitgesteld. De kaart-WebView (`src/qweon/map-html.ts`) laadt MapLibre van `unpkg.com` zonder integriteitscontrole. | CODE + `versions.json` |
| K9 | **Juridische basis ontbreekt.** Fleetbase, FleetOps en Navigator zijn AGPL-3.0: een aangepaste versie als online dienst aanbieden verplicht tot het aanbieden van de broncode aan gebruikers (of een commerciële licentie). De klant verkoopt Qweon door; de broncode delen past daar niet bij (zie D3). Eigen code die níet aan Fleetbase vastzit: `services/qweon-planner` (geen Fleetbase-imports) en `mobile/navigator-app/src/qweon` (geheel nieuw, alleen standaardbibliotheken; de app-schil is wel Navigator). De root-repo heeft een AGPL-`LICENSE.md` op eigen code; aanpassen zodra D3 vaststaat. De AVG vraagt om een verwerkersovereenkomst, privacyverklaring, lijst subverwerkers, bewaartermijnen en een datalekprocedure (namen, e-mail, telefoon van chauffeurs/planners; afleveradressen). | CODE (LICENSE) + DEDUCED |

## Belangrijk, niet blokkerend

| ID | Bevinding | Bewijs |
|---|---|---|
| B1 | MySQL 8.0 is sinds 30 april 2026 end-of-life; `redis:4-alpine` is zeer oud. | CODE + web |
| B2 | `server/tests` (maakt beheerders en tokens aan) wordt mee in de container gemount. Niet via het web bereikbaar, wel uit een productie-image houden. | CODE |
| B3 | Muis-slepen in het rittenpaneel is na de laatste wijziging niet in de browser bevestigd. | `versions.json`, `docs/acceptatie.md` |
| B4 | De grens van 40 opdrachten / 10 busjes is niet gemeten met een representatieve dag. | plan `docs/superpowers/plans/…` |
| B5 | Geen CI; acceptatiescripts zijn hardcoded op `http://localhost:8000`. | CODE |
| B6 | `POST webhooks/telematics/{id}` geeft anoniem een 500. | RUNTIME |

## Wat al goed is (behouden)

- Qweon-controllers zoeken consequent binnen `company_uuid`; stop-afmelden controleert rit, chauffeur en organisatie (CODE).
- Chauffeurstokens zijn binnen `v1/`/`int/v1/` beperkt tot `v1/qweon/driver/*`; deactiveren werkt per verzoek (RUNTIME: 403 op `int/v1/qweon/workspace`).
- Vrijgeven en afmelden gebeuren in transacties met locks, revisiecontrole en idempotente afmelding (CODE).
- Images zijn op digest vastgezet; Android staat alleen cleartext toe voor localhost; iOS ATS staat aan (CODE).

## Beslissingen

Standaard staat tussen haakjes. Een taak volgt wat hier staat; staat er "open", vraag het dan eerst.

| ID | Onderwerp | Keuze |
|---|---|---|
| D1 | Hosting | open (standaard: één eigen server in de EU met Docker Compose en Caddy voor TLS) |
| D2 | Routes en adressen | open (standaard: eigen OSRM-routeserver voor NL en grensregio + PDOK Locatieserver voor NL-adressen) |
| D3 | Licentie bij doorverkoop | **besloten 24-09-2026: Fleetbase vervangen door eigen code** — zie `docs/masterprompt.md`. (Eerdere standaard: klant vraagt een Fleetbase Commercial License aan die core, FleetOps en Navigator dekt, inclusief doorverkoop/white-label; alternatief: Fleetbase vervangen door eigen code. Broncode delen onder AGPL past niet bij doorverkoop.) |
| D4 | Waar de broncode staat | **besloten 15-12-2026: openbaar op GitHub onder de MIT-licentie** (zie `docs/masterprompt.md`) |
| D5 | Uitrol chauffeursapp | open (standaard: eerst Android via Google Play besloten test; iPhone daarna) |
| D6 | Domeinnaam | open |
| D7 | E-mailverzender (SMTP) | open |
| D8 | Back-uplocatie buiten de server | open |

## Volgorde

1. Broncode veiligstellen (K1)
2. Afscherming en registratie dichtzetten (K2, K3, B6)
3. Klant- en gebruikersbeheer (K6)
4. Eigen route- en adresdiensten (K5)
5. Productie-images en configuratie (K4, B1, B2)
6. Back-ups, bewaking en runbook (K7)
7. Chauffeursapp uitrolbaar (K8)
8. Plannerrestpunten en schaalmeting (B3, B4)
9. Compliance-register en juridische teksten (K9)
10. CI (B5)
11. Staging en end-to-end acceptatie
12. Fysieke toesteltests en klantacceptatie
13. Productie live
