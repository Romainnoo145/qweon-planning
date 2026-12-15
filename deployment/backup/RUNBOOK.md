# Runbook: back-ups, herstel en bewaking

Dit runbook hoort bij taak 15. Het is geschreven voor degene die om 3 uur 's nachts moet herstellen: voer de stappen in volgorde uit.

Hosting (D1) en domein zijn nog niet gekozen. Stappen die daarvan afhangen staan tussen [haken] en worden ingevuld bij taak 14/17.

## Wat er beschermd wordt

- **Waar het om gaat:** de Postgres-database `qweon`, met organisaties, gebruikers, sessies, busjes, chauffeurs, adresboek, opdrachten, voorstellen en ritten. Alle gebruikersgegevens staan hierin. Qweon slaat geen bestanden van gebruikers op.
- **Wat niet in de back-up hoeft:**
  - de adrescache van de plandienst en de OSRM-kaartdata. Die worden opnieuw opgebouwd (`npm run dev:routing:prepare`, PDOK);
  - logbestanden;
  - geheimen. Die staan in de omgevingsbestanden op de server en in de wachtwoordkluis, niet in de back-up.

## Doelen

|                                         | Doel                          | Gemeten (28-09-2026)                                                                                |
| --------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------- |
| **RPO** (hoeveel verlies is acceptabel) | 24 uur: één back-up per nacht | nvt                                                                                                 |
| **RTO** (hoe snel weer in de lucht)     | 1 uur                         | herstel 1 s, hele oefening 15 s bij een testdatabase van 140 kB (RUNTIME, `qweon-restore-drill.sh`) |

Bij 50 klanten met elk 100 opdrachten per dag groeit de database met ongeveer 20 MB per jaar. De hersteltijd blijft dan ruim onder een minuut; de rest van het uur is omzetten en controleren.

Wil een klant minder dan 24 uur verlies riskeren, dan is continue archivering (PITR met WAL-G of pgBackRest) de volgende stap. Die is nu niet ingericht.

## Hoe het werkt

- `qweon-backup.sh` draait elke nacht om 02:30 via de systemd-timer. Het script:
  1. maakt een consistente `pg_dump` in custom-formaat;
  2. controleert of die leesbaar en volledig is (inclusief `alembic_version`);
  3. zet hem versleuteld in een restic-repository;
  4. ruimt oude back-ups op volgens het bewaarbeleid;
  5. leest 5% van de gegevens terug ter controle.
- **Bewaren:** 14 dagelijkse, 8 wekelijkse en 12 maandelijkse back-ups.
- **Versleuteling:** restic versleutelt met AES-256. Zonder het repositorywachtwoord is een back-up onbruikbaar. Bewaar dat wachtwoord daarom ook buiten de server: in de wachtwoordkluis, en op papier bij de eigenaar.
- **3-2-1:** minstens één repository buiten de productieserver, bij een andere aanbieder of een ander account. Bijvoorbeeld een S3-bucket met versiebeheer en objectvergrendeling. [Keuze bij D1.]
- **Bij een fout:** `qweon-backup-failed@` stuurt een melding naar `QWEON_ALERT_WEBHOOK`.

## Installatie op de server [bij taak 14/17]

```bash
sudo install -d -m 700 /etc/qweon /var/cache/restic
sudo install -m 600 /dev/null /etc/qweon/backup.env      # vullen, zie hieronder
sudo install -m 600 /dev/null /etc/qweon/restic-password # 32+ willekeurige tekens, ook in de kluis
sudo cp deployment/backup/systemd/*.service deployment/backup/systemd/*.timer /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now qweon-backup.timer qweon-retention.timer
sudo systemctl start qweon-backup.service && journalctl -u qweon-backup.service -n 20
```

Voorbeeld van `/etc/qweon/backup.env` (zonder echte waarden):

```
RESTIC_REPOSITORY=s3:https://<endpoint>/<bucket>/qweon
RESTIC_PASSWORD_FILE=/etc/qweon/restic-password
AWS_ACCESS_KEY_ID=<sleutel met alleen schrijf- en leesrecht op deze bucket>
AWS_SECRET_ACCESS_KEY=<geheim>
QWEON_DB_CONTAINER=<naam van de Postgres-container>
QWEON_DB_NAME=qweon
QWEON_ALERT_WEBHOOK=<webhook voor meldingen>
QWEON_API_CONTAINER=<naam van de API-container, voor de dagelijkse opruiming>
```

`qweon-retention.timer` ruimt elke nacht om 03:30 verlopen sessies, gebruikte linktokens en oude inlogtellers op (ouder dan 30 dagen; zie `COMPLIANCE.md`). Controleer het resultaat met `journalctl -u qweon-retention.service -n 5`: de laatste regel is `retention_purged` met de aantallen.

## Controleren of de back-ups lopen

```bash
systemctl list-timers qweon-backup.timer          # volgende run
journalctl -u qweon-backup.service -n 20          # laatste regel: "backup_succeeded" met bytes en seconden
restic snapshots --compact                        # met RESTIC_* uit backup.env
```

Een back-up die 26 uur oud is, is een incident. De bewaking (zie onder) moet daarop melden.

## Herstellen na een incident

1. **Stop de schade.** Zet de API in onderhoud: stop de API-container, zodat er niets meer schrijft. De web-app toont dan een foutmelding. Chauffeurs kunnen blijven afmelden: de app bewaart afmeldingen op het toestel en verstuurt ze later.
2. **Kies het herstelpunt.** `restic snapshots` toont de lijst. Neem de laatste back-up van vóór het incident.
3. **Herstel naar een aparte database.** Nooit over de live database; het script weigert dat.
   ```bash
   deployment/backup/qweon-restore.sh qweon_herstel_$(date +%Y%m%d) <snapshot-id|latest>
   ```
   De laatste regel moet `restore_succeeded` zijn, met de gemeten seconden.
4. **Controleer de herstelde database.**
   - Klopt de migratieversie? `SELECT version_num FROM alembic_version;`
   - Zijn de aantallen per tabel logisch?
   - Staan de opdrachten van de laatste dag vóór het herstelpunt erin?
5. **Zet de API om.** Wijzig `DATABASE_URL` naar de herstelde database en start de API.
   - `npm run api:check` (alembic check) moet schoon zijn.
   - Log in als testgebruiker en open Dagplanning.
6. **Bewaar de oude database** minstens 30 dagen onder een andere naam, voor onderzoek. Pas daarna verwijderen.
7. **Laat klanten weten** wat er tussen het herstelpunt en het incident verloren is: opdrachten opnieuw importeren, ritten opnieuw vrijgeven.

## Hersteloefening (elk kwartaal, verplicht)

```bash
deployment/backup/qweon-restore-drill.sh
```

De oefening werkt als volgt:

1. De live database wordt gekopieerd naar een oefendatabase.
2. In de oefendatabase komt een herkenbare rij, daarna wordt er een back-up van gemaakt.
3. Na de back-up komt er een tweede rij bij.
4. De back-up wordt hersteld naar een aparte database.

Daarna wordt gecontroleerd:

- de eerste rij is terug;
- de tweede rij ontbreekt;
- de aantallen per tabel en de migratieversie zijn gelijk.

De laatste regel is een JSON-regel met `"ok":true` en `restore_seconds`. Zet de datum en de gemeten tijd in de tabel hieronder. De oefendatabases en de oefenback-ups worden daarna opgeruimd.

| Datum                         | Omgeving                                                | ok  | Hersteltijd         | Door        |
| ----------------------------- | ------------------------------------------------------- | --- | ------------------- | ----------- |
| 28-09-2026                    | laptop, dev-database (140 kB), lokale restic-repository | ja  | 1 s (oefening 15 s) | Claude Code |
| [eerste kwartaal na livegang] | productie                                               |     |                     |             |

## Bewaking [aanbieder bij taak 14/17]

| Wat                                | Hoe                                                                                                      | Melden bij                                 |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| API bereikbaar en database in orde | `GET /health`: 200 met `{"status":"ok","database":"ok"}`, anders 503. Controle van buitenaf elke minuut. | 2 keer achter elkaar niet 200              |
| Web bereikbaar                     | `GET /`: 200                                                                                             | 2 keer achter elkaar niet 200              |
| Plandienst bereikbaar              | intern `GET :3100/health`                                                                                | niet 200                                   |
| Back-up gelukt                     | `backup_succeeded` in de journal, of de leeftijd van de laatste snapshot                                 | ouder dan 26 uur, of `qweon-backup-failed` |
| Schijfruimte                       | vrije ruimte op de server                                                                                | minder dan 20% vrij                        |
| Certificaat                        | vervaldatum TLS                                                                                          | minder dan 14 dagen                        |
| Fouten                             | aantal logregels met `"level":"ERROR"` en 5xx-antwoorden per 5 minuten                                   | sterke stijging                            |

## Logging

- **API:** één JSON-regel per verzoek, met `request_id`, `method`, `route` (het routepatroon, zonder id's uit de URL), `status` en `duration_ms`. Het `X-Request-Id` staat ook in het antwoord. Geen wachtwoorden, tokens, e-mailadressen, adressen of IP-adressen.
- **Plandienst:** één JSON-regel per verzoek, zonder adressen of namen.
- **Back-up en herstel:** JSON-regels met gebeurtenis, aantal bytes en seconden.
- **Bewaren:** logs op de server 30 dagen (journald: `SystemMaxUse` en `MaxRetentionSec=30day`).
- **Persoonsgegevens:** in productie bevatten de logs alleen interne id's (gebruiker, organisatie, opdracht, rit). Geen e-mailadressen, namen, adressen of IP-adressen. De teller voor inlogpogingen bewaart e-mailadres en IP-adres alleen gehasht, in de database. De TLS-proxy (taak 14) logt wel IP-adressen; stel daar dezelfde bewaartermijn in. Alleen in ontwikkeling (`MAIL_MODE=log`, in productie geweigerd) komt de volledige mail in de log. Zie het verwerkingsregister (taak 16).
- **Zoeken:** een melding van een klant noemt vaak een tijdstip. Zoek dan met `journalctl -u <api> --since "...` en daarna op `request_id`.
