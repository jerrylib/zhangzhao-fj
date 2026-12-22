#!/usr/bin/env bash
set -euo pipefail
for script in /scripts/*.sh; do bash -n "$script"; done
export POSTGRES_USER=postgres POSTGRES_DB=postgres PGUSER=postgres
gosu postgres initdb -D /tmp/db -A trust >/dev/null
gosu postgres pg_ctl -D /tmp/db -l /tmp/pg.log -w start
root=$(mktemp -d)
cd "$root"
release=$root
tag=test
compose() { shift 4; "$@"; }
source /scripts/migrate.sh
dir=apps/api/prisma/migrations
mkdir -p "$dir"
upgrade_database
echo 'CREATE TABLE sample(id int);' > "$dir/004_sample.sql"
tag=before
upgrade_database
tag=again
upgrade_database
createdb restored
pg_restore -e -d restored < backups/before-*.dump
[[ $(psql -d restored -Atc 'SELECT count(*) FROM zz_schema_migrations') == 0 ]]
expect_failure() {
  set +e
  (set -e; upgrade_database)
  rc=$?
  set -e
  [[ $rc != 0 ]]
}
echo 'INSERT INTO sample VALUES (1);' > "$dir/005_insert.sql"
echo 'SELECT 1/0;' > "$dir/006_error.sql"
expect_failure
[[ $(psql -Atc 'SELECT count(*) FROM sample') == 0 ]]
[[ $(psql -Atc 'SELECT count(*) FROM zz_schema_migrations') == 1 ]]
echo 'SELECT 1;' > "$dir/006_error.sql"
echo 'SELECT 2;' >> "$dir/004_sample.sql"
expect_failure
echo 'Migration tests passed'
