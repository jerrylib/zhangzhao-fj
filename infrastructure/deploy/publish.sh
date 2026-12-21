#!/usr/bin/env bash
# Runs on an ephemeral GitHub-hosted Linux runner. No server secrets in the archive.
set -euo pipefail
: "${ECS_HOST:?Missing ECS_HOST}" "${ECS_USER:?Missing ECS_USER}" "${ECS_PORT:=22}"
: "${ECS_SSH_KEY:?Missing ECS_SSH_KEY}" "${ECS_KNOWN_HOSTS:?Missing ECS_KNOWN_HOSTS}"
[[ $ECS_HOST =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ && $ECS_USER =~ ^[a-zA-Z_][a-zA-Z0-9_-]*$ ]]
[[ $ECS_PORT =~ ^[0-9]{1,5}$ && $RELEASE_TAG =~ ^[0-9a-f]{40}-[0-9]+-[0-9]+$ ]]

umask 077
keys=$(mktemp -d)
trap 'rm -f "$keys/key" "$keys/hosts"; rmdir "$keys"' EXIT
printf '%s\n' "$ECS_SSH_KEY" | tr -d '\r' > "$keys/key"
printf '%s\n' "$ECS_KNOWN_HOSTS" | tr -d '\r' > "$keys/hosts"
unset ECS_SSH_KEY ECS_KNOWN_HOSTS
remote() {
  ssh -T -p "$ECS_PORT" -i "$keys/key" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
    -o UserKnownHostsFile="$keys/hosts" -o ConnectTimeout=20 -o BatchMode=yes \
    -o ServerAliveInterval=30 "$ECS_USER@$ECS_HOST" "$@"
}

target="zhangzhao-fj-deploy/releases/$RELEASE_TAG"
remote "set -e; cd \"\$HOME\"; test \"\$(uname -m)\" = x86_64; docker info >/dev/null; docker compose version; command -v flock curl; umask 077; mkdir -p '$target'"
registry=crpi-49ga0gey2m9bonto.cn-shanghai.personal.cr.aliyuncs.com
repository="$registry/ferris0917/zhangzhao-fj"
: "${ACR_USERNAME:?Missing ACR_USERNAME}" "${ACR_PASSWORD:?Missing ACR_PASSWORD}"
printf '%s' "$ACR_PASSWORD" | docker login "$registry" --username "$ACR_USERNAME" --password-stdin
unset ACR_PASSWORD ACR_USERNAME

# ECS uses its own pull credentials. Keep local names for Compose and offline rollback.
publish_image() {
  local source=$1 ref="$repository:$2-$RELEASE_TAG"
  echo "Pushing $ref"
  docker tag "$source" "$ref"
  docker push "$ref"
  echo "Pulling $ref on ECS"
  remote "docker pull '$ref' && docker tag '$ref' '$source'"
}

if ! remote 'docker image inspect postgis/postgis:16-3.5 >/dev/null 2>&1'; then
  docker pull postgis/postgis:16-3.5
  publish_image postgis/postgis:16-3.5 postgis
fi
for service in web api admin; do
  publish_image "zhangzhao-fj-$service:$RELEASE_TAG" "$service"
done
echo "Uploading release configuration"
tar -czf - docker-compose.yml docker-compose.prod.yml infrastructure/deploy/activate.sh \
  infrastructure/docker/prepare.mjs infrastructure/docker/30-app-role.sql infrastructure/docker/31-discovery.sql \
  apps/api/prisma/001_init.sql apps/api/prisma/002_fuzhou.sql apps/api/prisma/003_admin.sql \
  | remote "cd \"\$HOME/$target\" && tar -xzf -"
echo "Activating release and checking service health"
remote "cd \"\$HOME/$target\" && bash infrastructure/deploy/activate.sh"
