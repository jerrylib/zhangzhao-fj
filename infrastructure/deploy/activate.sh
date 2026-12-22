#!/usr/bin/env bash
# Run inside a release directory. The database volume and credentials outlive the release.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
release=$(pwd -P)
root=$(dirname "$(dirname "$release")")
tag=$(basename "$release")
[[ $tag =~ ^[0-9a-f]{40}-[0-9]+-[0-9]+$ && $(basename "$(dirname "$release")") == releases ]]
exec 9>"$root/deploy.lock"
flock -n 9 || { echo 'Another release is being activated.' >&2; exit 1; }

# Keep host configuration independent of the SSH user's home and release path.
config=/home/deploy/config
if [[ ! -d /home/deploy ]]; then
  echo "Create /home/deploy and grant the deployment user access to $config first." >&2
  exit 1
fi
if [[ ! -e "$config" && -d "$root/config" ]]; then
  echo "Copying existing configuration to $config"
  cp -aT "$root/config" "$config"
fi
mkdir -p "$config"/{admin,nginx,certs}
for file in api.env db.env admin/default.conf nginx/default.conf; do
  if [[ ! -e "$config/$file" ]]; then
    cp "$release/defaults/$file" "$config/$file"
  fi
done
ln -sfnT "$config" "$release/config"

# Validate host-managed files before touching the database or running services.
for file in fullchain.pem privkey.pem; do
  if [[ ! -s "$config/certs/$file" ]]; then
    echo "Missing TLS file: $config/certs/$file. Install the certificate chain and key on ECS." >&2
    exit 1
  fi
done
docker run --rm --pull never --network none --entrypoint nginx \
  -v "$config/nginx:/etc/nginx/conf.d:ro" \
  -v "$config/certs:/etc/nginx/certs:ro" nginx:stable-alpine -t
docker run --rm --pull never --network none --entrypoint nginx \
  -v "$config/admin:/etc/nginx/conf.d:ro" nginx:stable-alpine -t
if ! grep -Eq '^[[:space:]]*listen[[:space:]]+443[[:space:]]+ssl' "$config"/nginx/*.conf ||
   ! grep -Eq '^[[:space:]]*listen[[:space:]]+5173[[:space:];]' "$config"/admin/*.conf; then
  echo "Update $config/nginx and $config/admin for HTTPS and admin:5173. See $release/defaults." >&2
  exit 1
fi

volume=zhangzhao-fj-pg16-data
secrets="$root/.secrets"
previous=$(readlink -f "$root/current" || true)
compose() {
  local dir=$1
  shift
  (cd "$dir" && RELEASE_TAG="${dir##*/}" docker compose -p zhangzhao-fj \
      -f docker-compose.yml -f docker-compose.prod.yml "$@")
}
if docker volume inspect "$volume" >/dev/null 2>&1; then
  for f in postgres_password app_db_password admin_db_password admin_initial_hash; do
    [[ -s "$secrets/$f" ]] || { echo "Existing volume: restore matching $secrets/$f first." >&2; exit 1; }
  done
else
  [[ ! -L "$root/current" ]] || { echo 'Previous release found, restore missing data volume first.' >&2; exit 1; }
  mkdir -p "$secrets"
  # Generate fresh credentials on ECS using the Node runtime inside the API image.
  docker run --rm --network none --pull never --user "$(id -u):$(id -g)" \
    --mount "type=bind,src=$secrets,dst=/setup/.secrets" \
    --mount "type=bind,src=$release/infrastructure/docker/prepare.mjs,dst=/setup/infrastructure/docker/prepare.mjs,readonly" \
    --entrypoint node "zhangzhao-fj-api:$tag" /setup/infrastructure/docker/prepare.mjs --secrets-only
  docker volume create "$volume" >/dev/null
fi

# One-time key for unverified phone lookups on existing installations.
if [[ ! -e "$secrets/member_key" ]]; then
  if [[ -f "$previous/apps/api/prisma/migrations/004_members_training.sql" ]]; then
    echo 'Restore the original member_key before continuing.' >&2
    exit 1
  fi
  openssl rand -hex 32 > "$secrets/member_key"
fi
[[ -s "$secrets/member_key" ]]
chmod 700 "$secrets"
chmod 444 "$secrets"/{postgres_password,app_db_password,admin_db_password,admin_initial_hash,member_key}
ln -sfnT "$secrets" "$release/.secrets"
compose "$release" config --quiet
compose "$release" up -d --no-build --pull never --no-recreate --wait --wait-timeout 180 db
# Initialization scripts only run on an empty volume. Never reset or blindly replay them.
compose "$release" exec -T db sh -c 'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
SELECT 1 FROM "zz-admin-session", "zz-role", "zz-staff-role", "zz-city" LIMIT 0;
SQL

source infrastructure/deploy/migrate.sh
upgrade_database

start_apps() {
  local dir=$1
  compose "$dir" up -d --pull never --no-build --no-deps --wait --wait-timeout 150 api web admin || return 1
  if [[ -f "$dir/defaults/nginx/default.conf" ]]; then
    compose "$dir" up -d --pull never --no-build --no-deps --wait --wait-timeout 90 gateway || return 1
  fi
  local url
  for url in 3001/api/v1/health/db 3000/api/v1/discovery 5173/api/v1/health; do
    curl -fsS --retry 3 --retry-all-errors --max-time 12 "http://127.0.0.1:$url" -o /dev/null || return 1
  done
  if [[ -f "$dir/apps/api/prisma/migrations/004_members_training.sql" ]]; then
    for url in api/v1/auth api/v1/auth/training training wap/training; do
      curl -fsS --retry 3 --retry-all-errors --max-time 12 "http://127.0.0.1:3000/$url" -o /dev/null || return 1
    done
  fi
}

if ! start_apps "$release"; then
  echo 'Application verification failed.' >&2
  if [[ -f "$previous/docker-compose.prod.yml" && "$previous" != "$release" ]]; then
    echo 'Restoring previous application images. Committed migrations remain applied.'
    start_apps "$previous" || echo 'Rollback needs operator attention.' >&2
  fi
  exit 1
fi
if [[ -f "$previous/docker-compose.prod.yml" && "$previous" != "$release" ]]; then
  ln -sfnT "$previous" "$root/previous"
fi
ln -sfnT "$release" "$root/current"
compose "$release" ps
echo "Healthy release: $tag"
