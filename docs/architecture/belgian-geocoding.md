# Belgische adrescontrole

De plandienst gebruikt voor `countryCode=BE` BOSA BeSt Address v2 en voor NL PDOK. Een ontbrekend land blijft NL. BeSt levert adreslocaties; routes komen van de eigen OSRM/VROOM-diensten.

Contract gecontroleerd op 8 oktober 2026: [officiële handleiding](https://opendata.bosa.be/download/best/bestinabox/best-webapi-user-guide.pdf). Publiek endpoint: `https://best.pr.fedservices.be/api/opendata/best/v1/belgianAddress/v2/addresses`. Parameters: `streetName`, `houseNumber`, `postCode`, eventueel `boxNumber`, `embed=true`, `status=current`. Geen fuzzy zoeken. De respons bevat `items`, met `hasStreetName.name`, `hasMunicipality.name`, `hasPostalInfo.postCode` en `addressPosition.wgs84.{lat,long}`. Qweon zet `long` om naar `lng`.

Live gecontroleerd: Koningin Maria Hendrikaplein 1, 9000 Gent; Boulevard Simon Bolivar 30, 1000 Brussel; Rue de Fer 42, 5000 Namur. Alle drie leverden precies één actueel adres met WGS84 op. Het adres Boulevard Ernest Solvay 79 uit de handleiding gaf geen resultaten. De Gent-respons staat als openbare testfixture in `services/qweon-planner/tests/fixtures/best/valid.json`.

Alle ingevoerde adresdelen moeten exact overeenkomen, afgezien van hoofdletters, accenten, spaties en leestekens. Meertalige naamvelden worden gecontroleerd. Huisnummertoevoeging en busnummer blijven onderscheiden. Meerdere verschillende adres-IDs, ontbrekende coördinaten en paginering vereisen correctie. Timeout: tien seconden; provideruitval levert 503, ongeldige respons 502. Handmatige coördinaten blijven mogelijk. Nieuwe cachesleutels bevatten land en providerversie. Alleen NL kan oude cache-items lezen.

Bronvermelding: BeSt Address, FOD BOSA, met adresgegevens van het Vlaamse, Waalse en Brusselse Hoofdstedelijke Gewest; CC BY 4.0 volgens de handleiding. De publieke dienst heeft geen beschikbaarheidsgarantie. Deterministische tests gebruiken opgeslagen responsen; live probes zijn afzonderlijk bewijs.
