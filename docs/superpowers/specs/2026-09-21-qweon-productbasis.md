# Qweon: eenvoudige busjesplanning op Fleetbase

**Status:** voorstel ter review; geen toestemming om dit plan al uit te voeren. Dit document volgt de laatste wens van de gebruiker: eerst een samenhangend plan, met de eenvoud van de legacy en gericht hergebruik van Fleetbase.

## 1. Wat we voor deze klant bouwen

Een Nederlandse werkplek voor een transportbedrijf met ongeveer zes bestelbusjes. De planner ontvangt opdrachten als JSON, controleert uitzonderingen, kiest beschikbare busjes en laat routes berekenen. Chauffeurs krijgen uitsluitend hun eigen rit, zien de volgende laad- of loshandeling en melden die af.

De klant hoeft geen logistiek platform in te richten. Qweon beheert de integraties en technische instellingen. Het product is geen demo: opslag, routeberekening, toewijzing en afmeldingen moeten werkelijk werken en dezelfde gegevens gebruiken.

**Kernflow:** JSON importeren → uitzonderingen aanvullen → busjes kiezen → routes berekenen → voorstel controleren → rit vrijgeven → chauffeur voert stops uit.

Een geldige JSON maakt de opdrachten aan zonder het uitgebreide Fleetbase-orderformulier. Het importeren verstuurt nog geen opdracht naar een chauffeur. Dat gebeurt bij het vrijgeven van de gecontroleerde planning.

## 2. Wat er daadwerkelijk staat

Onderzocht op 21 september 2026, tegen de lokale broncode en de bestaande tests.

| Onderdeel | Aanwezig | Praktische betekenis |
| --- | --- | --- |
| Legacy import | JSON-adapter, concrete veldfouten, ontbrekende gegevens als onbekend | Hergebruiken als contract en testbasis. Coördinaten waren optioneel. |
| Legacy optimizer | VROOM-shipments, OSRM-matrix en wegroute, controle van pickup/delivery, kg en LDM | Hergebruiken; volume en dagplanning zijn uitbreidingen. |
| Legacy voortgang | Serveropslag, revisiecontrole, volgorde, herhaalde afmelding zonder extra effect, ritgebonden toegang | Gedragsregels overnemen in Fleetbase-opslag. De SQLite-administratie wordt geen tweede waarheid. |
| Legacy UI | Kleine plannerflow en gericht chauffeurscherm | Flow en informatiehiërarchie gebruiken; geen terugkeer naar de afgewezen vormgeving. |
| Fleetbase | Werkende lokale Console/API, native orders, plaatsen, busjes, chauffeurs, labels, Developers | Basis voor opslag, beheer en bestaande UI-componenten. |
| Fleetbase Orchestrator | Kan VROOM aanroepen; resultaatmapping houdt job/delivery over en slaat pickup over | Standaard uitvoer/commit is onvoldoende voor onze volledige laad-/losrit. |
| Fleetbase volume | Native voertuigcapaciteit in m³; vraag wordt uit entity-afmetingen opgebouwd | Alleen `meta.volume_m3` invullen is onvoldoende wanneer entities zonder afmetingen aanwezig zijn. Eigen expliciete adapter vereist. |
| Huidige WIP | Nieuwe importcontroller, menuaanpassingen, lichte kaart en gedeeltelijke Nederlandse vertalingen | Nog geen coherent opgeleverd product. Niet als afgeronde integratie behandelen. |
| Navigator | Officiële chauffeursapp met native en web-target in de repository | Door de gebruiker verplichte chauffeursclient; onze manifesten en stopregels zijn nog niet end-to-end getest. |

**Uitgevoerde controle:** 101 tests geslaagd in `legacy/src/domain/import.test.ts`, `legacy/src/domain/planner.test.ts`, `legacy/server/optimizer.test.ts` en `legacy/server/api.test.ts`. De provider- en API-tests gebruiken gecontroleerde doubles; dit bewijst geen actuele beschikbaarheid van externe kaart- of routeproviders en geen werkende Fleetbase-integratie.

De huidige tussenstand heeft al serverblokkades terwijl de geserveerde frontend nog oude onderdelen toont. Dat verklaart de foutkaarten in de screenshot. Deze halve overgang is niet de nieuwe productarchitectuur.

## 3. De combinatie: verantwoordelijkheden duidelijk verdelen

**Aanbevolen:** een beperkte Qweon-werkplek binnen de echte Fleetbase-console, met een eigen extension en de hergebruikte legacy-planningskern als interne berekeningsservice.

- **Fleetbase:** accounts, rollen, chauffeurs, busjes, vervoerders, plaatsen, opdrachten, manifesten, bestanden en Developers.
- **Legacy:** invoerregels, optimizercontract, onafhankelijke capaciteitscontrole, veilige volgorde en herhaalde stopafhandeling; code waar mogelijk hergebruiken, gedrag waar frameworks verschillen.
- **Qweon-extension:** de korte gebruikersflow, JSON-koppeling, planningvoorstellen, volledige ritopslag en bevoegdheden per doelgroep.
- **Navigator:** de verplichte chauffeursclient op dezelfde ritgegevens. Aansluiten, gericht vereenvoudigen en samen met de planner testen behoort tot deze oplevering.

We houden geen twee databases met dezelfde operationele planning bij. De Node-service berekent; Fleetbase/MySQL bewaart. Bestaande legacy-gegevens blijven als referentie en worden alleen via een gecontroleerde migratie overgenomen.

Waarom deze keuze: alleen menu’s verbergen in de hele suite laat geavanceerde formulieren, dashboards en acties bestaan. Alles opnieuw in React bouwen zou juist de gewenste native Fleetbase-componenten en Developers opnieuw laten namaken. Een gerichte werkplek combineert het bruikbare van beide.

## 4. Navigatie en schermen

De bovenbalk bevat **Planning** en **Developers**. Developers is uitsluitend beschikbaar voor de Qweon-beheerrol. De klant heeft binnen Planning drie ingangen: **Dagplanning, Opdrachten, Beheer**. Geen modulewinkel, dashboardkiezer, widgetsamensteller of zichtbare vergrendelde uitbreidingen. De laatste wens om dit weg te halen vervangt het eerdere idee met slotjes.

### Dagplanning: het startscherm

- Datum, `JSON importeren` en `Routes berekenen` bovenaan.
- Links de ritten van de gekozen busjes, met chauffeur en voortgang. Voor het plannen staan daar de te plannen opdrachten en uitzonderingen.
- Een grote, lichte routekaart centraal.
- Alleen bij selectie een compact detailpaneel: stopvolgorde, adres, laden/lossen, lading, beschikbare capaciteit en relevante notitie.
- Zes beschikbare busjes kiezen in één compacte selectie; geen vloot-hiërarchie of optimalisatie-enginekeuze.
- Na berekenen één voorstel: per busje stops en rijtijd/afstand van de routeprovider, plus niet-geplande opdrachten met reden.
- De planner kan een toewijzing aanpassen en opnieuw laten controleren. Vrij slepen van stops zonder hercontrole valt buiten de eerste versie.
- `Ritten vrijgeven` is een aparte actie. Een concept verandert nog niets aan de lopende chauffeursrit.

Geen omzet, gemiddeld orderbedrag, brandstofgrafieken, radar, onderhoudsoverzicht, financiële status of configuratieblokken op dit scherm.

### Opdrachten

Een compacte tabel met referentie, laadadres, losadres, gewicht, eventueel volume, plandatum, toegewezen busje en status. Zoeken en een eenvoudig statusfilter. Geen keuze tussen tabel/raster/board en geen tientallen filtercategorieën.

Import is een kort proces in dezelfde werkplek:

1. JSON kiezen, slepen of plakken.
2. Een voorvertoning toont de opdrachten en concrete uitzonderingen.
3. Geldige opdrachten opslaan; onvolledige opdrachten zichtbaar bewaren om aan te vullen.

Dubbele bron-ID’s binnen één bestand zijn fouten. Hetzelfde bestand opnieuw uploaden maakt geen duplicaten. Een bestaand ID met gewijzigde inhoud vraagt om een expliciete update van een nog niet gestarte opdracht; geen stilzwijgende overschrijving.

Een opdracht kan handmatig worden gecorrigeerd via maximaal: referentie, laadadres, losadres, gewicht, optioneel volume en notitie. Technische IDs, ordertypes, tarieven, leveranciersintegraties en betaalvelden horen hier niet in.

### Beheer

Een eenvoudige beheerpagina met bestaande gegevens en duidelijke toevoegacties, zonder statistiekdashboard:

| Gegeven | Normale velden |
| --- | --- |
| Chauffeur | Naam, contact, actief, toegang tot chauffeursapp; optioneel vast busje |
| Busje | Naam/kenteken, maximaal laadgewicht, optioneel laadvolume, standaard vertrekadres, actief |
| Vervoerder | Naam, contactpersoon, contactgegevens; alleen nodig als er meerdere bedrijven of onderaannemers zijn |
| Adres | Naam, volledig adres, gecontroleerde locatie; depot kan hieruit gekozen worden |

De planner hoeft voor zes eigen busjes geen vervoerdersstructuur op te zetten. De eigen organisatie bestaat al; vervoerdersbeheer blijft een compact onderdeel binnen Beheer.

### Developers: Qweon-beheer

De bestaande Fleetbase Developers-schermen blijven behouden voor API-sleutels, webhooks en integratiebeheer. De Qweon-rol beheert ook gebruikersrechten, importkoppeling, kaart-/routeproviders en organisatie-instellingen. De normale planner en chauffeur hebben hier geen toegang, ook niet via een directe URL of API-aanroep.

### Chauffeur

De officiële [Navigator-app](https://github.com/fleetbase/navigator-app) wordt aangesloten op onze eigen Fleetbase-backend, organisatie en chauffeuraccounts. Geen afzonderlijke dataset en geen vervangend mobiel webscherm als eindresultaat. De app krijgt een beperkte ritweergave:

- Alleen de eigen vrijgegeven ritten.
- Volgende stop bovenaan: **Ophalen** of **Afleveren**, klant/adres, lading en notitie.
- Grote knop `Navigeren`, via Google Maps of de bestaande navigatorfunctie.
- Eén passende bevestiging: `Opgehaald` of `Afgeleverd`.
- Overzicht van resterende en afgeronde stops; kaart als tweede weergave.
- Huidige belading komt uit bevestigde handelingen, geplande belading wordt afzonderlijk getoond.

QR-labels, foto’s en handtekeningen gebruiken we wanneer het leverproces die werkelijk vraagt. Ze worden geen verplichte extra stap in elke rit. Geen brandstofrapporten, onderhoud, betalingen, social login of modulekeuzes in het dagelijkse chauffeursmenu.

De productoplevering is pas klaar wanneer Navigator op een echte doeltelefoon dezelfde vrijgegeven rit en voortgang toont als de planner. Een lokaal webscherm of een succesvolle appbuild is daarvoor geen vervanging.

## 5. Vormgeving en taal

- Bestaande Fleetbase-componenten, donkere navy interface en rustige lichte kaart zoals de aangeleverde referentie.
- OpenFreeMap Positron als voorkeursachtergrond, met zichtbare bronvermelding; behoud van native route- en stopinteractie. MapLibre/Leaflet-brug en foutafhandeling moeten visueel worden geverifieerd.
- Standaardkaart gecentreerd op de eigen ritten of het Nederlandse depot; geen Singapore-default.
- Routekleur per busje, genummerde stops, herkenbare tekstlabels voor laden/lossen. Kleur is nooit de enige aanwijzing.
- QR, avatars en extra details verschijnen waar ze helpen; de standaardweergave blijft rustig.
- Nederlands is de standaard voor de volledige klantflow: knoppen, velden, lege staten, validatie, statuses en chauffeursacties. Datums `nl-NL`, tijden in `Europe/Amsterdam`, kg en m³.
- Geen zichtbare scrollbalken; verticaal scrollen en toetsenbordfocus blijven werken. Geen horizontale paginascroll vanaf 360 px.
- Geen productclaim op basis van alleen designtokens. Eerst één complete schermopzet beoordelen, daarna gekoppeld bouwen.

## 6. Gegevens en planningregels

**Opdracht:** één gekoppelde ophaling en aflevering. **Rit:** de geordende laad-/losstops voor één busje en chauffeur op een dag. **Importbestand:** een verzameling opdrachten, geen automatisch samengevoegde megabestelling.

De eenvoudige JSON blijft geldig. Nieuwe velden zijn aanvullend:

```json
{
  "orders": [
    {
      "id": "ORD-001",
      "reference": "Klant A – dozen",
      "pickup": {
        "name": "Magazijn Utrecht",
        "address": "Voorbeeldstraat 10, Utrecht, Nederland",
        "coordinates": { "lat": 52.09, "lng": 5.12 }
      },
      "delivery": {
        "name": "Klant Rotterdam",
        "address": "Demoweg 20, Rotterdam, Nederland",
        "coordinates": { "lat": 51.92, "lng": 4.48 }
      },
      "weightKg": 450,
      "volumeM3": 3.2
    }
  ]
}
```

Dit zijn fictieve voorbeeldadressen. `coordinates` is optioneel bij import. Een adres zonder betrouwbare locatie blijft opgeslagen als aan te vullen opdracht; het wordt niet op `0,0` gezet en gaat pas na oplossen/bevestigen mee in de solver. Onvolledige invoer wordt in een eigen import/opdrachtconcept bewaard voordat een uitvoerbare native order wordt gemaakt.

Gewicht is nodig voor capaciteitsplanning. Volume is optioneel in de invoer. Als de planningsmodus volumecontrole vereist, zijn zowel ladingvolumes als buscapaciteiten verplicht voor de geselecteerde rit. In een gewichtsplanning is zichtbaar dat volume niet gecontroleerd is. Een ontbrekende waarde wordt nooit nul. De standaard bedrijfsinstelling hiervoor wordt door Qweon ingericht.

Laadmeters zijn geen verplicht veld voor bestelbusjes. Bestaande LDM-invoer blijft herkenbaar en kan als extra beperking worden geactiveerd; LDM wordt niet hernoemd naar m³. Intern rekenen we in gehele kg, liters en eventueel honderdsten LDM.

De planner bewaakt per stop: ophalen vóór afleveren, beide in hetzelfde busje, geen negatieve lading, geen overschrijding van de ingeschakelde capaciteit, en iedere opdracht volledig toegewezen of met een reden niet toegewezen.

Voor de eerste versie optimaliseren we rijduur over de weg; geen garantie van een wiskundig globaal optimum. Vertrekadres wordt uit het depot/busje overgenomen. Geen verzonnen ETA’s: zonder laad-/lostijden of actuele verkeersdata noemen we het rijtijd. Retour naar depot wordt expliciet ingericht, niet ongemerkt aangenomen.

Gestarte ritten worden niet stilzwijgend herpland. Een latere import voegt nieuwe opdrachten toe; bestaande voortgang blijft staan. Herplannen betreft standaard alleen nog niet vrijgegeven ritten. Een verouderd voorstel wordt geweigerd.

## 7. Wat niet in de eerste klantversie zit

Storefront, Ledger/boekhouding, facturatie, marketing, AI-assistent, rapportagedashboards, onderhoud, inspecties, tankpassen, telematicaproviders, trailers, magazijnbeheer, modulewinkel, dashboardcustomisatie en tijdvenster-/dienstroosterconfiguratie. Dit blijven bronreferenties, geen zichtbare beloftes of lege pagina’s.

De onderliggende IAM/autorisatie blijft nodig maar krijgt geen eigen klantmodule. Gewone chauffeurstoegang en voortgang vallen onder de kern; betaalde telematica is iets anders.

Geen tweede custom React-planner naast de Ember-console. Geen losse mobiele app én aparte nieuwe chauffeur-PWA tegelijk. Navigator is de verplichte mobiele basis. De technische aansluitproef gebeurt aan het begin van de uitvoering; de volledige koppeling is een voorwaarde voor oplevering, geen vrijblijvende vervolgfase.

## 8. Architectuur

```mermaid
flowchart LR
  P[Planning · Ember] --> A[Qweon-extension · Laravel]
  D[Developers · Qweon] --> F[Fleetbase API en MySQL]
  N[Navigator · Chauffeur] --> A
  A --> F
  A --> O[Interne planningsservice · legacy TypeScript]
  O --> V[VROOM]
  O --> R[Route- en adresprovider]
```

De planningsservice ontvangt alleen een gevalideerde snapshot en retourneert een voorstel. Ze beheert geen klantaccounts, API-sleutels, opdrachten of stopstatussen. De browser en mobiele app krijgen geen organisatiebrede serversecret.

Native `Order` + `Payload` blijven de opdrachten. Een `Manifest` is de rit. Elke ophaling en aflevering krijgt een eigen `ManifestStop`, met handelingssoort, bronopdracht en berekende belading. Qweon bewaart revisies, importidentiteit en voorstel-ID’s in eigen tabellen. De normale Fleetbase-completion/optimize-endpoints mogen deze invarianten bij Qweon-ritten niet omzeilen.

## 9. Oplevercriteria

1. Een planner ziet alleen Dagplanning, Opdrachten en Beheer; Qweon ook Developers.
2. Een geldige JSON maakt opdrachten zonder uitgebreid orderformulier; herhalen verdubbelt niets.
3. Ontbrekende coördinaten/gewicht blijven zichtbaar en aanvulbaar, zonder verzonnen waarden.
4. Met zes busjes ontstaan uitvoerbare laad-/losroutes. Een te grote opdracht krijgt een concrete reden.
5. Het opgeslagen manifest bevat exact dezelfde volledige stopvolgorde als het gecontroleerde voorstel.
6. Een chauffeur ziet alleen zijn rit en kan alleen de volgende toegestane handeling bevestigen. Herhalen heeft geen extra effect.
7. Planner en chauffeur zien dezelfde voortgang, ook na herladen. Verbindingsverlies wordt niet als succesvolle afmelding getoond.
8. Geen rode foutwidgets voor modules buiten het product, geen moduleswitcher of klikbare slotjes.
9. De complete dagelijkse flow is Nederlands; de kaart volgt de referentie; desktop en 360 px zijn visueel gecontroleerd.
10. Eén doorlopende acceptatietest loopt van JSON tot laatste aflevering met echte lokale Fleetbase-opslag en de gekozen solver/router. Productie vereist daarnaast een bereikbaar HTTPS-adres en een test op de doeltelefoons.

## 10. Aannames die we bij de productreview controleren

Eén bedrijf, ongeveer zes busjes, dagelijkse planning, één pickup en delivery per opdracht, geen ingewikkelde tijdvensters in de eerste versie. Het maximale aantal opdrachten per dag is nog niet gegeven; de legacy heeft een grens van 40 opdrachten/100 routepunten. Die grens blijft expliciet totdat een representatieve grotere set is gemeten. Ook vertrek/retourbeleid en de beschikbaarheid van volumegegevens moeten met het echte klantbestand worden bevestigd. Dit verhindert het ontwerpen van de korte flow niet.

## Bronnen

- Lokale legacy: `legacy/src/domain/import.ts`, `legacy/server/optimizer.ts`, `legacy/server/providers.ts`, `legacy/server/store.ts`, `legacy/src/components/DriverRoute.tsx`.
- Lokale FleetOps: `server/src/Orchestration/Engines/VroomOrchestrationEngine.php`, `OrchestrationPayloadBuilder.php`, `Internal/v1/OrchestrationController.php`, `Api/v1/ManifestController.php`, `Models/ManifestStop.php` in `fleetbase/packages/fleetops`.
- [Navigator-repository](https://github.com/fleetbase/navigator-app) en [package.json](https://github.com/fleetbase/navigator-app/blob/main/package.json), bekeken op 21 september 2026; versie 2.0.11. Versie alleen is geen compatibiliteitsbewijs.
- [OpenFreeMap-integratie](https://openfreemap.org/quick_start/) voor de lichte kaartachtergrond.
- De door de gebruiker aangeleverde Fleetbase-screenshot en de eerdere RoboNuggets-referenties; geen nieuwe visuele stijl introduceren.
