#!/usr/bin/env bash
# Back-up van de Qweon-database (taak 15). Draait dagelijks (systemd-timer of cron, zie RUNBOOK.md).
#
#   1. pg_dump in custom-formaat (-Fc): consistent (één transactie), gecomprimeerd, alle tabellen
#      inclusief alembic_version, zonder eigenaar- en rechteninstructies (herstel naar elke rol).
#   2. restic zet de dump versleuteld (AES-256) in de repository: lokaal, S3, B2 of SFTP; alleen
#      de URL en het wachtwoord verschillen. Minstens één repository hoort buiten de server.
#   3. Bewaarbeleid: 14 dagelijkse, 8 wekelijkse, 12 maandelijkse; daarna wordt opgeruimd.
#   4. restic check leest per keer een deel van de gegevens terug (bitrot en ontbrekende blokken).
#
# Doelen (vastgelegd in RUNBOOK.md): RPO 24 uur (één dump per nacht), RTO hooguit 1 uur.
#
# Omgeving (verplicht):
#   RESTIC_REPOSITORY     bijvoorbeeld s3:https://s3.eu-central-1.example.com/qweon-backup
#   RESTIC_PASSWORD_FILE  bestand met het repositorywachtwoord (nooit in git; los bewaren!)
#   QWEON_DB_CONTAINER    naam van de Postgres-container (de dump gebruikt pg_dump van dezelfde
#                         versie als de server), of QWEON_PG_DUMP=pg_dump met PG*-variabelen
#   QWEON_DB_NAME         database (standaard qweon)
#   QWEON_DB_USER         rol voor de dump (standaard uit de container)
# Optioneel: AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY voor S3, QWEON_BACKUP_TAG (standaard daily).
# shellcheck disable=SC2016  # variabelen in sh -c '...' expanderen bewust in de container.
set -euo pipefail

log() {
  # Eén JSON-regel per gebeurtenis, zoals de API logt; nooit wachtwoorden of inhoud.
  printf '{"time":"%s","level":"%s","event":"%s"%s}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" "$2" "${3:+,$3}"
}

fail() {
  log error "$1" "${2:-}"
  exit 1
}

: "${RESTIC_REPOSITORY:?RESTIC_REPOSITORY ontbreekt}"
: "${RESTIC_PASSWORD_FILE:?RESTIC_PASSWORD_FILE ontbreekt}"
[[ -r "$RESTIC_PASSWORD_FILE" ]] || fail backup_password_unreadable
DB_NAME="${QWEON_DB_NAME:-qweon}"
TAG="${QWEON_BACKUP_TAG:-daily}"
command -v restic >/dev/null || fail backup_restic_missing

started=$(date +%s)
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
dump="$work/${DB_NAME}.dump"

# 1. Dump. In de container: pg_dump van dezelfde hoofdversie als de server.
if [[ -n "${QWEON_DB_CONTAINER:-}" ]]; then
  docker_cmd=(docker ${QWEON_DOCKER_CONFIG:+--config "$QWEON_DOCKER_CONFIG"})
  "${docker_cmd[@]}" exec -e QWEON_DB_USER "$QWEON_DB_CONTAINER" sh -c \
    'exec pg_dump --format=custom --no-owner --no-privileges -U "${QWEON_DB_USER:-$POSTGRES_USER}" "$0"' \
    "$DB_NAME" >"$dump" || fail backup_dump_failed "\"database\":\"$DB_NAME\""
else
  "${QWEON_PG_DUMP:-pg_dump}" --format=custom --no-owner --no-privileges \
    ${QWEON_DB_USER:+-U "$QWEON_DB_USER"} "$DB_NAME" >"$dump" \
    || fail backup_dump_failed "\"database\":\"$DB_NAME\""
fi

# Een lege of afgebroken dump nooit als geldige back-up opslaan.
size=$(stat -c %s "$dump")
((size > 1024)) || fail backup_dump_too_small "\"bytes\":$size"
if [[ -n "${QWEON_DB_CONTAINER:-}" ]]; then
  "${docker_cmd[@]}" exec -i "$QWEON_DB_CONTAINER" pg_restore --list <"$dump" >"$work/toc" \
    || fail backup_dump_unreadable
else
  "${QWEON_PG_RESTORE:-pg_restore}" --list "$dump" >"$work/toc" || fail backup_dump_unreadable
fi
grep -q 'TABLE DATA public alembic_version' "$work/toc" || fail backup_dump_incomplete

# 2. Versleuteld in de repository (eenmalig aanmaken als hij nog niet bestaat).
if ! restic cat config >/dev/null 2>&1; then
  restic init >/dev/null || fail backup_repository_init_failed
  log info backup_repository_created
fi
# restic slaat de uitvoer van `cat` op als bestand; het stopt met een fout als `cat` faalt.
restic backup --quiet --tag "qweon,$TAG" --host qweon-db \
  --stdin-filename "${DB_NAME}.dump" --stdin-from-command -- cat "$dump" \
  || fail backup_upload_failed

# 3. Bewaarbeleid en opruimen.
restic forget --quiet --host qweon-db --tag qweon --prune \
  --keep-daily 14 --keep-weekly 8 --keep-monthly 12 || fail backup_forget_failed

# 4. Steekproef: 5% van de gegevens teruglezen.
restic check --quiet --read-data-subset=5% || fail backup_check_failed

log info backup_succeeded "\"database\":\"$DB_NAME\",\"bytes\":$size,\"seconds\":$(($(date +%s) - started))"
