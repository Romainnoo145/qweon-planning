# Qweon op Fleetbase: basis en integratiepad

Stand: 21 september 2026. Dit document beschrijft de gekozen basis en het nog uit te voeren integratiewerk. De bestaande Qweon-optimizer is **nog niet geïntegreerd in Fleetbase**.

## Huidige basis

Qweon gaat verder met de echte Fleetbase-app: de Ember-console en Laravel-API, met FleetOps voor orders, voertuigen, chauffeurs en ritten. De checkout staat in `fleetbase/`. De lokale deployment staat afzonderlijk in `deployment/fleetbase/compose.yaml` en gebruikt op digest vastgezette containerimages, MySQL, Redis, een queueworker, scheduler en SocketCluster. De ingestelde lokale adressen zijn `http://localhost:5175` voor de console en `http://localhost:8000` voor de API. Deze configuratie is geen bewijs dat alle functionele integraties zijn getest.

De onderzochte versies zijn Fleetbase-console **0.7.63**, FleetOps **0.6.68**, core-api **1.6.62** en de VROOM-extension **0.0.4**. De versies zijn terug te vinden in `fleetbase/console/package.json` en `fleetbase/api/composer.lock`. De onderstaande bronanalyse is gekoppeld aan FleetOps-tag `v0.6.68`; bij upgrades moet dit contract opnieuw worden gecontroleerd.

De eerdere React/Node-app en haar gegevens blijven bewaard. De bestaande implementatie in `legacy/server/optimizer.ts` en `legacy/server/providers.ts` kan als basis dienen voor de nieuwe koppeling. `docs/implementation.md` beschrijft die eerdere applicatie; functies daarin zijn niet automatisch beschikbaar in de nieuwe Fleetbase-omgeving.

## Capaciteit voor busjes

Voor de volgende integratiefase staan **gewicht in kg en laadvolume in m³** centraal. Laadmeters blijven optioneel voor opdrachten waarbij de benodigde vloeroppervlakte een bruikbare maat is. Laadmeters worden niet onder een veld voor liters of pallets opgeslagen.

De bestaande Qweon-import en optimizer rekenen momenteel met kg en laadmeters. Zij moeten dus nog expliciet met volume worden uitgebreid; het bestaande `loadMeters`-veld kan niet worden hernoemd naar volume. De import krijgt een afzonderlijk volumeveld of berekent volume uit opgegeven afmetingen en aantallen. Ontbrekende waarden worden zichtbaar als onbekend, niet stilzwijgend als nul. Bij onbekende vraag of onbekende voertuigcapaciteit mag de planner geen garantie voor die capaciteitsdimensie tonen. Orders met ontbrekende noodzakelijke gegevens blijven voor aanvulling staan.

Gewicht, volume en eventueel laadmeters zijn rekengrenzen. Ze bewijzen niet dat de lading fysiek door de deur past, in de gekozen volgorde bereikbaar blijft of correct wordt verdeeld over de assen. De eerste integratie omvat geen 2D/3D-inpakberekening.

## Gegevens koppelen aan Fleetbase

| Qweon-gegeven | Fleetbase-doel | Aandachtspunt |
| --- | --- | --- |
| Eén zending met laad- en losadres | Eén `Order` met `Payload`, `pickup` en `dropoff` | De koppeling tussen ophalen en afleveren behouden. |
| Adres en bevestigde coördinaten | `Place` met `name`, `street1`, `latitude`, `longitude` | Een adres zonder betrouwbare coördinaten eerst oplossen of laten corrigeren. |
| Eigen order-ID/referentie | `internal_id` en eigen bronreferentie | Een expliciete importkoppeling voorkomt dubbele orders; uniciteit van `internal_id` niet aannemen. |
| Gewicht | `Entity.weight`, `weight_unit: "kg"` | Eén samenvattende entity kan volstaan zolang alleen totale vrachtgegevens bekend zijn. |
| Volume | Werkelijke entity-afmetingen of een expliciet volumeveld in de Qweon-extension | Niet automatisch volume afleiden uit laadmeters. |
| Laadmeters, indien gebruikt | Eigen benoemd veld, bijvoorbeeld `meta.qweon.load_meters` | Alleen een extra solverconstraint wanneer deze dimensie ook voor het voertuig is ingesteld. |
| Maximaal vrachtgewicht busje | `Vehicle.payload_capacity` | Dit is laadvermogen, niet het eigen gewicht van het voertuig. |
| Maximaal laadvolume busje | `Vehicle.payload_capacity_volume` | In m³; de standaard FleetOps-adapter zet dit om naar liters. |
| Optionele LDM-capaciteit | Bijvoorbeeld `Vehicle.meta.qweon.capacity_ldm` | Vereist een eigen adapter; FleetOps leest dit niet vanzelf. |
| Geplande rit | `Manifest` met afzonderlijke `ManifestStop`-records | Iedere laad- én loshandeling moet een eigen stop houden. |

De publieke API ondersteunt onder andere `POST /v1/places`, `POST /v1/orders`, `POST /v1/vehicles` en de bijbehorende lees-/wijzigacties. Een order kan een inline payload krijgen met bestaande place-ID's en entities. `meta` wordt bij publieke ordercreatie en -wijziging overgenomen. Zie de [routes](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/routes.php), [ordercontroller](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Http/Controllers/Api/v1/OrderController.php#L547) en [voertuigvalidatie](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Http/Requests/CreateVehicleRequest.php).

Fleetbase heeft configureerbare velden voor de interface. Het toevoegen van zo'n veld maakt het nog geen planningsregel. Bovendien neemt de publieke ordercontroller `custom_field_values` niet mee in zijn veldselectie; de interne controller gebruikt daarvoor `syncCustomFieldValues()`. De Qweon-extension moet de zichtbare velden en de werkelijk gebruikte planningswaarden daarom bewust koppelen. Zie de [interne ordercontroller](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Http/Controllers/Internal/v1/OrderController.php) en [documentatie over custom fields](https://fleetbase.io/docs/fleet-ops/settings/custom-fields).

## Wat de standaard Orchestrator wel en niet bewaart

FleetOps heeft een echte VROOM-engine. `POST /v1/orchestrator/run` kan een toewijzingsvoorstel maken; `POST /v1/orchestrator/commit` slaat dat op in manifesten en wijst voertuigen/chauffeurs toe. De engine bouwt shipments met gekoppelde pickup en delivery. De standaard capaciteitsvector is `[kg, liters, pallets, parcels]`. Laadmeters ontbreken daarin. Zie de [VROOM-engine](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Orchestration/Engines/VroomOrchestrationEngine.php) en [capaciteitsopbouw](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Orchestration/Support/OrchestrationPayloadBuilder.php#L62).

De doorslaggevende beperking zit na het oplossen: `mapVroomResponse()` neemt alleen `job`- en `delivery`-stappen over. Pickup-stappen worden bewust overgeslagen, zodat één assignment per order overblijft. De standaard commit maakt vervolgens één manifeststop op het losadres van die order. Een correcte solvervolgorde zoals **laden A → laden B → lossen A → lossen B** komt daardoor niet als volledige chauffeursrit terug. De standaard Orchestrator mag voor Qweon daarom nog niet worden gepresenteerd als volledige planning van alle laad- en losstops. Zie [resultaatmapping](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Orchestration/Engines/VroomOrchestrationEngine.php#L331) en [manifestcommit](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Http/Controllers/Internal/v1/OrchestrationController.php#L396).

Ook `POST /v1/manifests/:id/optimize` is geen vervanging voor deze koppeling. Deze chauffeursactie gebruikt een hemelsbrede dichtstbijzijnde-stopheuristiek. De actie bewaakt geen gekoppelde pickup-/deliveryvolgorde. De standaard stopstatusactie controleert evenmin dat alleen de eerstvolgende stop wordt afgemeld. Deze acties moeten voor Qweon-ritten passend worden vervangen of geblokkeerd. Zie de [manifestcontroller](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Http/Controllers/Api/v1/ManifestController.php#L78).

## Uitvoering in vijf fasen

### 1. De echte Fleetbase-basis verifiëren

Controleer in de afzonderlijke deployment aanmelden, organisatie, orders, adressen, voertuigen, chauffeurs, queue en blijvende opslag. Gebruik duidelijk gemarkeerde voorbeeldgegevens. Leg vast welke versie en containerdigests zijn getest. Verwijder of migreer de eerdere Qweon-gegevens in deze fase niet.

Klaar wanneer een echte order met laad-/losadres en een busje via Fleetbase kan worden opgeslagen en na herladen terugkomt. Dit bewijst de basis, nog niet de Qweon-optimalisatie.

### 2. JSON-import en capaciteit toevoegen

Bouw een kleine Qweon-extension met een importvoorvertoning en servervalidatie. Laat iedere zending naar precies één order verwijzen. Voeg volume toe als afzonderlijk gegeven en houd LDM optioneel. Controleer eenheden, niet-negatieve waarden, adres/coördinaatcombinaties en dubbele bron-ID's. Maak herhaalde imports voorspelbaar: bijwerken of expliciet weigeren, niet stilzwijgend verdubbelen.

Klaar wanneer dezelfde invoer in Fleetbase dezelfde zendingen, adressen en vrachtgegevens oplevert, en onvolledige invoer zichtbaar om aanvulling vraagt.

### 3. De optimizer aansluiten voor een volledig voorstel

Laat de extension Fleetbase-orders en voertuigen vertalen naar een intern optimizercontract. Hergebruik waar passend de bestaande VROOM/OSRM-logica en voeg een afzonderlijke volumedimensie toe. Gebruik expliciete gehele rekeneenheden, bijvoorbeeld kg en liters; optionele LDM gebruikt honderdsten. Behoud alle pickup- en delivery-stappen en controleer onafhankelijk dat beide bij hetzelfde busje horen, pickup vóór delivery staat en de capaciteit na iedere stop klopt.

Het voorstel bevat ook de niet-toegewezen orders met reden. Router- of solverstoringen worden zichtbaar gemeld; zij worden niet vervangen door een verzonnen route. Wegafstand en reistijd komen van de routeprovider. Zonder opgegeven startpunt wordt expliciet getoond dat de rit bij de eerste laadstop begint en de aanrijrit ontbreekt. Een gevonden VROOM-oplossing is geen bewijs van een wiskundig globaal optimum.

Klaar wanneer een gecontroleerde test met meerdere busjes en gemengde laad-/losstops correct wordt toegewezen, inclusief een order die pas past nadat eerder vracht is gelost.

### 4. Het volledige voorstel opslaan als rit

Voeg een eigen transactionele commit toe. Maak voor iedere pickup en delivery een `ManifestStop` met het juiste adres en volgnummer. Bewaar het soort handeling en de geplande belading/resterende capaciteit in expliciete metadata. Het model heeft al `place_uuid`, `sequence` en `meta`; de standaard commit verwerkt de benodigde stapdetails nog niet. Lees het opgeslagen resultaat terug en vergelijk het met het goedgekeurde voorstel. Zie het [ManifestStop-model](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Models/ManifestStop.php#L48).

Voorkom dubbele commits en verouderde voorstellen bij gelijktijdige wijzigingen. Een rit met afgemelde stops mag niet ongemerkt opnieuw worden gepland. Pas de eerdere Qweon-controles voor revisies, volgorde en idempotentie toe op de Fleetbase-opslag.

Klaar wanneer de volledige laad-/losvolgorde na opslaan en herladen identiek blijft, zonder verloren pickup-stappen of dubbel aangemaakte ritten.

### 5. De chauffeursroute verbinden en testen

De chauffeur ziet de volgende handeling, het juiste adres, navigatie en één bevestigingsactie. De werkelijk bevestigde stops bepalen de huidige belading; geplande belading staat apart. Alleen de eerstvolgende stop kan worden afgemeld en herhaald bevestigen heeft geen extra effect. Verbind deze handelingen met het juiste orderproces: een pickup afronden mag de zending niet als afgeleverd markeren.

Test dit op een smal mobiel scherm, na verversen en op een tweede apparaat. Controleer ook fouten en gelijktijdige acties. Of de standaard Navigator-app de extra Qweon-stopgegevens voldoende kan tonen, is nog niet bewezen; dat moet worden onderzocht en zo nodig met een gerichte uitbreiding worden opgelost.

Klaar wanneer een chauffeur een complete gemengde rit kan uitvoeren en de planner dezelfde voortgang en resterende capaciteit ziet.

## Technische aansluiting

Een Fleetbase-extension bestaat uit een Ember-onderdeel en een Laravel-package. Dit biedt een plek voor het importscherm, de adapter en eigen transacties zonder rechtstreeks geïnstalleerde vendorbestanden te wijzigen. Het bestaande Node-onderdeel kan als interne berekeningsservice worden hergebruikt; Fleetbase blijft in dat ontwerp de hoofdopslag. API-sleutels voor de serverkoppeling horen niet in de browser. Zie de [extension-opzet](https://fleetbase.io/docs/extension-development) en [backend-serviceprovider](https://fleetbase.io/docs/extension-development/backend/service-provider).

De `OrchestrationEngineRegistry` ondersteunt eigen engines vanuit een serviceprovider. Alleen een engine registreren is onvoldoende: de beperkte standaard commit en chauffeursacties moeten eveneens worden aangepakt. Zie de [registry](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Orchestration/OrchestrationEngineRegistry.php).

Voor de optionele standaard VROOM-koppeling gebruikt Fleetbase `VROOM_BASE_URI` en `VROOM_ENDPOINT_MODE=binary` bij een lokale VROOM HTTP-server. Zonder `binary` wordt `/solve` aan de URL toegevoegd. De host moet vanuit de API-container bereikbaar zijn; diens `localhost` is niet de hostcomputer. Organisatie- en systeeminstellingen voor `vroom.api_host` en `vroom.endpoint_mode` kunnen de omgevingswaarden overrulen. Zie de [VROOM-config](https://github.com/fleetbase/vroom/blob/da154b395354155e5daa0a9f95adbbc042c72b85/server/config/vroom.php) en [verbindingsopbouw](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Orchestration/Engines/VroomOrchestrationEngine.php#L472).

De standaard route-aware FleetOps-engine stuurt coördinaten zonder eigen reistijdmatrix en gebruikt standaard profiel `driving`. Dat vereist een passende routerbackend bij VROOM. De bestaande Qweon-service berekent juist zelf de OSRM-matrix; alleen dezelfde VROOM-host instellen maakt deze twee aanpakken niet gelijk. Een succesvolle capacity-only-toewijzing bewijst daarom nog geen werkende routeberekening.
