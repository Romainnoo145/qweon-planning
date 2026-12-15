# End-to-end tests

De hoofdstroom van Qweon tegen een echte stack, in een echte browser (Playwright, Chromium).

## Wat wordt getest

- `tests/hoofdstroom.spec.ts` doorloopt de hele stroom:
  1. Platformbeheer maakt een organisatie.
  2. De beheerder activeert zijn account via de mail en richt het adresboek, de busjes en een chauffeur met app-toegang in.
  3. De planner importeert JSON en corrigeert een afgekeurd adres.
  4. De planner berekent een voorstel, verschuift een stop, kiest de chauffeur en geeft vrij.
  5. De chauffeur meldt via de chauffeurs-API stops af, waarbij dubbel afmelden hetzelfde resultaat geeft.
  6. De planner ziet de voortgang.
- `tests/toegang.spec.ts` bewaakt de toegangsregels tegen de draaiende API:
  - elke niet-openbare route uit `apps/api/access-policy-manifest.json` geeft 401 zonder sessie;
  - de rollen zijn gescheiden;
  - organisatie B krijgt 404 op gegevens van organisatie A.

De chauffeursapp zelf (React Native) draait niet in een browser. Het chauffeursdeel loopt daarom via de API; de app heeft eigen tests in `apps/driver` en wordt op echte telefoons getest in taak 18.

## Lokaal draaien

```bash
npm run dev:db          # Postgres
npm run dev:routing     # OSRM en VROOM (eenmalig eerst: npm run dev:routing:prepare)
npm run test:e2e
```

`test:e2e` doet het volgende (`support/stack.mjs`):

1. Maakt een verse database `qweon_e2e`. De dev-database blijft ongemoeid; het script weigert elke database waarvan de naam niet op `_e2e` eindigt.
2. Draait de migraties.
3. Start API, plandienst, web en een SMTP-vanger op eigen poorten (8200, 3200, 5280, 2525).
4. Draait Playwright.
5. Stopt alles weer, ook als een test faalt.

Er is geen internet nodig: de coördinaten staan in de testgegevens en het adres dat gecorrigeerd moet worden is buitenlands. Zo'n adres weigert de plandienst zelf, zonder PDOK te vragen.

Bij een fout staan schermafdruk en trace in `test-results/e2e/`. Bekijk ze met `npx playwright show-trace <pad>/trace.zip`.

## In CI

`.github/workflows/ci.yml` bevat twee jobs:

- `checks`: licenties, opmaak, lint, typecheck, unit-tests, API met Postgres, migratiecontrole en geheimenscan.
- `e2e`: deze tests, met het OSRM-extract per maand gecachet.

Faalt de e2e, dan staat het Playwright-rapport 14 dagen als artefact bij de run.
