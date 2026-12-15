# Bijlage bij de verwerkersovereenkomst (SJABLOON)

> **Sjabloon voor een jurist, geen contracttekst.** Deze bijlage beschrijft feitelijk wat Qweon verwerkt en hoe het beveiligd is, zodat de jurist de verwerkersovereenkomst kan opstellen. Velden tussen [haken] vult de eigenaar in. Bron: `COMPLIANCE.md` (verwerkingsregister) en de code op het vermelde commit.

## 1. Partijen en rollen

- Verwerkingsverantwoordelijke: [klant, transportbedrijf].
- Verwerker: [bedrijfsnaam Qweon].
- Qweon verwerkt alleen op instructie van de klant en voor het doel "planning en uitvoering van transportritten".

## 2. Categorieën betrokkenen en gegevens

| Betrokkenen                                     | Gegevens                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------- |
| Medewerkers van de klant (planners, beheerders) | naam, e-mailadres, rol, inloggegevens (wachtwoord alleen als bcrypt-hash) |
| Chauffeurs                                      | naam, e-mailadres, telefoonnummer, tijdstip van afmelden per stop         |
| Afzenders en ontvangers                         | naam, adres, coördinaten, opmerking bij de opdracht                       |

Er worden geen bijzondere persoonsgegevens (art. 9 AVG) verwerkt. De opmerking bij een opdracht is vrije tekst: de klant zet daar geen bijzondere gegevens in.

## 3. Subverwerkers

| Partij          | Doel                                     | Locatie   | Overeenkomst    |
| --------------- | ---------------------------------------- | --------- | --------------- |
| [hosting]       | Servers, database, back-ups              | [EU]      | [ja/datum]      |
| [back-upopslag] | Versleutelde back-ups buiten de server   | [EU]      | [ja/datum]      |
| [maildienst]    | Uitnodigingen en wachtwoordherstel       | [EU]      | [ja/datum]      |
| OpenFreeMap     | Kaarttegels (IP-adres van de gebruiker)  | [nagaan]  | [nagaan]        |
| PDOK (Kadaster) | Adres omzetten naar locatie (geen namen) | Nederland | Openbare dienst |

Qweon meldt een nieuwe subverwerker [30] dagen vooraf. De klant kan bezwaar maken.

## 4. Beveiligingsmaatregelen (art. 32 AVG)

Stand bij commit [hash]; aantoonbaar in code en tests.

- **Scheiding per klant:** iedere tabel heeft een `organisation_id`. De toegang wordt in de database-laag gecontroleerd, niet alleen in de interface. Een geautomatiseerde test controleert dat klant B de gegevens van klant A niet kan zien of wijzigen (e2e `toegang.spec.ts`, pytest `test_scoping`).
- **Standaard dicht:** iedere API-route heeft een expliciete toegangsregel, en een route zonder regel laat de tests falen (`access-policy-manifest.json`). Rollen: platformbeheer, klantbeheerder, planner, chauffeur.
- **Inloggen:**
  - wachtwoorden als bcrypt-hash;
  - sessiecookie `HttpOnly`, `Secure` en `SameSite=Strict`, met een extra header tegen CSRF;
  - begrensd aantal inlogpogingen per e-mailadres en per IP-adres;
  - eenmalige links voor uitnodiging en wachtwoordherstel, met een korte geldigheid;
  - de chauffeursapp bewaart het token in de beveiligde opslag van het toestel.
- **Transport:** alleen HTTPS (TLS) buiten de ontwikkelomgeving. De app weigert een API-adres zonder https.
- **Opslag:** back-ups versleuteld met AES-256 (restic), minstens één kopie buiten de server.
- **Logs:** zonder e-mailadressen, namen, adressen, IP-adressen, wachtwoorden of tokens; bewaard 30 dagen.
- **Bewaartermijnen:** verlopen inloggegevens worden na 30 dagen automatisch verwijderd. Voor opdrachten en ritten: [besluit P-04].
- **Herstel:** dagelijkse back-up, herstel geoefend en gemeten (runbook, oefenlog).
- **Ontwikkeling:**
  - verplichte controles bij iedere wijziging: tests, toegangstest, licentiescan en geheimenscan;
  - afhankelijkheden vastgezet;
  - geen code met een AGPL- of GPL-licentie.

## 5. Datalekken

Qweon meldt een (vermoedelijk) datalek zonder onredelijke vertraging aan de klant, uiterlijk [24] uur na ontdekking. De melding bevat wat bekend is: aard, betrokken categorieën, aantallen bij benadering, gevolgen en genomen maatregelen. Qweon houdt een register bij van alle incidenten (`docs/privacy/datalekregister.md`).

## 6. Einde van de overeenkomst

Qweon levert op verzoek een export van alle gegevens van de klant (JSON). Daarna verwijdert Qweon de gegevens binnen [30] dagen. Back-ups verlopen volgens het bewaarbeleid (maximaal 12 maanden) en worden niet eerder teruggezet. [Technisch nog te bouwen: P-03.]
