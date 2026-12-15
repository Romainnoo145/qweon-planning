# Qweon — legacy-eenvoud met Fleetbase Implementation Plan

> **For agentic workers:** Gebruik `superpowers:executing-plans` om dit voorstel na gebruikersreview taak voor taak uit te voeren. Geen implementatie of delegatie starten op basis van alleen het bestaan van dit document. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Een eenvoudige Nederlandse werkplek voor JSON-import, planning van ongeveer zes busjes en het uitvoeren van laad-/losritten.

**Architecture:** Fleetbase/Ember en Laravel/MySQL blijven de hoofdapp en administratie. Een Qweon-extension verzorgt de kleine klantflow en bewaakt import, voorstellen, volledige manifesten en voortgang. De TypeScript-planningskern uit de legacy draait intern als berekeningsservice; Navigator gebruikt dezelfde ritten via beperkte chauffeurstoegang.

**Tech Stack:** bestaande Fleetbase Console 0.7.63, FleetOps 0.6.68, Laravel/MySQL/Redis, TypeScript/Node, VROOM/OSRM, native Fleetbase UI, OpenFreeMap Positron en de officiële Navigator-app als verplichte chauffeursclient.

**Spec:** [Productbasis](../specs/2026-09-21-qweon-productbasis.md).

**Status:** lokale implementatie uitgevoerd na gebruikersgoedkeuring; verificatie en expliciet uitgestelde toesteltests staan in [acceptatie](../../acceptatie.md). De onderstaande werkpakketten bewaren het oorspronkelijke uitvoeringsplan. Latere gebruikerssturing vervangt de dubbele topnavigatie door één balk en een zijmenu; zie DESIGN.md. Het document vervangt de eerdere aanpak waarbij losse menu’s en API-blokkades afzonderlijk werden aangepast.

## Global Constraints

- Eén bedrijf, ongeveer zes busjes; geen volledige logistieke suite als klantinterface.
- Bovenbalk Planning en Developers; dagelijks Dagplanning, Opdrachten, Beheer. Developers alleen voor Qweon.
- Geen zichtbare uitbreidingcatalogus, slotjes, widgetkiezer of vergrendelde foutwidgets.
- De officiële Navigator-app moet aan dezelfde Fleetbase-backend gekoppeld zijn; opdrachtvrijgave en stopafmelding werken in beide richtingen. Zonder bewezen mobiele keten geen productoplevering.
- Coördinaten zijn optioneel bij import; onbekend blijft onbekend. Gewicht is nodig voor capaciteitsplanning; volume en LDM zijn expliciete afzonderlijke dimensies.
- Ophalen vóór afleveren, hetzelfde busje, onafhankelijke controle van belading na iedere stop.
- Fleetbase/MySQL is de enige operationele bron. Legacy SQLite niet gelijktijdig blijven beschrijven.
- Nederlands in de volledige klantflow, tijdzone Europe/Amsterdam, geen horizontale paginascroll vanaf 360 px.
- Echte routegeometrie en rijtijd van de provider; geen demo-fallback of optimale-routeclaim zonder grond.
- Bestaande gegevens en upstreamlicenties behouden. Geen brede wijziging van geïnstalleerde vendorbestanden.
- Actieve ritten en afmeldingen niet overschrijven door import, planning of retries.

## Review Focus

1. Een bestand wordt na een time-out opnieuw geüpload: geen dubbele opdrachten of half aangemaakte adressen.
2. Een adres/hoeveelheid ontbreekt of een ID conflicteert: invoer blijft corrigeerbaar; geen 0,0 of nulgewicht.
3. De solver levert onvolledige of onveilige stops: verwerpen vóór opslag, zonder de vorige planning te verliezen.
4. Twee planners of twee chauffeurverzoeken werken tegelijk: juiste revisie en idempotentie, geen dubbele ladingmutatie.
5. Een klant gebruikt een directe URL/API of een oud deep linkje: geen beheertoegang of omzeiling van de Qweon-stopregels.

---

## Werkpakketten en grenzen

Dit is één productplan met opeenvolgende, apart beoordeelbare opleveringen. Na review krijgt ieder werkpakket zijn gerichte implementatiecommit en testbewijs. Geen urenraming voordat de Navigator-proef en het echte importbestand bekend zijn.

| Volgorde | Oplevering | Gereed als |
| --- | --- | --- |
| 0 | Coherente basis, schermafspraak en Navigator-proef | Referentie, bron/build/deployment en rollen zijn helder; Navigator kan onze backend en eigen chauffeur bereiken |
| 1 | Import naar echte opdrachten | Upload, correctie, herhalen en opslag werken samen |
| 2 | Planvoorstel voor zes busjes | Volledige laad-/losvolgorde en capaciteit zijn onafhankelijk gevalideerd |
| 3 | Bewaarde, vrijgegeven rit | Manifest-readback is identiek en gelijktijdige wijzigingen zijn veilig |
| 4 | Kleine Nederlandse plannerwerkplek | Hele dagelijkse route werkt zonder overbodige suiteonderdelen |
| 5 | Chauffeur op dezelfde rit | Echte telefoon en planner tonen dezelfde geautoriseerde voortgang |
| 6 | Integrale acceptatie en overdracht | Eén klantflow voldoet aan alle productcriteria |

De schermopzet uit werkpakket 0 wordt eerst beoordeeld. We zetten pas een nieuwe standaard op localhost:5175 wanneer een samenhangende keten is gecontroleerd; geen backendblokkades los van de bijbehorende frontend.

## Bestandsgrenzen

Bestaande bronnen blijven referentie. Nieuwe productcode wordt afgebakend als eigen extension en service:

```text
fleetbase/packages/qweon-planning/
  addon/{routes,controllers,components,services,templates}/
  translations/nl-nl.yaml
  server/src/{Http,Import,Planning,Execution,Support}/
  server/migrations/
  server/tests/{Feature,Unit}/
services/qweon-planner/
  src/{types,optimizer,providers,server}.ts
  tests/
deployment/fleetbase/
  compose.yaml
  qweon-features.json
scripts/
  fleetbase-build.mjs
  qweon-acceptance.mjs
mobile/navigator-app/       # gepinde officiële bron na de mobiele proef
```

De rootmap is momenteel geen Git-repository; `fleetbase/` en FleetOps zijn dat wel. Werkpakket 0 legt één duidelijke versieerstrategie vast voor eigen extension, service en deployment. Geen losse patches in node_modules als structurele oplossing.

## Werkpakket 0 — basis, productgrenzen en schermen

**Bestaand:** `deployment/fleetbase/compose.yaml`, `scripts/fleetbase-prepare.mjs`, `fleetbase/console/app/templates/console.hbs`, `fleetbase/console/app/instance-initializers/setup-extensions.js`, `fleetbase/console/router.map.js`, de actuele WIP onder `api/app/Qweon`.

**Resultaat:** reproduceerbare lokale build plus een beoordeelde wireflow voor Dagplanning, Opdrachten, Beheer en Chauffeur.

- [ ] Leg bestaande bronwijzigingen en deploymentversies vast vóór herstructurering; maak een databaseback-up zonder test- of klantgegevens te verwijderen.
- [ ] Classificeer WIP: importprototype hergebruiken na contractcorrectie; Nederlandse teksten controleren; kaartbrug visueel testen; ad-hoc moduleblokkades en losse menu-aanpassingen vervangen door één productconfiguratie.
- [ ] Leg het gebruikersmodel vast: klantplanner, chauffeur, Qweon-beheerder; bepaal route- en API-toegang aan de hand van dezelfde bevoegdheden.
- [ ] Voer de Navigator-aansluitproef uit: gepinde officiële bron, verbinding met onze backend, chauffeuridentiteit en een toegewezen testrit. Leg de benodigde aanpassing voor pickup-/delivery-manifesten vast vóór het definitieve mobiele API-contract.
- [ ] Maak één overzichtelijke schermopzet met de in de spec vastgelegde flow en velden, met Fleetbase-componenten als referentie. Geen interactieve productwijziging voordat deze opzet is beoordeeld.
- [ ] Leg de build vast met een passende Node-versie: de huidige oude CSS-minifier faalde op Node 24; Node 22 bouwde de bron wel. Houd dit gescheiden van de Node 24-planningsservice.
- [ ] Gebruik de echte navigatie-extensiepunten: `Layout::Header::SmartNavMenu` leest zijn eigen registry; alleen `@menuItems` op Header filteren beperkt de navigatie niet. MobileNavbar voegt registry-items samen. Test beide.
- [ ] Verwijder het standaard widgetdashboard als ingang. Features worden niet meer geregistreerd voor deze klant wanneer hun widgets/routes niet bij het product horen.

**Controle:** gebruiker ziet op desktop en mobiel dezelfde beperkte navigatie; standaarddashboard, widgetkiezer en modulecustomisatie ontbreken. Server- en frontendconfiguratie worden als één release getest. Behoud de bestaande local data en Developers.

## Werkpakket 1 — JSON-import en correctie

**Hergebruik:** `legacy/src/domain/import.ts` en zijn 32 tests. Het WIP `fleetbase/api/app/Qweon/ImportController.php` is geen eindcontract: het vereist nu coördinaten/gewicht en mist de conceptfase uit de spec.

**Eigen code:** `qweon-planning/server/src/Import/{ImportValidator,ImportService,OrderAdapter}.php`, importcontroller, concept-/importtabellen en de importcomponenten in de extension.

**Interfaces:**

```ts
type SourceOrder = {
  id: string; reference?: string;
  pickup: { name?: string; address: string; coordinates?: {lat:number; lng:number} };
  delivery: { name?: string; address: string; coordinates?: {lat:number; lng:number} };
  weightKg?: number | null; volumeM3?: number | null; loadMeters?: number | null;
};
type ImportIssue = { sourceId?: string; path: string; message: string; blocking: boolean };
type ImportPreview = { batchId: string; revision: number; orders: SourceOrder[]; issues: ImportIssue[] };
```

Voorgestelde interne API: `POST /int/v1/qweon/imports/preview`, `POST /int/v1/qweon/imports/:id/commit`, `PATCH /int/v1/qweon/drafts/:id`. Iedere mutatie controleert organisatie, rol, revisie en invoer.

- [ ] Leg eerst de invoergevallen vast: BOM, foutieve JSON, dubbele IDs, spaties, lege adressen, ontbrekende kg/locatie, volume en LDM apart, numerieke strings geweigerd en ongeldige coördinaten.
- [ ] Bewaar concepten en concrete fouten; schrijf geen onbekende locatie als native `Place(0,0)` weg.
- [ ] Voeg een database-unieke importidentiteit toe op organisatie + bron + bron-ID; cachelocking alleen is onvoldoende als blijvende uniciteitsgarantie.
- [ ] Resolveer/laat bevestigen wat ontbreekt; materialiseer geldige concepten via de native Fleetbase-order-/plaatslogica. Behoud alle bronreferenties.
- [ ] Voer een batchtransaction en expliciete retrystrategie in. Dezelfde inhoud retourneert dezelfde order-IDs. Gewijzigde inhoud vraagt een expliciete update en respecteert ritstatus.
- [ ] Bouw upload/plakken/slepen, controlelijst en correctie in dezelfde korte flow. Geen uitgebreid native orderformulier na een geldige import.

**Testscenario:** importeer A/B, lees orders en lading terug, herhaal dezelfde commit en controleer onveranderde aantallen. Maak B ongeldig en bewijs dat A niet half is doorgeschreven. Een ontbrekende locatie blijft als zichtbaar concept bestaan. Herhaal dit met een tweede organisatie.

## Werkpakket 2 — geverifieerd planvoorstel

**Hergebruik:** `legacy/server/{optimizer,providers}.ts` en de 39 optimizergrens-tests. Neem de demo-planner niet mee naar productie.

**Eigen code:** `services/qweon-planner/src`, Laravel `PlanningInputAdapter`, `ProposalService`, eigen voorstelopslag.

**Interfaces:**

```ts
type Demand = { weightKg: number; volumeLiters?: number; loadMeterHundredths?: number };
type PlanInput = {
  revision: string; date: string; dimensions: ('weightKg'|'volumeLiters'|'loadMeterHundredths')[];
  orders: { id: string; pickup: [number,number]; delivery: [number,number]; demand: Demand }[];
  vehicles: { id: string; driverId?: string; capacity: Demand; start: [number,number]; end?: [number,number] }[];
};
type Stop = { id: string; orderId: string; kind: 'pickup'|'delivery'; coordinates: [number,number]; load: Demand; remaining: Demand };
type PlanProposal = {
  id: string; revision: string;
  routes: { vehicleId: string; driverId?: string; stops: Stop[]; distanceMeters: number; durationSeconds: number; geometry: [number,number][] }[];
  unassigned: { orderId: string; reason: string }[];
};
```

Alle coördinaattuples gebruiken `[lng, lat]`. De adapter converteert expliciet vanuit de JSON-objecten. `planRoutes(input: PlanInput): Promise<PlanProposal>` blijft een vervangbare berekeningsgrens.

- [ ] Voeg tests voor volume-in-liters toe zonder bestaande LDM-tests te hernoemen. Behoud de onafhankelijke controle van alle solverstappen.
- [ ] Vertaal alleen complete, geselecteerde orders en beschikbare busjes. Publiceer toegepaste capaciteitsdimensies bij het voorstel.
- [ ] Hergebruik matrixberekening, shipments en weggeometrie. Onbereikbare of ambigue adressen krijgen een reden; providerstoring overschrijft geen bestaande rit.
- [ ] Test zes busjes, hergebruik van capaciteit na lossen, pickup/delivery in verschillende busjes, ontbrekende stappen, overbelading en een te grote opdracht.
- [ ] Sla het voorstel op met invoerrevisie/fingerprint; nog geen dispatch of wijziging van chauffeursritten.
- [ ] Meet de bestaande grens van 40 opdrachten/100 punten met een representatieve set vóór uitbreiding; toon een concrete grensmelding bij overschrijding.

**Controle:** de geldige VROOM-uitvoer `laden A → laden B → lossen A → lossen B` blijft volledig behouden. Een solverantwoord zonder een pickup wordt geweigerd. Eigen entity-metagegevens voor volume worden expliciet gelezen, zodat native dimensiefallbacks geen nulvolume introduceren.

## Werkpakket 3 — ritopslag en vrijgave

**Bestaande modellen:** FleetOps `Order`, `Manifest`, `ManifestStop`; native ritreadback en QR/tracking. De standaard OrchestrationController-commit slaat slechts één dropoffstop per assignment op en wordt voor deze Qweon-flow niet gebruikt.

**Eigen code:** `Planning/{ManifestWriter,ProposalCommitter}.php`, `Execution/{StopCompletionService,ManifestGuard}.php`, controllers en revisiemigraties.

**Interface:** `POST /int/v1/qweon/proposals/:id/commit` ontvangt alleen voorstel-ID, verwachte revisie en een idempotentiesleutel. De server herleest het eigen voorstel; de browser levert geen te vertrouwen stopvolgorde of belading aan.

- [ ] Test commit van twee opdrachten naar vier manifeststops, met plaats, soort handeling en volgnummer.
- [ ] Leg order-, voertuig- en chauffeurkoppelingen transactioneel vast. Een voorstel zonder chauffeur kan concept blijven, maar niet als uitvoerbare chauffeursrit worden vrijgegeven.
- [ ] Bewaar lading na stop, vrije capaciteit en gebruikte dimensies in expliciete manifest-/stopmetadata.
- [ ] Voorkom dubbele commits en dubbele toewijzing van dezelfde opdracht; verwerp een gewijzigde invoerrevisie.
- [ ] Lees de opgeslagen rit terug en vergelijk de volledige volgorde en totalen met het voorstel.
- [ ] Bescherm Qweon-manifesten ook tegen de oorspronkelijke stop-update/optimize-endpoints. Alleen een knop verbergen verhindert omzeilen niet.

**Controle:** twee gelijktijdige commits leveren precies één vrijgegeven rit op. Een gewijzigde opdracht maakt het oudere voorstel ongeldig. Een begonnen rit blijft behouden wanneer nieuwe opdrachten worden geïmporteerd.

## Werkpakket 4 — beperkte Nederlandse werkplek

**Eigen code:** extensionroutes `day`, `orders`, `management`; componenten `import-dialog`, `route-list`, `stop-inspector`, `vehicle-picker`, `basic-resource-form`; `translations/nl-nl.yaml` en eigen minimale stijlen.

**Native hergebruik:** Header, Sidebar, Button, Modal, tabel, resourceformulierelementen, kaartlagen en relevante order-/plaatsservices. Geen volledige kopie van de suiteformulieren onder een andere titel.

- [ ] Maak Dagplanning de default en verwijder widgetdashboard, board/raster/layoutkeuzes en extensiecustomisatie uit de klantflow.
- [ ] Bouw één dag-/busselectie en de acties importeren, berekenen, controleren en vrijgeven tegen werkpakket 1–3.
- [ ] Beperk Opdrachten tot de afgesproken kolommen en filters. Toon niet-geplande opdrachten inclusief reden en correctieactie.
- [ ] Bouw Beheer met chauffeurs, busjes, vervoerders en adressen. Bestaande recordmodels blijven gebruikt; alleen dagelijkse velden verschijnen standaard.
- [ ] Verwijder onderhoud-, device-, trailer-, factuur- en rapportagetabs en acties ook uit recorddetails en contextmenu’s. Een beperkte hoofdnavigatie is niet voldoende.
- [ ] Behoud Developers voor Qweon met serverrechten. Controleer directe URLs/API-aanroepen met een echte planner- en chauffeurrol.
- [ ] Breng de kaart naar Positron/Nederlands werkgebied en test route-/stopselectie, zoom, attributie en fallback bij kaartstoring.
- [ ] Controleer de complete flow op hardcoded Engels; de huidige gedeeltelijke NL-bestanden zijn een start, geen bewijs van volledige lokalisatie.

**Controle:** voer dezelfde import-/planflow uit op desktop en 360 px. Geen onverwachte moduleknoppen, horizontale paginascroll, lege analyticskaarten of fouttoasts. Een kaartstoring laat de lijst en ritacties bruikbaar.

## Werkpakket 5 — Navigator en veilige stopafhandeling

**Bron:** officiële `fleetbase/navigator-app`, gecontroleerde en gepinde revisie onder `mobile/navigator-app`. Gedragsreferentie: `legacy/src/components/DriverRoute.tsx` en `legacy/server/store.ts`; webcomponenten zijn niet rechtstreeks React Native-componenten.

**API:** `GET /v1/qweon/driver/manifests`, `GET /v1/qweon/driver/manifests/:id`, `POST /v1/qweon/driver/stops/:id/complete` met chauffeuridentiteit, manifestrevisie en idempotentiesleutel.

- [ ] Gebruik de aansluitproef uit werkpakket 0 en koppel het volledige, in werkpakket 3 opgeslagen manifest aan Navigator: juiste chauffeur, busje, volgorde en beide stoptypen. Lees terug uit dezelfde backend; geen duplicaatadministratie.
- [ ] Hergebruik Navigator-login, rit-/orderpresentatie en navigatie waar het contract past. Pas de bestaande schermen gericht aan voor de volledige Qweon-manifeststops. Een ontbrekende upstreamfunctie wordt binnen Navigator opgelost, niet door de chauffeurskoppeling buiten scope te plaatsen.
- [ ] Bewaak chauffeur- en organisatiescope serverzijdig. Gebruik geen brede organisatie-API-secret als toegangsbewijs in de app.
- [ ] Implementatie stopafmelding: reeds voltooid → bestaande uitkomst; verkeerde chauffeur → 403/404; niet-volgende stop of conflicterende revisie → 409; geldig → één transactionele status- en beladingmutatie.
- [ ] Laat pickup nooit de hele opdracht als afgeleverd markeren. Houd geplande en feitelijke belading apart.
- [ ] Gebruik Nederlandse Route/Kaart-weergave, grote navigatie- en afmeldknoppen. Optioneel bewijs blijft afhankelijk van de opdrachtinstelling.
- [ ] Test herhalen na time-out en offline: toon nog niet gesynchroniseerd in plaats van onterecht afgerond. Automatische offline wachtrij pas toevoegen als herhaalgedrag end-to-end bewezen is.

**Controle:** op een echte doeltelefoon een volledige rit uitvoeren terwijl de planner openstaat; verversen, netwerkonderbreking, dubbele klik en een poging om een andere chauffeur zijn rit te openen meenemen. Een webbuild is alleen een aanvullende controle. Test de echte Navigator-installatie op de Android-/iOS-toestellen die de chauffeurs gebruiken; zonder deze controle is de mobiele oplevering niet afgerond.

## Werkpakket 6 — integrale acceptatie, geen losse successen

**Eigen controle:** `scripts/qweon-acceptance.mjs`, API-tests van de extension, bestaande/hergebruikte solvertests en een browser-/telefoonchecklist bij de release.

- [ ] Start met een schone testorganisatie en zes fictieve busjes, normale plannerrol en twee chauffeuraccounts.
- [ ] Importeer een bestand met volledige opdrachten, één onvolledige opdracht en één te grote opdracht. Vul het onvolledige item aan en controleer dat niets verdubbelt.
- [ ] Bereken met de echte lokale solver/router, controleer volledige stops, vrijgave en herladen.
- [ ] Voer de rit uit op de chauffeurclient; vergelijk feitelijke lading en statussen met de planner.
- [ ] Test direct URL/API-gebruik, stale voorstellen en gelijktijdige afmeldingen.
- [ ] Beoordeel de drie desktoponderdelen en mobiele flow samen tegen de referentie. Geen extra dashboardkeuzes of modules terugbrengen tijdens technische integratie.
- [ ] Documenteer herhaalbare build/deployment, providerconfiguratie, back-up/herstel, versies en resterende beperkingen. Voor een klantoplevering hoort hier een bereikbaar HTTPS-adres bij; localhost is alleen ontwikkeling.
- [ ] Presenteer één samenhangend resultaat ter acceptatie. Pas daarna is de oude tussenstand vervangen.

## Historie — toestand tijdens de planronde

Er is brononderzoek gedaan en de bestaande legacy-testbasis opnieuw uitgevoerd: **101 geslaagd**. Dit document en de productspecificatie zijn toegevoegd. Na het verzoek om eerst te plannen wordt de app niet verder aangepast of een nieuwe frontend uitgerold.

De eerder gemaakte WIP blijft herkenbaar aanwezig en wordt niet stilzwijgend verwijderd. De volgende implementatie begint met werkpakket 0 en neemt alleen de onderdelen mee die dit productplan ondersteunen. Er is nog geen nieuwe, complete klantversie opgeleverd.
