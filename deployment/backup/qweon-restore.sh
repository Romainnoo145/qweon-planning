#!/usr/bin/env bash
# Herstel van een Qweon-back-up naar een APARTE database (taak 15). Nooit over de live database:
# het script weigert een doel met dezelfde naam als QWEON_DB_NAME en weigert een bestaande database.
# Na controle zet je de applicatie handmatig om (RUNBOOK.md, "Herstellen na een incident").
#
#   qweon-restore.sh <doeldatabase> [snapshot]      snapshot: id of "latest" (standaard)
#
# Omgeving: dezelfde als qweon-backup.sh (RESTIC_REPOSITORY, RESTIC_PASSWORD_FILE,
# QWEON_DB_CONTAINER of QWEON_PG_RESTORE met PG*-variabelen, QWEON_DB_NAME, QWEON_DB_USER).
# shellcheck disable=SC2016  # variabelen in sh -c '...' expanderen bewust in de container.
set -euo pipefail

log() {
  printf '{"time":"%s","level":"%s","event":"%s"%s}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" "$2" "${3:+,$3}"
}
fail() {
  log error "$1" "${2:-}"
  exit 1
}

target="${1:-}"
snapshot="${2:-latest}"
LIVE="${QWEON_DB_NAME:-qweon}"
[[ "$target" =~ ^[a-z][a-z0-9_]{2,62}$ ]] || fail restore_bad_target_name
[[ "$target" != "$LIVE" ]] || fail restore_refuses_live_database "\"database\":\"$LIVE\""
[[ "$snapshot" =~ ^(latest|[0-9a-f]{8,64})$ ]] || fail restore_bad_snapshot
: "${RESTIC_REPOSITORY:?RESTIC_REPOSITORY ontbreekt}"
: "${RESTIC_PASSWORD_FILE:?RESTIC_PASSWORD_FILE ontbreekt}"

started=$(date +%s)
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
dump="$work/restore.dump"

restic dump --host qweon-db --tag qweon "$snapshot" "/${LIVE}.dump" >"$dump" \
  || fail restore_fetch_failed "\"snapshot\":\"$snapshot\""
((
  $(stat -c %s "$dump") > 1024
)) || fail restore_dump_too_small

run_sql() {
  if [[ -n "${QWEON_DB_CONTAINER:-}" ]]; then
    docker ${QWEON_DOCKER_CONFIG:+--config "$QWEON_DOCKER_CONFIG"} exec -i -e QWEON_DB_USER "$QWEON_DB_CONTAINER" \
      sh -c 'exec psql -v ON_ERROR_STOP=1 -qtA -U "${QWEON_DB_USER:-$POSTGRES_USER}" -d postgres'
  else
    psql -v ON_ERROR_STOP=1 -qtA ${QWEON_DB_USER:+-U "$QWEON_DB_USER"} -d postgres
  fi
}

exists=$(printf "SELECT 1 FROM pg_database WHERE datname = '%s';\n" "$target" | run_sql)
[[ -z "$exists" ]] || fail restore_target_exists "\"database\":\"$target\""
printf 'CREATE DATABASE "%s";\n' "$target" | run_sql || fail restore_create_failed

# Eén transactie: slaagt alles of niets; bij een fout blijft een lege doeldatabase over.
if [[ -n "${QWEON_DB_CONTAINER:-}" ]]; then
  docker ${QWEON_DOCKER_CONFIG:+--config "$QWEON_DOCKER_CONFIG"} exec -i -e QWEON_DB_USER "$QWEON_DB_CONTAINER" \
    sh -c 'exec pg_restore --single-transaction --exit-on-error --no-owner --no-privileges -U "${QWEON_DB_USER:-$POSTGRES_USER}" -d "$0"' \
    "$target" <"$dump" || fail restore_failed "\"database\":\"$target\""
else
  "${QWEON_PG_RESTORE:-pg_restore}" --single-transaction --exit-on-error --no-owner --no-privileges \
    ${QWEON_DB_USER:+-U "$QWEON_DB_USER"} -d "$target" "$dump" \
    || fail restore_failed "\"database\":\"$target\""
fi

log info restore_succeeded "\"database\":\"$target\",\"snapshot\":\"$snapshot\",\"seconds\":$(($(date +%s) - started))"
