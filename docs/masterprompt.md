# Masterprompt — Qweon routeplanning

Stand: 24 september 2026. Lees dit vóór elke Qweon-taak. Het gaat voor op oudere documenten: `docs/go-live.md`, `DESIGN.md` en `deployment/fleetbase/*` gaan nog uit van Fleetbase en zijn op die punten verouderd.

## 1. Opdracht

Je bouwt Qweon als eigen routeplanningsproduct, volledig in eigendom en zonder Fleetbase. De klant verkoopt Qweon door aan transportbedrijven met ongeveer 6–10 bestelbusjes. Qweon bestaat uit:

- een **plannerwerkplek** in de browser;
- een **chauffeursapp** (eerst Android);
- een interne **plandienst**.

"Live" betekent: meerdere klantorganisaties op eigen productie-infrastructuur, veilig gescheiden, met back-ups, bewaking en een uitrolbare app.

Het gaat alleen om routeplanning en wat daarbij hoort. Offertes, facturatie, chat, montage, dossiers en inkoop horen er niet bij.

## 2. Waarom deze koers

- Fleetbase, FleetOps en Navigator vallen onder AGPL-3.0. Doorverkopen kan dan alleen met gedeelde broncode of een betaalde licentie. De keuze is gevallen op eigen code.
- `legacy/` was nooit een echte app en wordt niet gebruikt.
- Eerder eigen werk van Klarifai levert patronen voor stack, toegang en tests (§3.2). De **11 corpus-repos** dienen als naslag.
- Qweon zelf levert het productgedrag, de identiteit en de eigen plan- en importlogica.

## 3. Bronnen en rangorde

| #   | Bron                                                                                                | Rol                                                       | Regels                                                                                                                        |
| --- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1   | Dit bestand                                                                                         | Koers en regels                                           | Gaat voor.                                                                                                                    |
| 2   | Qweon: `docs/acceptatie.md` en `DESIGN.md` (secties Kleur, Typografie, Stops en import, Opdrachten) | Gewenst gedrag en identiteit                              | Fleetbase-verwijzingen vervallen.                                                                                             |
| 3   | Eigen Qweon-code (zie §3.1)                                                                         | Plan-, import- en uitvoeringslogica                       | Van ons: porten mag. Neem alleen onze logica over, niet de Fleetbase-modellen die erin worden aangeroepen.                    |
| 4   | Eerder eigen werk van Klarifai (§3.2) | Patronen voor stack, toegang en tests | Alleen patronen, opnieuw geschreven. Geen code, teksten, logo's of klantdata uit andere projecten. |
| 5   | Corpus, `steroids` tag `qweon` (§3.3)                                                               | Naslag voor bewezen oplossingen                           | Licentie per repo volgen.                                                                                                     |
| 6   | `fleetbase/fleetbase`, `nextcloud/maps`, `fleetbase/`, `mobile/navigator-app/` buiten `src/qweon`   | **Alleen inzien**                                         | Nooit code, migraties, templates, vertalingen of teksten overnemen of nauw parafraseren. Een idee noteer je in eigen woorden. |
| 7   | `legacy/`                                                                                           | —                                                         | Niet gebruiken.                                                                                                               |

### 3.1 Eigen Qweon-code (porten)

- `services/qweon-planner/src/*` bevat de VROOM/OSRM-plandienst, geocoding, herordenen en limieten. Deze dienst blijft bestaan, met tests (`npm run test`).
- `fleetbase/packages/qweon-planning/server/src/Import/Validator.php` en `OrderAdapter.php` bevatten het JSON-importcontract: laad-/losadres, gewicht, volume, laadmeters en een extern ID dat uniek is per organisatie.
- `fleetbase/packages/qweon-planning/server/src/Planning/Controller.php` regelt snapshot, fingerprint, voorstel maken, herordenen met revisiecontrole en vrijgeven in een transactie.
- `fleetbase/packages/qweon-planning/server/src/Execution/Controller.php` regelt chauffeurslogin, de rit van vandaag en stop afmelden (idempotent, in volgorde).
- `mobile/navigator-app/src/qweon/*` bevat de chauffeursschermen, de API-client, de sessie en de MapLibre-kaart in een WebView (`map-html.ts`).
- `fleetbase/packages/qweon-planning/addon/components/qweon-workspace.*` en `qweon-map.js` beschrijven het werkplekgedrag. Het is Ember, dus neem alleen het gedrag over, niet de code.

### 3.2 Eerder eigen werk (niet openbaar)

Patronen voor de stack (Vite/React met TanStack Query, FastAPI met async SQLAlchemy en Alembic), toegangsbewaking (access-policy-manifest, architectuurtests, begrensde inlogpogingen) en lijsten (filteren, zoeken, slepen met dnd-kit) komen uit eerder eigen werk van Klarifai. Ze zijn hier opnieuw geschreven; die projecten zelf zijn niet openbaar. Organisatiescheiding zit vanaf de eerste tabel in Qweon (§5).

### 3.3 Corpus (`steroids`)

**Routeplanning** (tag `qweon`):

| Repo                                                  | Licentie          | Gebruik                                                                                                                                                                                                                                   |
| ----------------------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| VROOM-Project/vroom                                   | BSD-2             | Draait als dienst. Naslag voor shipments, capaciteiten, skills, tijdvensters en foutmeldingen.                                                                                                                                            |
| traccar/traccar-web                                   | Apache-2.0        | **Kaart-eerst werkplek.** `src/main/MainPage.jsx` (kaart vult vlak, zwevend paneel), `src/map/*` (camera, markers, lagen, routelijnen), `src/common/components/BottomMenu.jsx` (onderbalk). Overnemen mag met bronvermelding in `NOTICE`. |
| traccar/traccar                                       | Apache-2.0        | Later: live posities en protocollen.                                                                                                                                                                                                      |
| reinterpretcat/vrp, PyVRP/PyVRP, graphhopper/jsprit   | Apache/MIT/Apache | Randgevallen en testscenario's voor pickup-delivery, capaciteit en onhaalbaarheid.                                                                                                                                                        |
| TimefoldAI/timefold-quickstarts                       | Apache-2.0        | Domeinmodel en werkplek van de vehicle-routing-quickstart.                                                                                                                                                                                |
| Project OSRM (via planner)                            | BSD-2             | Eigen routeserver.                                                                                                                                                                                                                        |
| fleetbase/fleetbase, nextcloud/maps                   | AGPL-3.0          | Alleen inzien (§3, regel 7).                                                                                                                                                                                                              |
| Addepar/ember-table, adopted-ember-addons/ember-paper | —                 | Niet relevant, want geen Ember meer.                                                                                                                                                                                                      |

**Design en UI** (verplicht raadplegen vóór je een scherm bouwt; zie §8 Design):

| Repo                                                                                  | Licentie               | Gebruik                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| shadcn-ui/ui                                                                          | MIT                    | **Eerste bron voor schermen en componenten.** Blocks in `apps/v4/registry/new-york-v4/blocks/` (login-0x, sidebar-0x, dashboard-01) en primitieven in `.../ui/`: dialog, sheet, popover, dropdown-menu, command, table, tabs, tooltip, calendar, sonner. Kopiëren en aanpassen mag. |
| TailAdmin/free-nextjs-admin-dashboard                                                 | MIT                    | Menu-item-stijlen en zijbalk (`src/layout/AppSidebar.tsx`, `src/app/globals.css` menu-item-*), tabellen en formulieren. Kopiëren mag.                                                                                                                                               |
| ibelick/motion-primitives                                                             | MIT                    | Subtiele beweging (paneel openen, lijstovergangen). Spaarzaam gebruiken.                                                                                                                                                                                                            |
| radix-ui/colors                                                                       | MIT                    | Naslag voor schalen en contrast bij nieuwe tinten.                                                                                                                                                                                                                                  |
| clauderic/dnd-kit                                                                     | MIT                    | Slepen van stops (muis, touch en toetsenbord).                                                                                                                                                                                                                                      |
| founded-labs/react-native-reusables                                                   | MIT                    | Componenten voor de chauffeursapp (taak 12).                                                                                                                                                                                                                                        |
| makeplane/plane, calcom/cal.diy, documenso/documenso, dubinc/dub, papermark/papermark | AGPL-3.0               | **Alleen inzien** voor patronen; nooit code overnemen.                                                                                                                                                                                                                              |
| twentyhq/twenty                                                                       | AGPL-3.0 + commercieel | **Alleen inzien.**                                                                                                                                                                                                                                                                  |
| DavidHDev/react-bits                                                                  | MIT + Commons Clause   | **Niet gebruiken** (Commons Clause verbiedt verkopen).                                                                                                                                                                                                                              |

Zoek met `steroids search` (per repo of per tag). Een naslag zonder treffer is een lacune in de corpus; stel dan een repo voor.

## 4. Architectuur

```
apps/web        Vite + React 19 + TS + Tailwind v4 + TanStack Query + react-router + zod
apps/api        FastAPI + async SQLAlchemy + Postgres + Alembic, feature folders
apps/driver     Expo SDK 57 + expo-router + expo-secure-store; opbouw obytes-template, HeroUI Native, MapLibre RN (D11)
services/planner  bestaande services/qweon-planner (VROOM + OSRM), alleen intern bereikbaar
infra           Postgres, eigen OSRM (NL + grensregio), VROOM, PDOK Locatieserver + blijvende geocodecache, reverse proxy met TLS
```

- **Kaart:** MapLibre GL met OpenFreeMap Positron en zichtbare bronvermelding. Kaartuitval blokkeert nooit opdrachten of ritbediening.
- **Niet gebruiken:** Mapbox, Google Maps/Routes, andere betaalde kaart-API's, Fleetbase-pakketten, en afhankelijkheden onder AGPL, GPL, SSPL of een onbekende licentie.
- **Opruimen na overstap:** `fleetbase/`, `mobile/navigator-app/`, `legacy/`, `deployment/fleetbase/` en `scripts/fleetbase-*`. Dat gebeurt alleen in een eigen taak en na akkoord. Let op: `legacy/` staat in geen enkele Git-repo en bestaat alleen op deze laptop; archiveer het (na akkoord) vóór verwijderen. De root-`LICENSE.md` (AGPL) wordt vervangen volgens het contract met de klant.

## 5. Organisaties, rollen en toegang

- Een **organisatie** is een klant van de doorverkoper. Iedere bedrijfstabel heeft `organisation_id NOT NULL`. De scheiding gebeurt in één helper op de datalaag; geen enkele query mag zonder. Postgres RLS is een optionele tweede verdedigingslinie.
- **Rollen:**
  - **platformbeheer** (Qweon/doorverkoper): organisaties aanmaken en beheren;
  - **organisatiebeheer**: gebruikers, busjes en instellingen;
  - **planner**: opdrachten, planning en vrijgeven;
  - **chauffeur**: alleen de chauffeurs-API.
- Er is geen open registratie. Platformbeheer nodigt de eerste organisatiebeheerder uit.
- Ieder endpoint met een ID komt in een access-policy-manifest. Er is een test dat organisatie A niets van B kan lezen of wijzigen (404), en een test per rol.
- Chauffeurstokens zijn intrekbaar. "Nieuw wachtwoord" en deactiveren trekken alle sessies in. Login heeft een rate limit.

## 6. Woordenlijst

- **Opdracht:** één transport met een ophaaladres en een afleveradres, verplicht gewicht, optioneel volume en laadmeters, en een extern ID dat uniek is binnen de organisatie.
- **Stop:** het ophalen of afleveren van één opdracht. Ophalen komt altijd vóór afleveren, in hetzelfde busje.
- **Busje:** voertuig met capaciteit (kg, m³, laadmeter) en een vertrekadres.
- **Chauffeur:** gebruiker met app-toegang, per plandag aan een busje gekoppeld.
- **Voorstel:** berekende verdeling voor één plandatum. Het heeft een revisie en is wijzigbaar.
- **Vrijgeven:** een bewuste actie die een voorstel omzet in ritten.
- **Rit:** de vrijgegeven route van één busje en chauffeur op één dag. Een rit is niet meer versleepbaar.
- **Afmelden:** de chauffeur meldt een stop gereed, in volgorde. Dubbel afmelden heeft geen effect.
- **Niet gebruiken:** montage, werkbon, dossier, TRO, vervoerder, inkoop en marge.

## 7. Scope

**Nodig voor live** (gedrag volgens `docs/acceptatie.md`):

1. Inloggen, wachtwoord vergeten, uitnodigen en uitloggen.
2. Beheer van busjes, chauffeurs en vertrekadressen, inclusief nieuw wachtwoord en deactiveren.
3. Opdrachten:
   - JSON-import met voorvertoning;
   - adrescontrole met kandidaten en correctie;
   - handmatig aanmaken en corrigeren;
   - een lijst met statusfilters en aantallen.
4. Dagplanning:
   - plandatum (dd-mm-jjjj, maandag eerst) en busselectie;
   - automatisch voorstel;
   - een kaart met echte weggeometrie;
   - een stoplijst per busje met slepen (muis, touch en toetsenbord). De server controleert paren, capaciteit en revisie; bij een weigering wordt de lijst teruggezet;
   - vrijgeven.
5. Chauffeursapp:
   - de rit van vandaag, met stops in volgorde;
   - navigeren via Google Maps of Waze (externe app);
   - afmelden met herhaalpoging;
   - bij 401 wordt de sessie gewist.
6. De planner ziet de voortgang.
7. Een berekening telt hooguit 40 opdrachten en 10 busjes. Bij overschrijding volgt een duidelijke melding, nooit een fictieve route.

**Later:** tijdvensters, live GPS, corridor-kandidaten, weekbord, pdf-ritbrief, offline afmelden, integratie-API en webhooks, iOS en white-label.

## 8. Harde regels

- **Licenties:** alleen MIT-, BSD-, Apache- en ISC-achtige licenties. Neem je Apache-code over, zet dan een bronvermelding in `NOTICE`. De CI faalt op AGPL, GPL, SSPL en onbekende licenties.
- **Overnemen is niet klakkeloos kopiëren:** alleen routeplanning, zonder namen, teksten, logo's of klantdata uit andere projecten. Nooit `.env`-bestanden, dumps of `data/` uit andere repo's.
- **Beveiliging:**
  - routes zijn standaard dicht;
  - invoer wordt aan de rand gevalideerd (pydantic/zod);
  - alleen HTTPS;
  - geen geheimen in git of logs;
  - naar externe diensten gaan alleen adressen, en alleen voor geocoding.
- **Design:** Qweon-identiteit, Google Maps-achtige app-schil, bewezen patronen uit de corpus:
  - **app-schil:** smalle rail links met icoon plus label (desktop), balk onderin (mobiel); kaartpagina's vullen het vlak met zwevende panelen; accountmenu achter de avatar;
  - **eerst de corpus:** zoek per scherm een voorbeeld in shadcn-ui/ui (blocks) of TailAdmin en bouw daarop voort; noteer de bron in `NOTICE`. Niets zelf verzinnen wat daar al bestaat;
  - **taste-skill** en de "De-slop"-lijst uit het RoboNuggets-designpakket gelden voor ieder scherm;
  - richting **Dienstregeling** (gekozen 24-09-2026): kleuren, typeschaal, vormen en verboden staan in `DESIGN.md` en als tokens in `apps/web/src/styles/index.css`; geen puur wit of zwart, geen losse pixelwaarden;
  - iconen: lucide-react; lettertype Schibsted Grotesk (OFL-1.1);
  - Nederlandse labels;
  - vanaf 320 px geen horizontale scroll;
  - WCAG 2.2 AA: labels, focus, toetsenbordbediening, contrast; axe-scan per scherm op desktop en 320 px.
  - **soepel gevoel** volgens DESIGN.md § Snelheid en gevoel: cache en vooruit laden, optimistisch opslaan, skeletons, kaart blijft staan, slepen op 60 fps, JS-budget. Web blijft een Vite/React-SPA (geen Next.js): alles zit achter een login.
- **Code:**
  - Conventies: feature folders, backendbestanden onder 300 regels, TanStack Query-hooks per feature;
  - deterministisch: ISO-datums in Europe/Amsterdam, gesorteerde uitvoer, een geïnjecteerde klok;
  - gestructureerde logging bij externe grenzen.
- **Tests:** ieder nieuw endpoint krijgt tests voor organisatiescheiding en rollen. De hoofdstroom heeft een Playwright-e2e. Een taak is pas af met groene checks.

## 9. Werkwijze per taak

1. Lees dit bestand en de bronbestanden die de taak noemt.
2. Zoek een bewezen patroon: voor logica eerst eerder eigen werk, dan de corpus; voor schermen eerst de designrepo's in §3.3 (shadcn-ui/ui, TailAdmin), dan traccar-web.
3. Port in kleine stappen, pas aan naar het Qweon-domein en -design, en neem de tests mee.
4. Draai de checks van wat je raakt:
   - web: typecheck, lint en Vitest;
   - API: pytest en `alembic check`;
   - chauffeursapp: typecheck en Jest;
   - plandienst: `npm run test`.
5. Werk `docs/acceptatie.md` en de beslissingen hieronder bij, met echte uitkomsten.
6. Rapporteer wat je van welke bron hebt overgenomen, wat je hebt aangepast en wat je hebt getest. Commit alleen op verzoek.

## 10. Klaar voor live

- Alle stromen uit §7 slagen end-to-end op staging.
- De organisatie- en roltests zijn groen.
- Er draaien een eigen OSRM en PDOK met cache.
- Er is TLS, en de productie-instellingen staan goed.
- Er draaien automatische back-ups, en een hersteltest is geslaagd.
- Bewaking en een runbook zijn aanwezig.
- De broncode staat in een eigen remote met CI, inclusief licentiescan.
- De app staat in de besloten test van Google Play.
- Privacyverklaring, verwerkersovereenkomst en de lijst met subverwerkers zijn ingevuld.
- De toesteltest en de klantacceptatie zijn afgetekend.

## 11. Open beslissingen

Standaard tussen haakjes. Wijk je van de standaard af, vraag het dan eerst.

| ID  | Onderwerp                                               | Stand                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | Hosting                                                 | open (één EU-server met Docker Compose en TLS-proxy; OSRM vraagt een eigen server)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| D2  | Routes en adressen                                      | open (eigen OSRM + PDOK)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| D4  | Code-host                                               | **besloten 15-12-2026: openbaar op GitHub onder de MIT-licentie** (zie `LICENSE`).                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| D5  | App-distributie                                         | open (eerst Android, besloten test in Play)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| D6  | Domein                                                  | open                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| D7  | E-mailverzender                                         | open                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| D8  | Back-uplocatie                                          | open                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| D9  | White-label per organisatie                             | open (nee, Qweon-merk)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| D11 | Chauffeursapp: ontwerp en basis                         | **besloten 24-09-2026:** vormgeving naar **Spoke** (voorheen Circuit; beeldreferentie, geen code): lichte kaart met genummerde stops, blad onderin met stoplijst en tijden, stopdetail als lijst, "Route voltooid"-moment. Basis: **obytes/react-native-template-obytes** (MIT; Expo Router, Uniwind/Tailwind v4, TanStack Query, zod, Jest/Maestro), componenten **heroui-inc/heroui-native** (Apache-2.0; bladen, lijstgroepen, toasts), kaart **maplibre/maplibre-react-native** (MIT) met OpenFreeMap, blad **@gorhom/bottom-sheet** (MIT). Navigeren via Google Maps/Waze; Ferrostar (BSD-3) later. Alles staat in de corpus (tag `qweon`). |
| D12 | Taal van de plandienst                                  | open (Node-dienst houden)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

## 12. Wat vervalt

- De eerdere takenlijst op basis van Fleetbase (13 taken) wordt vervangen.
- `docs/go-live.md`: K2 en K3 (Fleetbase-afscherming) vervallen. K1 en K4–K9 blijven als eis, vertaald naar de nieuwe stack.
- `DESIGN.md`: de Fleetbase- en Ember-verwijzingen worden in een eigen taak herschreven voor de nieuwe stack.
