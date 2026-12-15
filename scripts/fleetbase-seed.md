# Lokale Fleetbase-fixtures

`fleetbase-seed.mjs` gebruikt de normale publieke API van **FleetOps v0.6.68**. Het script is voorbereid en **niet uitgevoerd**. De organisatie, beheerder en API-key worden door de bestaande bootstrap aangemaakt.

## Inhoud

- Twee chauffeurs zonder e-mail, telefoon, wachtwoord of geregistreerd apparaat.
- Twee gekoppelde busjes met gewichtscapaciteit 1200 / 950 kg.
- Twaalf klantcontacten en twaalf plaatsen uit `legacy/src/domain/demo.ts`.
- Twee echte multi-waypointorders van zes gemengde ophaal-/afleverstops, elk met drie payload-items op de juiste bestemming.
- Status `created`, `dispatch: false`, geen vervoerder/servicequote, betaling of verzending.
- QR- en PDF417-labels laat de gewone Fleetbase-modelcreatie genereren, voor orders én items.

De bestaande Nederlandse adressen heten uitdrukkelijk **Demopunt**. Hun coördinaten zijn handmatig gekozen fixturepunten, geen geverifieerde geocodes of operationele afleveradressen. Het script geocodeert ze niet opnieuw. Avatarrelaties zijn gevuld met de klantnamen; zonder geüploade foto's gebruikt Fleetbase zijn eigen placeholders.

Laadmeters worden opgeslagen als `vehicle.meta.capacity_load_meters` en `entity.meta.load_meters`. Dit activeert **geen** native laadmeterrestrictie of resterende-capaciteitsberekening. Het gewicht gebruikt de echte velden `payload_capacity`, `weight` en `weight_unit`.

## Uitvoering na lokale bootstrap

Vereisten: Node 24+, lokale API op loopback, bestaande `transport`-orderconfiguratie en een gewone Fleetbase API-key voor de bedoelde organisatie. De `/v1/orders`-validator accepteert `api_credential`; dit script gebruikt daarvoor een afzonderlijke live API-key.

Zonder argumenten toont het script alleen het plan en doet het geen API-aanroepen:

```sh
node scripts/fleetbase-seed.mjs
```

Lever de key via een bestaand privébestand aan; het script schrijft of print de key niet. Stel het juiste lokale adres in op basis van de bootstrap, bijvoorbeeld:

```sh
export FLEETBASE_API_URL=http://127.0.0.1:8000/v1/
export FLEETBASE_API_TOKEN_FILE=/pad/naar/bestaand-prive-keybestand
node scripts/fleetbase-seed.mjs --apply
```

`FLEETBASE_API_TOKEN` is een alternatief voor `FLEETBASE_API_TOKEN_FILE`; gebruik nooit beide. Plaats geen token letterlijk in een shellcommando. Externe hosts en HTTP-redirects worden geweigerd.

Alleen opnieuw lezen en controleren:

```sh
node scripts/fleetbase-seed.mjs --verify
```

`--verify` doet alleen GET-aanroepen. De controle leest de opgeslagen orders terug en toetst het aantal stops, stoptypes, klantrelaties, entitybestemmingen, gewichten, laadmetermetadata, PNG-labels en `created` / niet gedispatcht.

## Herhalen en gedeeltelijke fouten

Het lokale `data/fleetbase/seed-state.json` onthoudt alleen resource-IDs, het API-adres en een SHA-256-keyvingerafdruk; geen key of API-responses. Bewaar dit journaal buiten versiebeheer. Bij een volgende `--apply` worden bekende resources gelezen en hergebruikt. Er worden geen bestaande resources verwijderd of overschreven.

Een POST wordt vooraf als `pending` vastgelegd. Na een timeout, crash of onverwachte response stopt een volgende uitvoering bij deze stap; een POST wordt niet blind herhaald. Controleer de lokale API/database op het genoemde `internal_id` (plaatsen: fixture-naam en eigenaar), en herstel pas daarna het betreffende journaalrecord. Verwijder een achtergebleven `.lock` alleen nadat is vastgesteld dat er geen seedproces meer draait.

Dit is geen database-transactie: na een fout blijven eerder aangemaakte fixture-records bestaan. De normale create-flow kan bovendien asynchrone verwerking starten. `FinalizeApiOrderCreation` roept ook bij `dispatch: false` de driver-assigned-event en voorlopige routeberekening aan. De nieuw aangemaakte chauffeurs hebben geen berichtkanalen. Houd de lokale mailtransportlog en de nieuwe organisatie zonder externe webhooks/service-integraties; er worden geen notificatie- of dispatch-endpoints aangeroepen.

## Gecontroleerd broncontract

Alle verwijzingen hieronder zijn naar de officiële release-tag `v0.6.68`:

- [Publieke routes](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/routes.php): `/v1/drivers`, `/v1/vehicles`, `/v1/contacts`, `/v1/places`, `/v1/orders`, `/v1/order-configs`.
- [CreateDriverRequest](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Http/Requests/CreateDriverRequest.php): naam verplicht, e-mail/telefoon optioneel. [VehicleController](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Http/Controllers/Api/v1/VehicleController.php): `driver` via openbaar ID bij creatie.
- [PlaceController](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Http/Controllers/Api/v1/PlaceController.php): expliciete adresvelden met coördinaten en `owner` via contact-ID. [CreateContactRequest](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Http/Requests/CreateContactRequest.php): `name` en `type` verplicht.
- [OrderController](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Http/Controllers/Api/v1/OrderController.php): valideert orderconfiguratie, maakt payload, waypoints, entities en order; `dispatch` bepaalt de dispatchstap.
- [Payload::setWaypoints](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Models/Payload.php#L401): `id` is het openbare plaats-ID; `customer_id` is het openbare contact-ID; `customer_type: fleetops:contact`; `type` is pickup/dropoff.
- [Payload::setEntities](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Models/Payload.php#L252) en [findDestinationFromKey](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Models/Payload.php#L1094): `destination` kan het openbare plaats-ID zijn. Geen geraden interne UUIDs nodig.
- [HasTrackingNumber](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Traits/HasTrackingNumber.php) en [TrackingNumber::insertGetUuid](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Models/TrackingNumber.php#L255): normale modelcreatie genereert labels. [TrackingNumber-resource](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Http/Resources/v1/TrackingNumber.php) publiceert de PNG-data.
- [FinalizeApiOrderCreation](https://github.com/fleetbase/fleetops/blob/v0.6.68/server/src/Jobs/FinalizeApiOrderCreation.php): asynchrone bijwerkingen blijven onderdeel van de echte applicatieflow.

De API-aanroepen en database-uitkomsten zijn nog niet runtime getest. Een syntaxiscontrole alleen bewijst niet dat de lokale instantie gereed of compatibel is.
