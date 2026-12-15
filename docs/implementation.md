# Qweon — legacy-implementatie (historisch)

Dit document beschrijft de gearchiveerde React/SQLite-app. Voor de actieve Fleetbase-versie zie [acceptatie](acceptatie.md) en [installatie](../deployment/fleetbase/README.md).

De opdracht is tijdens de bouw uitgebreid van een frontenddemo naar een werkend product. De applicatie gebruikt echte routeberekening en gedeelde serveropslag. De fictieve voorbeeldopdrachten zijn uitsluitend invoervoorbeelden.

## Architectuur

- React, TypeScript en Vite voor planner, import, busjesbeheer en mobiele chauffeur.
- Een Node.js 24 API met SQLite voor opdrachten, voertuigen, routes, afmeldingen, plannersessies, ritlinks en geocache.
- `server/optimizer.ts` is de vervangbare routeberekening: Nominatim voor ontbrekende coördinaten, OSRM voor reistijden en wegtrajecten, VROOM voor shipments met tweedimensionale capaciteit.
- Gewicht gebruikt gehele kg; laadmeters gebruiken honderdsten. Zowel de optimizeradapter als de opslag controleren de uitkomst op samenhang, volgorde en capaciteit.
- Planner en chauffeurs delen revisies. Afmelden is idempotent en alleen toegestaan voor de eerstvolgende stop. Iedere ritlink is beperkt tot één voertuig en vervalt bij een nieuwe planning.
- Geopende bewerkvensters behouden hun oorspronkelijke revisie. Een gelijktijdige wijziging leidt tot een foutmelding in plaats van overschrijven.

## Interface

Een Fleetbase-gebaseerde console met donkerblauwe navigatie, blauwe acties, Inter, een grote lichte MapLibre-kaart en het ritpaneel rechts. De visuele regels en bronverwijzingen staan in DESIGN.md. De lijst en kaart delen stopselectie. Ophalen en afleveren hebben eigen vorm, icoon en tekst. De planner ziet capaciteit na de geselecteerde stop; de chauffeur ziet actuele belading en apart de geplande capaciteit. Adrescorrecties wissen oude coördinaten. Navigatie volgt de berekende locatie.

Mobiel toont Route/Kaart, de volgende stop, Google Maps-navigatie, afmelden en een uitklapbare volledige stoplijst. De lijst werkt bij een kaartstoring. Gegevens worden niet uitsluitend in een browser bewaard; verversen en een tweede apparaat gebruiken dezelfde backend.

## Verificatie

Unit-/integratietests staan bij domein, API en optimizer. Browsertests gebruiken een aparte database, echte VROOM/OSRM-berekeningen en desktop/360px mobiele schermen. Zij controleren import, correctie, niet-passende opdrachten, voertuigbeheer, voortgang, gedeelde links, navigatiecoördinaten en conflicten bij gelijktijdige wijzigingen.

## Operationele grens

De lokale omgeving draait en kan echte opdrachten verwerken. Publieke hosting, HTTPS, een plannerwachtwoord, databaseback-ups en eigen/beheerde route- en geocodeproviders moeten voor operationele uitrol worden ingericht. De eerste versie ondersteunt maximaal 40 opdrachten en 10 busjes, één werkplek en geen live verkeer, tijdvensters, laadduur, 3D-belading of offline afmelding. Zie README.md voor starten en configuratie.
