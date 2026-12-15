# België-demo — ontwerp en acceptatie van de desktopdemo

Datum: 8 oktober 2026. Status: uitgewerkt voorstel op basis van het gesprek; nog niet geïmplementeerd of gepubliceerd.

## Doel en vastgestelde behoefte

De klant moet via een beveiligde URL zelfstandig kunnen beoordelen of Qweon bruikbaar is voor zijn planning.

Door de gebruiker bevestigd:

- Zes busjes; ongeveer tien opdrachten per busje, dus circa zestig per dag.
- Een combinatie van leveren en ophalen; één ronde per busje per dag.
- Spoedritten gebeuren soms tussendoor en mogen voorlopig buiten de app blijven.
- Desktop is de eerste demo; de klant hoeft geen JSON/CMS-import uit te voeren.
- Productverbeteringen moeten ook bruikbaar zijn in de liveversie.
- VROOM en OSRM blijven de planningsbasis; geen overstap naar betaalde Google-optimalisatie.
- Er is nog geen hosting of domein voor deze demo; gevraagd is om een voorstel.

Ontwerpaannames, geen feiten over de bedrijfsvoering: één gezamenlijk depot in de omgeving Ingelmunster; hoofdzakelijk ritten binnen België; synthetische klanten, chauffeurs, kentekens en ladingen. Een opdracht is één transport met een ophaal- en afleverpunt, niet hetzelfde als één fysiek klantbezoek. Zestig opdrachten kunnen minder of meer dan zestig klantbezoeken opleveren. Het exacte depotadres en daadwerkelijke laadcapaciteiten moeten voor livegebruik worden bevestigd. De demo kan met een duidelijk fictief depot starten.

## Huidige basis en vastgestelde tekorten

Bron is de actuele code in `apps/web`, `apps/api`, `apps/driver` en `services/qweon-planner`. Oude Fleetbase-documentatie is niet leidend.

| Onderdeel | Huidige situatie | Te leveren |
| --- | --- | --- |
| Omvang | API en planner begrenzen op 40 opdrachten; matrix op 100 punten | Tot 100 opdrachten, 10 voertuigen, maximaal 220 unieke matrixlocaties; 60/6 aantoonbaar werkend |
| België | PDOK en Nederlandse adresparser; OSRM standaard Utrecht | Expliciet NL/BE, Belgische adrescontrole en wegennet |
| Eén ronde | Elk transport is een VROOM shipment; herhaald depotbezoek mogelijk | Alle depotleveringen vóór vertrek laden, alle opgehaalde goederen bij eindretour lossen |
| Belading | Meerdere dimensies bestaan, web stuurt alleen gewicht | Gewichtscontrole altijd; volume selecteerbaar en in deze demo aan |
| Stops | Herhaald laden op hetzelfde depot verschijnt als losse stops | Groepeer aaneengesloten bezoeken in presentatie, behoud alle transporttaken |
| Opdrachtstatus | `ready` heet 'Klaar'; afmelden wijzigt alleen ritstops | 'Planbaar' en afzonderlijk zicht op uitvoering |
| Demodata | Utrecht, acht busjes, 12/32 opdrachten, datum bij opstart | België-scenario met zes busjes, 60/60 opdrachten en uitzonderingen |
| Voortgang | Chauffeursapp/API nodig voor afmelden | Afgeschermde demosimulatie vanuit desktop, via dezelfde domeinlogica |
| Publicatie | Lokale Vite-runner reset database; root-compose is legacy | Gebouwde app, HTTPS, blijvende data, afzonderlijke demo-omgeving |

Deze bevindingen zijn code-inspectie, geen geslaagde runtime-acceptatie. Er is in deze chatsessie nog geen 60/6-benchmark, browsertest of livegang uitgevoerd.

## Projectbrede eisen

- Gebruik de bestaande React/TypeScript-, FastAPI/Postgres- en Node 24-stack; geen nieuwe applicatiebibliotheken tenzij aantoonbaar nodig.
- Gebruik dezelfde productcode voor demo en live; alleen scenario-inrichting en simulatie zijn demospecifiek.
- Alle demo-opdrachten, klantnamen, chauffeurs, kentekens en capaciteiten zijn fictief en als voorbeeld herkenbaar.
- Maximaal 100 opdrachten, 10 voertuigen en 220 unieke matrixlocaties per berekening; geen stilzwijgende gedeeltelijke planning.
- Behoud Nederlandse adresondersteuning, tenantisolatie, revisions, pickup-before-delivery en capaciteitsvalidatie.
- Gewicht telt altijd mee; de België-demo rekent met gewicht en volume; ontbrekend volume wordt geen nul.
- Desktopacceptatie op 1366×768 en 1440×900; de demo mag geen telefoon of JSON-bestand vereisen.
- Behoud een echte systeemklok voor authenticatie; demodatums worden expliciet getoond en niet iedere nacht verschoven.
- Publieke demo draait met productiebeveiliging, eigen database en eigen geheimen; simulatie staat standaard uit.
- Geen klantmail versturen, betaald abonnement afsluiten of live-data wijzigen als onderdeel van alleen dit plan.

## A. Routeberekening en adrescontrole

### Landen en adressen

Voeg `countryCode: 'NL' | 'BE'` toe aan opdrachtadressen en adresboekplaatsen, inclusief opslag en API. Bestaande rijen worden NL; bestaande import zonder land behoudt de huidige NL-semantiek. Het formulier biedt een landkeuze; de demo kiest BE. Land maakt deel uit van cache-identiteit. Oude NL-cache kan als NL worden gelezen, nooit als BE. Wijzigen van land of adres maakt oude coördinaten ongeldig tenzij nieuwe gecontroleerde coördinaten expliciet worden aangeleverd.

PDOK blijft voor NL. Voorkeur voor BE is de openbare BeSt Address-service van FOD BOSA, met dekking van de drie gewesten. De exacte REST-query, responsvelden en adresmatching worden in A1 met de officiële documentatie en een beperkte proef vastgelegd. Geen plaatscentrum of eerste willekeurige kandidaat als gecontroleerd huisadres aanmerken. Onzeker resultaat blijft corrigeerbaar. Bij een storing blijft een eerder gecontroleerd adres bruikbaar; een nieuwe lookup geeft een herstelbare melding. Dit onderzoek is een concrete technische proef, geen reden om de hele demo te blokkeren op voorhand.

Voor de demo wordt `europe/belgium` van Geofabrik voorbereid. Utrecht blijft beschikbaar voor bestaande NL-tests. Belgische healthchecks gebruiken een Belgische locatie. Buitenlandse geocoding betekent niet automatisch route-dekking: buiten het geladen wegennet volgt een duidelijke fout. Grensoverschrijdende routes naar NL/Frankrijk horen pas bij scope als daar behoefte aan blijkt.

### Eén depotronde en schaal

Introduceer optioneel `roundMode: 'paired' | 'single_depot_round'` in de berekeningsaanvraag, opgeslagen in de input-snapshot van het voorstel. Ontbreken betekent `paired` voor achterwaartse compatibiliteit. Desktop kiest standaard 'Eén depotronde' wanneer alle gekozen busjes hetzelfde vertrek- en retourdepot hebben. De België-demo gebruikt die modus. Bij afwijkende depots of een order zonder aansluiting op dat depot volgt een concrete validatiemelding; geen stille moduswissel.

In `single_depot_round` worden depot→klant-opdrachten VROOM-delivery-jobs en klant→depot-opdrachten pickup-jobs. De solver houdt daardoor rekening met de beginlading en de retourlading. Een adapter zet het antwoord terug naar Qweons bestaande twee taken per transport: depot-pickups vooraan en depot-deliveries achteraan. De onafhankelijke controle rekent elke laadstap na, inclusief begin- en eindlading. Reorder mag deze depotblokken niet naar het midden verplaatsen. `paired` houdt de bestaande shipments voor overige transporten.

Identieke coördinaten, afgerond op de bestaande zes decimalen, delen een matrix-index. Alleen de afstandsmatrix wordt gededupliceerd; orders, taken en hun IDs blijven afzonderlijk. De runtime accepteert 220 matrixlocaties, ook als een invoer geen duplicaten bevat. Controleer eveneens de OSRM-serverlimiet, routepunten, URL-/bodygrootte, time-outs, reorderlimieten en foutmeldingen.

VROOM optimaliseert met reistijden over wegen. Verdeling gebruikt het werkelijk gemodelleerde aantal solvertaken per voertuig, zodat jobs niet als twee shipmenttaken worden geteld. Voor de haalbare 60/6-fixture moeten alle zes busjes rijden. Exact tien opdrachten of exact gelijke werktijd per busje is geen algemene garantie. De bestaande tweede poging zonder spreidingslimiet mag geen capaciteits- of ronde-eisen laten vallen; als spreiding niet lukt, maak het resultaat zichtbaar met een waarschuwing.

Presenteer duur als 'Geschatte rijtijd'. Laden/lossen, pauzes en verkeersdrukte zijn niet inbegrepen zolang daar geen model voor bestaat. Geen gegarandeerde aankomsttijden of bewezen wereldwijde optimale oplossing claimen.

## B. Klantflow op desktop

De klant logt in als organisatiebeheerder van de demo en ziet alleen zijn organisatie. Platformbeheer is afwezig voor deze rol. De hoofdroute door de demo is:

1. Open 'Zelf plannen'; bekijk zestig opdrachten en zes busjes.
2. Zoek en bekijk een levering en een ophaling; voeg zelf een opdracht toe met het formulier.
3. Kies laad-/losadres uit het adresboek of voer een nieuw adres met land in; controleer/corrigeer het adres.
4. Controleer gewicht, volume, aantallen en omschrijving; 'Pakketjes' wordt het algemene 'Aantal stuks'. Goederensoort bevat bijvoorbeeld banden of velgen.
5. Bereken een voorstel voor zes busjes met gewicht en volume. Bekijk kaart, aantallen, rijtijd, lading en niet-geplande opdrachten.
6. Pas stopvolgorde binnen een rit aan. Wijs een opdracht in concept aan een ander busje toe via `preferredVehicleId` en bereken opnieuw. Geen nieuwe drag-and-drop tussen routes nodig voor deze demo.
7. Controleer chauffeurs en geef vrij. Trek een nog niet gestarte vrijgave in om te wijzigen. Na start is deze actie geblokkeerd met uitleg; geen fictieve mogelijkheid suggereren.
8. Gebruik 'Simuleer volgende stop' op een vrijgegeven rit. Afmelding is echt opgeslagen in de demodatabase en voortgang verschijnt op kaart/lijst.
9. Bekijk busjes, chauffeurs, adresboek en team. Opslaan en herladen moeten werken. Uitnodigingen worden in de demo intern opgevangen; geen onverwachte externe mails.
10. Log uit/in; alle wijzigingen en voortgang blijven staan.

Planningstatus en uitvoering blijven verschillende velden. `ready` heet 'Planbaar'; `planned` blijft 'Ingepland'. Voeg een afgeleide `executionStatus` toe: `not_started`, `in_progress`, `completed` of null zonder rit. 'Afgerond' betekent beide taken van die opdracht uitgevoerd, niet alleen pickup. Bereken dit uit de relevante vrijgegeven ritstops in een gebatchte query, zonder tweede muterende statusadministratie. De UI toont uitvoering naast planningstatus.

Gebruik `route.tripId` voor voortgangskoppeling, niet alleen `vehicleId`. Groepeer alleen aaneengesloten stops op dezelfde exacte locatie; geen samenvoeging van niet-aangrenzende bezoeken. Depotladen en retour lossen worden herkenbare uitklapbare groepen. De taak-ID's en individuele afmeldingen blijven behouden.

Adresboekhergebruik is in scope. Nieuwe CRM-klanten, contactpersonen/telefoonvelden per stop, tijdvensters, servicetijden, POD/handtekeningen, mislukte/deelleveringen, reparatietrajecten, realtime CMS-sync en meerdere rondes zijn vervolgwerk. Een notitie kan bestaande instructies bevatten; deze functies niet via demodata veinzen.

## C. Demodata, simulatie en herstart

Eén versiebeheerbare scenariofixture is de bron voor seed, tests en klantdemo. Namen en ladingen zijn verzonnen; bruikbare straatlocaties worden geverifieerd en met herkomst vastgelegd. Depot in Ingelmunster en klanten rondom onder meer Roeselare, Kortrijk, Waregem, Tielt, Brugge en Ieper. Dit is een aannemelijk voorbeeldgebied, niet de geclaimde echte klantenkring.

| Demodag | Inhoud | Doel |
| --- | --- | --- |
| Voorbeeld onderweg | 60 geldige opdrachten: 36 leveringen en 24 ophalingen; zes vrijgegeven ritten; bus 1 afgerond, 2–4 bezig, 5–6 niet gestart | Direct een gevulde werkplek en alle ritstatussen zien |
| Zelf plannen | 60 geldige opdrachten met dezelfde 36/24-verdeling, nog vrij te plannen | Volledige hoofdflow zelf uitvoeren |
| Uitzonderingen | 6 opdrachten: onduidelijk adres, ontbrekend gewicht, ontbrekend volume, te grote lading, geannuleerd, één geldig | Afkeuren, corrigeren en opnieuw berekenen |
| Lege dag | Geen opdrachten | Begrijpelijke lege toestand en handmatig toevoegen |

Zes fictieve chauffeurs en zes busjes. Capaciteiten expliciet als demowaarden: twee busjes 900 kg/10 m³, twee 1.000 kg/11 m³, twee 1.200 kg/12 m³. De geldige dagen zijn onder die grenzen uitvoerbaar. Voeg enkele klanten met ophalen én afleveren toe als twee transporten, zonder te claimen dat automatische combinatie van ieder bezoek al is gegarandeerd.

De opgeslagen scenariodatum is de lokale kalenderdatum in `Europe/Brussels` bij expliciete inrichting. De drie volgende datums komen uit kalenderrekenen. UI gebruikt scenario-links met de echte datum en opent standaard 'Zelf plannen'. De datumkeuze blijft gelijk bij wisselen tussen Opdrachten en Dagplanning. Een week later blijft het scenario zichtbaar; sessie-expiry en serverklok blijven echt.

`DEMO_ENABLED=false` is standaard. Simulatie vereist daarnaast een exacte server-side `DEMO_ORGANISATION_ID`, bestaande websessie en planner-/beheerderrol. Buiten die combinatie is de simulatieroute niet bruikbaar. Simulator roept bestaande `complete_stop`-domeinlogica aan met een server-side bepaalde chauffeur; de browser krijgt geen chauffeurswachtwoord/token. De actor wordt als demoactie gelogd. Een dubbel verzoek met hetzelfde idempotency-ID mag nooit twee stops uitvoeren.

Herstart is in deze eerste demo een beheeractie via CLI, geen publieke wis-knop. De nieuwe CLI heeft `--dry-run` en expliciet `--apply`, weigert bij verkeerde deploymentmodus/database/organisatie, behoudt klantaccounts en gebruikt een geïsoleerde transactionele seedroute. App-start en deploy voeren geen reset uit. Voor een volledige herstart wordt tijdelijk onderhoud voor deze demo gebruikt; dry-run toont alleen aantallen, geen geheimen. De scenarioversie en nieuwe object-IDs verhinderen dat oude browseracties na reset een nieuw object treffen.

## Hostingvoorstel

Voorkeur: één x86 Linux-server in een EU-regio van Hetzner, startprofiel 4 vCPU/8 GB RAM/80 GB SSD. Docker Compose draait Caddy, gebouwde webapp, FastAPI, Postgres, planner, OSRM, VROOM en een alleen intern bereikbare SMTP-vanger. Alleen HTTPS/HTTP en beperkt beheertoegang zijn extern beschikbaar. `/api` loopt onder dezelfde oorsprong als de webapp. Routing- en databasepoorten blijven intern. Applicatie-images zijn vastgezet op commit; bestaande routing-images op digest.

Dit is een capaciteitsvoorstel, nog geen gemeten dimensionering. OSRM-preprocessing gebeurt apart van de actieve demo; piekgeheugen en starttijd worden gemeten. Als 8 GB onvoldoende blijkt, volgt een aangepast kostenvoorstel vóór opschalen. De openbare catalogus markeert het goedkope CX33-profiel momenteel als niet beschikbaar; beschikbaarheid moet in het account worden bevestigd. Er is dus nog geen bestelde of gegarandeerd verkrijgbare server.

Prijsreferentie op 8 oktober 2026: CX33 €8,49/maand exclusief btw en IPv4 volgens de officiële tariefpagina. Serverback-ups kosten 20% extra. Dit is geen totaalprijs: IPv4, externe databaseback-upopslag, domein, eventueel SMTP en beheer komen erbij. Gebruik **€20/maand exclusief btw als voorlopig infrastructuurbudget**, te bevestigen met de concrete winkelmand; dit is geen toestemming om te bestellen. Railway/Vercel is een alternatief bij voorkeur voor beheerde deployment; continu RAM voor OSRM maakt een gemeten kostenvergelijking nodig (Railway vermeldt $10/GB/maand voor container-RAM).

Voorgestelde URL-structuur: `demo-qweon.<bestaand domein van Klarifai>`. Het concrete domein en DNS-beheer zijn niet vastgesteld. Geen beschikbaarheid of eigendom van `qweon.nl` aannemen. Gebruik een bestaand beheerd domein zodra dat bevestigd is; anders een afzonderlijk domeinvoorstel, geen automatische aankoop.

De demo krijgt een eigen database, volumes en geheimen. Live krijgt later een aparte omgeving met dezelfde applicatie-images en `DEMO_ENABLED=false`; demodata wordt niet naar live gepromoveerd. Het bestaande back-uprunbook wordt aangepast en een herstelproef uitgevoerd. Een enkele server heeft een onderhouds-/uitvalrisico; voor deze demo is dat de voorgestelde afweging.

Toegang wordt lokaal voorbereid met een fictief demoaccount; geen automatische uitnodiging aan de klant. De gebruiker krijgt de URL en veilige toegangsroute om zelf te delen. Productiemailconfiguratie kan behouden blijven met een interne SMTP-vanger voor de demo; verstuur geen echte teamuitnodigingen. Wachtwoordherstel voor dit demoaccount is een beheerhandeling, met duidelijke uitleg in de demo; normale live-SMTP blijft ondersteund.

## Acceptatie: wanneer is de demo klaar?

- Alle zestig geldige transporten zijn precies eenmaal toegewezen, met pickup en delivery op hetzelfde voertuig, over zes niet-lege ritten.
- Geen tussentijdse depotherlading in de modus 'Eén depotronde'; belading klopt op iedere stap in kg én m³.
- Kaart en routes liggen in België; BE-adres invoeren en corrigeren werkt echt. NL-regressies blijven groen.
- Geen JSON, terminal of telefoon nodig voor de hierboven beschreven klantflow.
- Adresboek, busjes, chauffeurs, opdrachten, voorstel, vrijgave en voortgang blijven behouden na reload en serviceherstart.
- Uitzonderingen zijn zichtbaar en herstelbaar; geen verdwenen opdrachten, nulvolume bij ontbrekende invoer of valse successmeldingen.
- Simulatie werkt alleen voor de demotenant en is afwezig in de liveconfiguratie; dubbel klikken meldt maximaal één volgende stop af.
- Scenario blijft vindbaar na datumwisseling en zeven dagen later. Intrekken na start is begrijpelijk geblokkeerd.
- Hoofdflow in Chromium op 1366×768 en 1440×900; hoofdflow plus login/kaart/reload ook in Firefox en WebKit. Geen horizontale overflow of blokkerende consolefouten.
- Vijf gemeten volledige 60/6-berekeningen op doelhosting: iedere run binnen 30 s; geen time-out of ontbrekende order. Dit is een acceptatiedoel, geen huidige prestatieclaim. Leg tijd en piekgeheugen vast.
- HTTPS, accountisolatie, demo-only toegangschecks, herstelproef en smoke-test op de uiteindelijke URL geslaagd.
- Oplevering bevat URL, veilige toegangsroute, korte klikhandleiding, scenarioversie, testbewijs en bekende beperkingen.

## Uitvoeringsvolgorde

1. [A — België en routeberekening](../plans/2026-10-08-belgie-a-routing.md): eerst het inhoudelijke risico van 60/6 en één ronde bewijzen.
2. [B — complete desktopflow](../plans/2026-10-08-belgie-b-desktop.md): echte productverbeteringen op dezelfde API.
3. [C — scenario, hosting en oplevering](../plans/2026-10-08-belgie-c-demo-publicatie.md): demo inrichten, publiceren en van begin tot eind verifiëren.

Lokale uitvoering heeft de voorkeur: dezelfde uitvoerder werkt de gedeelde API-contracten in volgorde af. Hostingaccount, exacte DNS-naam en concrete maandprijs zijn beslissingen aan het einde van C3; lokale implementatie en verpakking kunnen daarvoor doorgaan. Maak geen nieuwe productfeatures afhankelijk van een Google-account.

## Bronnen en grenzen van het onderzoek

- [VROOM-mogelijkheden en jobs/shipments](https://github.com/VROOM-Project/vroom) en [OSRM API](https://project-osrm.org/docs/v5.24.0/api/).
- [BOSA open data / BeSt Address](https://opendata.bosa.be/index.nl.html). De OpenAPI-download was via de webtool niet leesbaar; A1 moet het concrete contract nog bewijzen.
- [Geofabrik België](https://download.geofabrik.de/europe/belgium.html).
- [Google Maps URL-navigatie zonder API-key](https://developers.google.com/maps/documentation/urls/get-started).
- [Hetzner-profielen](https://www.hetzner.com/cloud/cost-optimized/), [tarieven](https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/), [back-ups](https://docs.hetzner.cloud/reference/cloud).
- [Railway-prijzen](https://docs.railway.com/pricing/plans), [Caddy automatische HTTPS](https://caddyserver.com/docs/automatic-https).

Er is geen Google-/Hetzner-/Railway-resource aangemaakt en er is niets naar de klant verstuurd.
