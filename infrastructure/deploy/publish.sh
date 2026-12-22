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
images=("zhangzhao-fj-web:$RELEASE_TAG" "zhangzhao-fj-api:$RELEASE_TAG" "zhangzhao-fj-admin:$RELEASE_TAG")
send_images() {
  echo "Compressing and streaming $* to ECS for docker load"
  docker image save "$@" | gzip -6 | python3 -c '
import sys, time
start = last = time.monotonic()
total = 0
while chunk := sys.stdin.buffer.read(262144):
    sys.stdout.buffer.write(chunk)
    total += len(chunk)
    now = time.monotonic()
    if now - last >= 30:
        print(f"SSH stream: {total/1048576:.1f} MiB, average {total/1024/(now-start):.0f} KiB/s", file=sys.stderr, flush=True)
        last = now
print(f"Stream complete: {total/1048576:.1f} MiB. Waiting for docker load.", file=sys.stderr)
' | remote 'docker image load'
  echo "ECS loaded $*"
}

if ! remote 'docker image inspect nginx:stable-alpine >/dev/null 2>&1 || timeout 180 docker pull nginx:stable-alpine'; then
  docker pull nginx:stable-alpine
  send_images nginx:stable-alpine
fi
echo "Checking PostGIS on ECS"
if ! remote 'docker image inspect postgis/postgis:16-3.5 >/dev/null 2>&1 || timeout 180 docker pull postgis/postgis:16-3.5'; then
  echo "ECS pull unavailable. Sending PostGIS separately from runner."
  docker pull postgis/postgis:16-3.5
  send_images postgis/postgis:16-3.5
fi
send_images "${images[@]}"
echo "Uploading release configuration"
tar -czf - --transform='s,^config/,defaults/,' config/api.env config/db.env config/admin/default.conf config/nginx/default.conf docker-compose.yml docker-compose.prod.yml infrastructure/deploy/activate.sh \
  infrastructure/deploy/migrate.sh apps/api/prisma/migrations \
  infrastructure/docker/prepare.mjs infrastructure/docker/30-app-role.sql infrastructure/docker/31-discovery.sql \
  apps/api/prisma/001_init.sql apps/api/prisma/002_fuzhou.sql apps/api/prisma/003_admin.sql \
  | remote "cd \"\$HOME/$target\" && tar -xzf -"
echo "Activating release and checking service health"
remote "cd \"\$HOME/$target\" && bash infrastructure/deploy/activate.sh"
