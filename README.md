# Qweon Planning

> **Overstap in uitvoering.** Qweon wordt eigen code zonder Fleetbase (zie [docs/masterprompt.md](docs/masterprompt.md)). De nieuwe stack staat in `apps/`; de Fleetbase-versie hieronder blijft werken tot de overstap klaar is.
>
> ```sh
> npm install              # npm 11 of nieuwer; npm 10.9 crasht op deze workspace
> npm run api:setup        # Python 3.12-omgeving voor apps/api
> npm run dev:web          # http://localhost:5180
> npm run dev:api          # http://localhost:8100/health
> npm test                 # alle tests: planner, oude Qweon-code, licentiebeleid, web, API
> npm run typecheck && npm run lint && npm run format:check
> npm run license-check    # faalt op AGPL/GPL/SSPL en onbekende licenties in productie-afhankelijkheden
> ```

Nederlandse transportplanning voor een klein wagenpark, gebouwd op Fleetbase Console 0.7.63/FleetOps 0.6.68. Eén bovenbalk met menu, Qweon-logo en JSON-import. Het zijmenu geeft toegang tot **Dagplanning, Opdrachten, Beheer** en **Developers** (alleen Qweon).

JSON importeren → adressen overnemen/opzoeken → automatisch routevoorstel → controleren en vrijgeven → uitvoeren in de officiële Navigator-app met Qweon-integratie. Gewicht is verplicht; volume en laadmeters zijn afzonderlijke optionele beperkingen. De solver controleert iedere laad-/losstop. Er is geen demoplanner of tweede orderdatabase.

```sh
npm run build:ui    # Node 22 voor Ember; QWEON_EMBER_NODE kan dit pad aanpassen
npm start          # Node 24, Docker Compose; http://localhost:5175/planning
npm test
npm run test:integration  # vereist de lokale acceptatieaccounts, zie handleiding
```

- `fleetbase/packages/qweon-planning/`: eigen Ember-extension en Laravel API, op bestaande native modellen.
- `services/qweon-planner/`: berekening met VROOM, OSRM en geocodering; geen operationele opslag.
- `mobile/navigator-app/`: gepinde officiële React Native-app, korte Nederlandse chauffeurflow en persoonlijke tokens.
- `deployment/fleetbase/`: lokale installatie; [handleiding](deployment/fleetbase/README.md).
- `legacy/`: eerdere app als referentie, niet gestart op 5175.
- `data/`: privéconfiguratie, builds en controlebewijs; buiten Git.

[Acceptatie en resterende opleverpunten](docs/acceptatie.md). Localhost is ontwikkeling. Een bereikbare HTTPS-installatie en praktijktests op echte Android- en iPhone-toestellen zijn nodig voor klantoplevering.

De bronrepositories hebben afzonderlijke Git-historie; `deployment/versions.json` legt de revisies vast. Oorspronkelijke AGPL-licenties en bronvermeldingen blijven behouden.

## Licentie

Qweon is open source onder de [MIT-licentie](LICENSE). Je mag de code gebruiken, aanpassen, doorverkopen en opnemen in eigen (ook gesloten) producten, zolang de copyrightvermelding en de licentietekst erbij blijven. De software wordt geleverd zoals hij is, zonder garantie. De licentie geeft geen rechten op de naam en het logo Qweon.

Overgenomen code van derden staat met licentie en bron in [NOTICE](NOTICE); de Apache-2.0-tekst staat in [LICENSES/Apache-2.0.txt](LICENSES/Apache-2.0.txt). Fleetbase, FleetOps en de Navigator-app (AGPL-3.0) zitten niet in deze repository: `scripts/fleetbase*.mjs` en `deployment/fleetbase/` gaan uit van een aparte checkout.
