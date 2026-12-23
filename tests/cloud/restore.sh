#!/bin/sh
# Backup and restore on the local copy: people, a course and saved work are made, copied, the database is
# emptied and built anew from the migrations, and the copy is put back. Everything must be as before.
set -e
cd "$(dirname "$0")/../.."
SUPABASE="${SUPABASE:-npx supabase}"
export SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
export PG_DUMP="${PG_DUMP:-docker run --rm -i --network host --entrypoint pg_dump $(docker inspect -f '{{.Config.Image}}' "$(docker ps -qf name=supabase_db_)")}"
D=$(mktemp -d)
trap 'rm -rf "$D"' EXIT
npx tsx tests/cloud/restore.ts before "$D/state.json"
npx tsx scripts/backup.ts save "$D/copy.sql"
if npx tsx scripts/backup.ts restore "$D/copy.sql" 2>/dev/null; then echo "FAIL restored over accounts that exist"; exit 1; else echo "PASS a copy is not put back over accounts that exist"; fi
$SUPABASE db reset --workdir . --local >/dev/null 2>&1
npx tsx scripts/backup.ts restore "$D/copy.sql"
npx tsx tests/cloud/restore.ts after "$D/state.json"
