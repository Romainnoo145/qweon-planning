#!/usr/bin/env bash
# Hersteloefening (taak 15): bewijst dat een back-up terug te zetten is en meet hoe lang dat duurt.
# Draait op een aparte oefendatabase, nooit op de live gegevens:
#
#   1. kopieer de bron (QWEON_DRILL_SOURCE, standaard de live database) naar qweon_drill_src;
#   2. zet een herkenbare rij A in qweon_drill_src en maak een back-up (tag drill);
#   3. zet daarna rij B in qweon_drill_src (die mag niet in het herstel zitten);
#   4. herstel de back-up naar qweon_drill_restore en controleer: A aanwezig, B afwezig, zelfde
#      migratieversie, zelfde aantallen per tabel als op het moment van de back-up;
#   5. ruim beide oefendatabases op en schrijf de gemeten hersteltijd als JSON-regel.
#
# Kwartaal-oefening op productie: zie RUNBOOK.md. Omgeving: als qweon-backup.sh.
# shellcheck disable=SC2016  # variabelen in sh -c '...' expanderen bewust in de container.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
SOURCE="${QWEON_DRILL_SOURCE:-${QWEON_DB_NAME:-qweon}}"
SRC=qweon_drill_src
DST=qweon_drill_restore
marker_a="drill-a-$(date +%s)"
marker_b="drill-b-$(date +%s)"

psql_in() {
  local database="$1"
  if [[ -n "${QWEON_DB_CONTAINER:-}" ]]; then
    docker ${QWEON_DOCKER_CONFIG:+--config "$QWEON_DOCKER_CONFIG"} exec -i -e QWEON_DB_USER "$QWEON_DB_CONTAINER" \
      sh -c 'exec psql -v ON_ERROR_STOP=1 -qtA -U "${QWEON_DB_USER:-$POSTGRES_USER}" -d "$0"' "$database"
  else
    psql -v ON_ERROR_STOP=1 -qtA ${QWEON_DB_USER:+-U "$QWEON_DB_USER"} -d "$database"
  fi
}

cleanup() {
  printf 'DROP DATABASE IF EXISTS "%s" WITH (FORCE); DROP DATABASE IF EXISTS "%s" WITH (FORCE);\n' \
    "$SRC" "$DST" | psql_in postgres >/dev/null 2>&1 || true
}
trap cleanup EXIT
cleanup

# 1. Kopie van de bron als oefendatabase (TEMPLATE vraagt een moment zonder andere verbindingen;
#    daarom een dump/herstel, dat werkt terwijl de app draait).
printf 'CREATE DATABASE "%s";\n' "$SRC" | psql_in postgres
if [[ -n "${QWEON_DB_CONTAINER:-}" ]]; then
  docker ${QWEON_DOCKER_CONFIG:+--config "$QWEON_DOCKER_CONFIG"} exec "$QWEON_DB_CONTAINER" \
    sh -c 'pg_dump -Fc --no-owner -U "$POSTGRES_USER" "$0" | pg_restore --no-owner -U "$POSTGRES_USER" -d "$1"' \
    "$SOURCE" "$SRC"
else
  pg_dump -Fc --no-owner "$SOURCE" | pg_restore --no-owner -d "$SRC"
fi

# 2. Rij A, dan een back-up van de oefendatabase.
psql_in "$SRC" <<SQL
CREATE TABLE drill_marker (marker text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now());
INSERT INTO drill_marker (marker) VALUES ('$marker_a');
SQL
counts() {
  psql_in "$1" <<'SQL'
SELECT string_agg(format('%s=%s', relname, n_live_tup), ',' ORDER BY relname)
FROM (SELECT relname, (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I', relname), false, true, '')))[1]::text::bigint AS n_live_tup
      FROM pg_stat_user_tables WHERE schemaname = 'public') t;
SQL
}
before=$(counts "$SRC")
version_before=$(echo 'SELECT version_num FROM alembic_version;' | psql_in "$SRC")
QWEON_DB_NAME="$SRC" QWEON_BACKUP_TAG=drill "$here/qweon-backup.sh"

# 3. Rij B na de back-up.
echo "INSERT INTO drill_marker (marker) VALUES ('$marker_b');" | psql_in "$SRC"

# 4. Herstel en controle, met tijdmeting.
started=$(date +%s)
QWEON_DB_NAME="$SRC" "$here/qweon-restore.sh" "$DST" latest
seconds=$(($(date +%s) - started))

has_a=$(echo "SELECT count(*) FROM drill_marker WHERE marker = '$marker_a';" | psql_in "$DST")
has_b=$(echo "SELECT count(*) FROM drill_marker WHERE marker = '$marker_b';" | psql_in "$DST")
after=$(counts "$DST")
version_after=$(echo 'SELECT version_num FROM alembic_version;' | psql_in "$DST")

ok=true
[[ "$has_a" == 1 ]] || ok=false
[[ "$has_b" == 0 ]] || ok=false
[[ "$before" == "$after" ]] || ok=false
[[ "$version_before" == "$version_after" ]] || ok=false

printf '{"time":"%s","event":"restore_drill","ok":%s,"restore_seconds":%s,"migration":"%s","marker_before_backup_present":%s,"marker_after_backup_absent":%s,"table_counts_equal":%s}\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$ok" "$seconds" "$version_after" \
  "$([[ "$has_a" == 1 ]] && echo true || echo false)" \
  "$([[ "$has_b" == 0 ]] && echo true || echo false)" \
  "$([[ "$before" == "$after" ]] && echo true || echo false)"

# Oefenback-ups niet bewaren (alleen snapshots met de tag drill; de echte blijven staan).
mapfile -t drill_ids < <(restic snapshots --tag drill --json | python3 -c 'import json,sys; [print(s["id"]) for s in json.load(sys.stdin) or []]')
if ((${#drill_ids[@]} > 0)); then
  restic forget --quiet --prune "${drill_ids[@]}" >/dev/null
fi

[[ "$ok" == true ]]
