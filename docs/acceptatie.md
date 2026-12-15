# Lokale acceptatie — 21 september 2026

De actieve app op localhost:5175 is de beperkte Nederlandse Fleetbase-werkplek. Dit is een lokale productimplementatie; de klantomgeving en fysieke toesteltests zijn nog niet afgetekend. De gebruiker heeft Android-/iPhone-toesteltests expliciet uitgesteld: “Toesteltests later; rond lokaal af”.

## Wat is aangesloten

- JSON uploaden/plakken/slepen, voorvertoning, echte native orders/adressen en correctie van concepten.
- Automatische locatiezoekactie voor ontbrekende coördinaten; ambigue resultaten blijven te corrigeren. Een succesvolle import blijft opgeslagen bij provideruitval.
- Na import automatisch een VROOM/OSRM-voorstel voor geselecteerde busjes; vertrekadres en chauffeur zijn eenmalige businstellingen. Alleen vrijgeven blijft expliciet.
- Volledige laad-/losmanifesten met kg en optioneel m³/LDM, capaciteitscontrole bij iedere stop, echte weggeometrie en provider-rijtijd.
- Eén compacte balk met Qweon-logo en JSON-import; Dagplanning, Opdrachten (gekozen plandatum), Beheer en Developers op desktop direct bereikbaar, mobiel via het menu rechts. Developers alleen voor Qweon. Geen modulecatalogus of foutwidgets.
- Officiële Navigator-bron met gerichte Qweon-ingang: eigen ritten, navigatie, pickup/delivery, actuele belading en persoonlijke Keychain-sessie.

## Controlebewijs

| Controle                                                                                        | Resultaat                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node-unitcontroles eigen solver/importflow/locale/Navigator/opdrachtkoppeling/Developer-cijfers | 48 geslaagd                                                                                                                                                                         |
| PHP-importvalidatie                                                                             | 13 assertions geslaagd                                                                                                                                                              |
| Volledige API-keten met echte MySQL/VROOM/OSRM                                                  | 55 controles geslaagd; zes busjes, twee chauffeurs                                                                                                                                  |
| Native Developer-meetgegevens en autorisatie                                                    | 18 controles geslaagd; zeven endpoints voor Qweon toegankelijk, voor planners geweigerd, vier totalen onderling vergeleken                                                          |
| Busbeschikbaarheid na vrijgave                                                                  | Vrijgegeven busjes niet opnieuw selecteerbaar; server controleert dit eveneens                                                                                                      |
| Dubbele en gelijktijdige vrijgave/afmelding                                                     | Geen dubbele ritten of beladingmutatie                                                                                                                                              |
| Herimport na correctie en JSON-sleutelvolgorde                                                  | Zelfde bronidentiteit; geen duplicaten                                                                                                                                              |
| Stale voorstel en stale beheerformulier                                                         | 409; wijzigingen blijven behouden                                                                                                                                                   |
| Planner → gebruikersuitnodiging/admin                                                           | 403 vóór validatie; geen uitnodiging verstuurd                                                                                                                                      |
| Gewone wildcard-token van chauffeur → native manifestlijst                                      | 403                                                                                                                                                                                 |
| Browserdesktop                                                                                  | Import6, herimport, automatisch voorstel, vrijgave/readback, weggeometrie en busbeheer gecontroleerd; enkelvoudige navigatie, Escape/focusherstel en Developers-route gecontroleerd |
| Browser360px                                                                                    | Documentbreedte360, geen horizontale scroll; lijst, kaart, opdrachten en importdialoog visueel gecontroleerd                                                                        |
| Android arm64                                                                                   | Zelfstandig installeerbare debug-APK gebouwd, embedded JS en geen Metro nodig                                                                                                       |
| iOS                                                                                             | JavaScript-bundle en gerichte TypeScript-controle geslaagd; geen native Xcode-build op deze Linuxhost                                                                               |
| Legacyreferentie                                                                                | 108 regressietests geslaagd vóór laatste productwijzigingen; oude app niet actief                                                                                                   |

Logs en privétestgegevens staan onder `data/fleetbase/`, buiten Git. Tests gebruiken afzonderlijke fictieve acceptatieorganisaties. Bestaande hoofdgegevens zijn behouden. De lokale hoofdorganisatie bevat herkenbare testopdrachten en testbusjes.

## Hersteld tijdens review

Gebruikersbeheer was via een native endpoint bereikbaar voor planners; dit is rolgebonden afgeschermd. Ook gewone native chauffeurstokens worden begrensd. Beheerwijzigingen controleren een hashrevisie, zodat oude formulieren geen gewijzigde capaciteit terugzetten. De chauffeurskoppeling blijft bij buswijzigingen intact. Uitloggen werkt ook bij verlopen sessie of netwerkverlies. Oude opdrachten verdwijnen niet door een limiet op de laatste1.000 bedrijfsrecords: beide overzichten vragen de gekozen dag op. LDM is optioneel invulbaar voor opdrachten en busjes.

## Keuzes tijdens uitvoering

- Bestaande installatie op featurebranches behouden met bron- en databaseback-up; de samenhangende eigen build vervangt de losse bundlepatches. De onderliggende repositories hebben afzonderlijke historie en revisiepins.
- Het goedgekeurde productschermplan geldt als ontwerpafspraak. Een extra ontwerpronde zou de expliciete uitvoeringsopdracht onderbreken.
- Navigator gebruikt native Fleetbase User/Driver en een beperkte persoonlijke token via eigen login; geen ingebouwde organisatie-API-sleutel. Dit vraagt onderhoud van de korte eigen login-/manifestadapter.
- Opdrachten worden per plandatum opgevraagd; geschiedenis is bereikbaar door de datum te wijzigen. Er is geen apart scherm voor zoeken door alle historische dagen.
- Automatisch plannen betekent een controleerbaar voorstel. Vrijgeven blijft expliciet; begonnen ritten worden niet door een nieuwe import overschreven.

## Nog nodig voor klantoplevering

Een bereikbaar HTTPS-adres, bijbehorende runtime/CORS-/providerconfiguratie en een geschikte router/geocoder voor klantgebruik. De huidige publieke OSRM-referentieserver is geen beheerde productievoorziening.

Op een echte Android en iPhone: toegewezen rit openen, Google Maps starten, verbinding onderbreken, afmelden/herhalen en voortgang vergelijken met de planner. iOS vereist een Mac/Xcode en het eigen signing team; Android-productie een eigen signing key. Zie [Navigator](../mobile/navigator-app/QWEON.md). Deze toesteltests zijn op verzoek uitgesteld.

De oude native orders vóór de Qweon-importadapter zijn bewaard; zij verschijnen niet automatisch als nieuwe JSON-opdrachten. Een datamigratie voor echte bestaande klantorders moet hun bronreferenties en ritstatus respecteren.

## Ontwerpverfijning na feedback

De dubbele navigatie is vervangen door één balk van 60 px (mobiel 56 px), desktopnavigatie, een mobiel menu rechts en het aangeleverde Qweon-logo/favicon. De plandatum en berekenactie staan bij de planning. Geraadpleegd: de volledige RoboNuggets-designgids, relevante palette-/Mobbin-referenties en de Taste-redesign-skill; de concrete afspraken staan in [DESIGN.md](../DESIGN.md).

Menucontrole: native dialog met Escape en focusherstel; Opdrachten en Beheer behouden toegang tot de werkgegevens; Developers blijft beschikbaar voor Qweon. De laatste mobiele kaartcontrole toont 12 stopmarkeringen en een kaarthoogte van 744 px binnen een 360 × 800-viewport.

## Stopvolgorde, importselectie en huisstijl

De aangeleverde PNG vervangt het eigen logo en linkt naar Dagplanning. Desktop gebruikt directe navigatie in één balk; het hamburgermenu staat alleen op mobiel rechts. Algemene toelichting onder paginakoppen is verwijderd. Ophalen en afleveren hebben tekst, pictogram en aparte kleuren/vormen.

Busselectie staat in de JSON-voorvertoning. Zonder beschikbare selectie is importeren-en-plannen uitgeschakeld; vrijgegeven busjes zijn zichtbaar maar niet selecteerbaar. Stops in een voorstel zijn binnen hetzelfde busje verplaatsbaar. Gewijzigde routes gaan via een revisiecontrole en krijgen opnieuw berekende wegtrajecten en belading. Vrijgegeven ritten blijven beschermd.

Verificatie: 40 unittests (10 servercontroles voor handmatig verplaatsen, 3 voor directe voorvertoning en 3 voor gedeelde kaartlocaties); 55 bestaande API-controles; 21 aanvullende API-controles inclusief gelijktijdig aanpassen, tenant-/chauffeurgrenzen, verouderde vrijgave en stopvolgorde in Navigator. De bestaande rollen- en beheerregressies slagen eveneens. Node geeft bestaande module-typewaarschuwingen voor Ember/React Native; geen testfouten.

Visueel gecontroleerd: witte bovenbalk met origineel logo, bosgroen en Qweon-lime, gecentreerde stopnummers en grepen; Beheer zonder algemene uitlegregel. Op desktop en 360 × 800 blijven alle twaalf kaartnummers aanklikbaar nadat de kaart passend is ingezoomd. Gedeelde en nabijgelegen locaties bedekken elkaar niet. De documentbreedte blijft 360 px. Het logo brengt Beheer terug naar Dagplanning.

Toetsenbordverplaatsing is in de browser bevestigd, inclusief directe hernummering en opslag. Bij de muiscontrole ontbrak het drop-event. De laatste aanpassing behandelt dragenter/dragover/drop op het hele rittenpaneel. **Deze laatste muisaanpassing is nog niet bevestigd:** de ingebouwde browserverbinding viel tijdens de hercontrole weg. Touch op fysieke toestellen blijft onderdeel van de uitgestelde toesteltest. De twee tijdelijke hoofdorganisatie-opdrachten voor de sleeptest zijn na een privéback-up opgeruimd; de oorspronkelijke zes opdrachten en hun vrijgegeven rit zijn behouden.

## Inloggen, opdrachten en Developers

Inloggen en wachtwoordherstel hebben dezelfde witte Qweon-huisstijl als Planning. De bestaande Fleetbase-authenticatie blijft de basis. De browsercontrole heeft de formulieren, verplichte velden, herstelpagina en terugnavigatie gecontroleerd; er is geen herstelmail verstuurd en geen wachtwoord gewijzigd.

Opdrachten is een eigen vereenvoudigde Qweon-weergave. Ophalen en afleveren staan in afzonderlijke kolommen, naast het werkelijke busje en de chauffeur. Opdrachtdetails tonen de ophaal-/afleverstopnummers en openen de geselecteerde stop in de rit. Statusfilters, zoeken, Nederlandse datumselectie en detailnavigatie zijn gecontroleerd. De kalender gebruikt maandag als eerste dag en slaat ISO-datums zonder tijdzoneverschuiving op. Buskoppen hebben geen decoratieve bolletjes; pickup/delivery-labels staan rechtsonder in de stoprij.

Developers heeft een eigen compact overzicht, met de bestaande Fleetbase-adminschermen en API erachter. De meetstrook gebruikt echte opgeslagen API-verzoeken; de activiteit verwijst naar echte gebeurtenissen en API-logboeken. De periodekeuze en vernieuwen werken. Geen verzoeken betekent geen gemeten foutpercentage/responstijd; geen ingestelde webhooks betekent geen verzendresultaten. Dit is geen health-monitor voor alle interne planningsdiensten.

De DeveloperMetricsController ontbrak in de rolbeveiliging. Dit is hersteld en eerst als falende acceptatiecontrole aangetoond. Daarna slagen 18 controles: zeven native meetendpoints geven 200 voor Qweon en 403 voor planners; vier samengestelde cijfers komen overeen met hun brontotalen. Een onafhankelijke leescontrole in MySQL bevestigt voor Qweon Transport dezelfde 30 API-verzoeken en 86 gebeurtenissen als het scherm. De volledige planningketen is opnieuw gecontroleerd: 55 API-controles geslaagd. De unitsuite bevat nu 48 geslaagde controles, inclusief datumgrenzen, opdracht-/manifestkoppeling en ontbrekende meetgegevens.

De browsercontrole bevestigt echte log- en gebeurtenisdetails, een native webhookformulier, de Developer-overzichtsweergave, opdrachtlijst en login op desktop en/of 360 pixels. De mobiele overzichten hebben een documentbreedte van 360 pixels zonder horizontale scroll. Native dialogen gebruiken de lichte theme-service; API-inhoud behoudt de oorspronkelijke taal. De gedeelde Fleetbase ember-ui-tabel heeft een vastgelegde pnpm-patch voor Nederlandse lege tekst en het weglaten van paginering zonder records; de native tabelbediening blijft behouden.

Niet afgetekend: externe webhookbezorging, elke afzonderlijke native Developer-bewerking en realtimekanaal, en de al eerder uitgestelde fysieke toesteltests. Er is tijdens deze visuele controle geen API-sleutel aangemaakt of webhook ingeschakeld.

## Plandienst lokaal (taak 5)

Eigen routering draait lokaal in `deployment/dev/compose.yaml` onder profiel `routing`, los van `npm run dev:db` (dat start alleen Postgres). `npm run dev:routing:prepare` downloadt het Geofabrik-extract naar `data/osrm/` (buiten Git), controleert de md5 en draait `osrm-extract -p /opt/car.lua`, `osrm-partition` en `osrm-customize`. Het script is idempotent: een tweede run slaat download en alle drie OSRM-stappen over. `npm run dev:routing` start OSRM (MLD) op `127.0.0.1:5001` en VROOM op `127.0.0.1:3301`, allebei met healthcheck en `restart: unless-stopped`. VROOM gebruikt de lokale OSRM via `deployment/dev/vroom/config.yml` (router `osrm`, host `osrm`). Maandelijks verversen: prepare opnieuw draaien en daarna `osrm` herstarten. Productie gebruikt heel Nederland plus de grensregio's; dat samenvoegen (osmium) is nog niet geautomatiseerd of getest.

| Onderdeel    | Waarde                                                                                                                                                   |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Extract      | Geofabrik `europe/netherlands/utrecht`, bestand `utrecht-260923.osm.pbf` (extractdatum 2026-09-23), md5 `d43bdfc3699eaa35755cc13cdab20fcd` gecontroleerd |
| OSRM-image   | `ghcr.io/project-osrm/osrm-backend@sha256:729461bcc9ae9e6aafa92c0f93db9b060a32e85d5e72092c01ae4a4a9f1eb564` (v6.0.0)                                     |
| VROOM-image  | `ghcr.io/vroom-project/vroom-docker@sha256:247d5683d6745c755d718a156d16b16aac80baccc276a003a68b986c13883b08` (v1.15.0)                                   |
| Healthchecks | osrm `healthy` (`/nearest`), vroom `healthy` (`/health`); `--wait` gaf beide healthy na ~12 s                                                            |

Meting op 24 september 2026 met één echte berekening. De fixture is `deployment/dev/fixtures/utrecht-40x10.json`: 40 pickup/delivery-zendingen verspreid over de provincie Utrecht (o.a. Utrecht, Amersfoort, Zeist, Nieuwegein, Veenendaal en Houten). Er zijn 10 busjes met capaciteit 12, vertrek en terugkeer bij Lage Weide in Utrecht, en werktijden van 07:00 tot 18:00. Alle stops hebben tijdvensters en 5 minuten servicetijd. Het verzoek ging via `node scripts/osrm-vroom-bench.mjs` direct naar de lokale VROOM, die de afstandsmatrix bij de lokale OSRM ophaalt.

| Meting                                                         | Resultaat                                                                                    |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Wandkloktijd (HTTP-verzoek tot antwoord)                       | 148 ms                                                                                       |
| VROOM `computing_times`                                        | loading 23 ms (inclusief OSRM-matrix), solving 90 ms, routing 0 ms (geen geometrie gevraagd) |
| Niet ingeplande opdrachten                                     | 0 (5 van de 10 busjes ingezet, totale rijtijd 60 631 s)                                      |
| Geheugen (`docker stats --no-stream`, direct na de berekening) | osrm 62,5 MiB, vroom 68,8 MiB                                                                |

Via de plandienst zelf (`services/qweon-planner`, `OSRM_URL=http://127.0.0.1:5001`, `VROOM_URL=http://127.0.0.1:3301`) met dezelfde 40 zendingen en 10 busjes als `POST /plan`, alleen gewicht, zonder tijdvensters (die kent `/plan` nog niet; komt met taak 7): status 200, 196,6 ms in de dienst en 228 ms gemeten bij de aanroeper, inclusief OSRM-matrix, VROOM, controle van het antwoord en weggeometrie per rit. 80 stops, 0 niet ingepland, geometrie aanwezig. `POST /resolve` voor "Oudegracht 40, Utrecht" via de echte PDOK: gevonden in 130 ms. De logregels bevatten alleen methode, route, status en duur.

Niet gemeten: heel Nederland met grensregio's, herhaalde runs en belasting.
