#!/usr/bin/env bash
# Runs the database tests in supabase/tests against a throwaway Postgres server.
#
# Needs psql and a Postgres 15+ server you can create databases on, chosen
# with the usual PGHOST / PGPORT / PGUSER / PGPASSWORD variables. Each test
# file gets a fresh database with every migration applied. Never point this
# at the real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/.."
template="allens_test_template"
psql_quiet=(psql -X -q -v ON_ERROR_STOP=1 --set=VERBOSITY=terse)
admin=(env PGOPTIONS="-c client_min_messages=warning" "${psql_quiet[@]}" -d postgres)

"${admin[@]}" -c "drop database if exists $template" -c "create database $template" >/dev/null
"${psql_quiet[@]}" -d "$template" -f supabase/tests/setup.sql >/dev/null
for migration in supabase/migrations/*.sql; do
  "${psql_quiet[@]}" -d "$template" -f "$migration" >/dev/null 2>"${TMPDIR:-/tmp}/allens-migration.log" || {
    echo "Migration failed: $migration"; cat "${TMPDIR:-/tmp}/allens-migration.log"; exit 1; }
done
"${psql_quiet[@]}" -d "$template" -f supabase/tests/fixtures.sql >/dev/null

failed=0
for test in supabase/tests/[0-9]*.sql; do
  name="allens_test_$(basename "$test" .sql | tr -c 'a-z0-9\n' '_')"
  "${admin[@]}" -c "drop database if exists $name" -c "create database $name template $template" >/dev/null
  if output=$("${psql_quiet[@]}" -d "$name" -f "$test" 2>&1); then
    passed=$(grep -c "ok - " <<<"$output" || true)
    echo "PASS $test ($passed checks)"
  else
    echo "FAIL $test"
    grep -E "ok - |FAILED|ERROR" <<<"$output" | sed 's/^/    /'
    failed=1
  fi
  "${admin[@]}" -c "drop database if exists $name" >/dev/null
done
"${admin[@]}" -c "drop database if exists $template" >/dev/null
exit $failed
