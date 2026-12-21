#!/usr/bin/env bash
# Runs on an ephemeral GitHub-hosted Linux runner. No server secrets in the archive.
set -euo pipefail
: "${ECS_HOST:?Missing ECS_HOST}" "${ECS_USER:?Missing ECS_USER}" "${ECS_PORT:=22}"
: "${ECS_SSH_KEY:?Missing ECS_SSH_KEY}" "${ECS_KNOWN_HOSTS:?Missing ECS_KNOWN_HOSTS}"
[[ $ECS_HOST =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ && $ECS_USER =~ ^[a-zA-Z_][a-zA-Z0-9_-]*$ ]]
[[ $ECS_PORT =~ ^[0-9]{1,5}$ && $RELEASE_TAG =~ ^[0-9a-f]{40}-[0-9]+-[0-9]+$ ]]

umask 077
keys=$(mktemp -d)
trap 'rm -f "$keys/key" "$keys/hosts" "$keys/push.log"; rmdir "$keys"' EXIT
printf '%s\n' "$ECS_SSH_KEY" | tr -d '\r' > "$keys/key"
printf '%s\n' "$ECS_KNOWN_HOSTS" | tr -d '\r' > "$keys/hosts"
unset ECS_SSH_KEY ECS_KNOWN_HOSTS
remote() {
  ssh -T -p "$ECS_PORT" -i "$keys/key" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
    -o UserKnownHostsFile="$keys/hosts" -o ConnectTimeout=20 -o BatchMode=yes \
    -o ServerAliveInterval=30 "$ECS_USER@$ECS_HOST" "$@"
}

# Restrict interpolated remote arguments to Docker repository and release names.
: "${IMAGE_REPOSITORY:?Missing IMAGE_REPOSITORY}"
[[ $IMAGE_REPOSITORY =~ ^[a-z0-9][a-z0-9.-]+(:[0-9]+)?(/[a-z0-9][a-z0-9._-]*)+$ ]] ||
  { echo "Expected registry/namespace/repository without a tag" >&2; exit 1; }
registry=${IMAGE_REPOSITORY%%/*}
target="zhangzhao-fj-deploy/releases/$RELEASE_TAG"

stage() {
  local title=$1 started=$SECONDS rc=0
  shift
  echo "::group::$title"
  "$@" || rc=$?
  echo "::endgroup::"
  echo "$title: $((SECONDS - started))s (exit $rc)"
  return "$rc"
}

stage "ECS and registry connectivity" remote "set -e; cd \"\$HOME\"; test \"\$(uname -m)\" = x86_64; docker info >/dev/null; docker compose version; command -v flock curl timeout; umask 077; mkdir -p '$target'
status=\$(curl -sS --retry 2 --connect-timeout 8 --max-time 20 -o /dev/null -w '%{http_code}' 'https://$registry/v2/')
case \$status in 200|401) ;; *) echo \"Unexpected registry HTTP status: \$status\" >&2; exit 1;; esac"

# Use the digest returned by this push. Local tags keep Compose and rollback offline.
deliver_image() {
  local service=$1 image=$2 ref="$IMAGE_REPOSITORY:$1-$RELEASE_TAG" digest
  docker tag "$image" "$ref"
  stage "Push $service to $registry" docker push "$ref" | tee "$keys/push.log"
  digest=$(sed -nE 's/.*digest: (sha256:[a-f0-9]{64}).*/\1/p' "$keys/push.log" | tail -1)
  [[ $digest =~ ^sha256:[a-f0-9]{64}$ ]] || { echo "No digest from push of $ref" >&2; exit 1; }
  stage "ECS pull $service" remote "set -e
    timeout 900 docker pull '$IMAGE_REPOSITORY@$digest' || {
      echo 'Check registry connectivity and docker login for the ECS deployment user.' >&2
      exit 1
    }
    docker tag '$IMAGE_REPOSITORY@$digest' '$image'"
}

ensure_base() {
  local name=$1 image=$2 rc
  if stage "ECS check $name" remote "docker image inspect '$image' >/dev/null 2>&1 || timeout 60 docker pull '$image' || exit 42"; then
    return 0
  else
    rc=$?
    [[ $rc == 42 ]] || return "$rc"
  fi
  echo "Direct pull unavailable. Mirroring $image via $registry"
  docker pull "$image"
  deliver_image "$name" "$image"
}

ensure_base nginx nginx:stable-alpine
ensure_base postgis postgis/postgis:16-3.5
for service in web api admin; do
  deliver_image "$service" "zhangzhao-fj-$service:$RELEASE_TAG"
done
echo "Uploading release configuration"
tar -czf - --transform='s,^config/,defaults/,' config/api.env config/db.env config/admin/default.conf config/nginx/default.conf docker-compose.yml docker-compose.prod.yml infrastructure/deploy/activate.sh \
  infrastructure/docker/prepare.mjs infrastructure/docker/30-app-role.sql infrastructure/docker/31-discovery.sql \
  apps/api/prisma/001_init.sql apps/api/prisma/002_fuzhou.sql apps/api/prisma/003_admin.sql \
  | stage "Upload configuration" remote "cd \"\$HOME/$target\" && tar -xzf -"
echo "Activating release and checking service health"
stage "Activate and check health" remote "cd \"\$HOME/$target\" && bash infrastructure/deploy/activate.sh"
