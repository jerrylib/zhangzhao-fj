#!/usr/bin/env bash
# Sourced by activate.sh under the release lock, with errexit and pipefail.
upgrade_database() (
  export LC_ALL=C
  local dir=apps/api/prisma/migrations backups="$root/backups"
  local file name digest last=003
  mkdir -p "$backups"
  chmod 700 "$backups"
  local work
  work=$(mktemp -d "$backups/.upgrade.XXXXXXXX")
  trap 'rm -f "$work/plan" "$work/archive"; rmdir "$work"' EXIT
  [[ -d $dir && -r $dir && -x $dir ]]
  shopt -s nullglob
  local files=("$dir"/*)
  cat > "$work/plan" <<'SQL'
SET LOCAL lock_timeout = '10s';
CREATE TABLE IF NOT EXISTS public.zz_schema_migrations (
  filename text PRIMARY KEY,
  checksum text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
LOCK TABLE public.zz_schema_migrations IN EXCLUSIVE MODE;
CREATE TEMP TABLE manifest (filename text COLLATE "C" PRIMARY KEY, checksum text);
SQL
  for file in "${files[@]}"; do
    name=${file##*/}
    if [[ ! -f $file || -L $file || ! -s $file || ! $name =~ ^[0-9]{3}_[a-z0-9_]+\.sql$ || ${name:0:3} < $last || ${name:0:3} == "$last" ]]; then
      echo "Invalid or duplicate migration: $name" >&2
      exit 1
    fi
    # Reject common transaction breaks and psql commands in reviewed SQL.
    if grep -Eiq '^[[:space:]]*\\|(^|;)[[:space:]]*(BEGIN|COMMIT|ROLLBACK|END|ABORT|START[[:space:]]+TRANSACTION)([[:space:]]+(WORK|TRANSACTION))?[[:space:]]*(;|$)' "$file"; then
      echo "Migration must use the deployment transaction: $name" >&2
      exit 1
    fi
    last=${name:0:3}
    digest=$(sha256sum "$file")
    printf "INSERT INTO manifest VALUES ('%s','%s');\n" "$name" "${digest%% *}" >> "$work/plan"
  done
  cat >> "$work/plan" <<'SQL'
DO $check$
BEGIN
  IF EXISTS (
    SELECT filename, checksum FROM public.zz_schema_migrations
    EXCEPT SELECT filename, checksum FROM manifest
  ) OR EXISTS (
    SELECT 1 FROM manifest m WHERE m.filename < (SELECT max(filename COLLATE "C") FROM public.zz_schema_migrations)
    AND NOT EXISTS (SELECT FROM public.zz_schema_migrations h WHERE h.filename = m.filename)
  ) THEN
    RAISE EXCEPTION 'Migration history mismatch. Restore original files and append new migrations only.';
  END IF;
END $check$;
SQL
  for file in "${files[@]}"; do
    name=${file##*/}
    {
      echo "SELECT NOT EXISTS (SELECT FROM public.zz_schema_migrations WHERE filename = '$name') AS pending \gset"
      echo '\if :pending'
      echo "\echo Applying $name"
      cat "$file"
      echo
      echo "INSERT INTO public.zz_schema_migrations(filename, checksum) SELECT filename, checksum FROM manifest WHERE filename = '$name';"
      echo '\endif'
    } >> "$work/plan"
  done
  local archive="$backups/$tag-${work##*.}.dump"
  compose "$release" exec -T db sh -c 'exec pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$work/archive"
  compose "$release" exec -T db pg_restore --file=- < "$work/archive" > /dev/null
  mv "$work/archive" "$archive"
  echo "Database backup: $archive"
  compose "$release" exec -T db sh -c 'exec psql -X -1 -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f -' < "$work/plan"
  echo 'Database migrations committed.'
)
