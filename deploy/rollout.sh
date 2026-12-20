#!/usr/bin/env bash
# Host-side script. Both slots use the same managed data services.
set -Eeuo pipefail
umask 077
stage=$1
sha=$2
[[ $stage == staging || $stage == production ]]
[[ $sha =~ ^[a-f0-9]{40}$ ]]
base="$HOME/matir/$stage"
cd "$base"
exec 9>release.lock
flock -n 9
[[ $(stat -c %a runtime.env) == 600 && $(stat -c %a migration.env) == 600 ]]
grep -qx "ENV=$stage" runtime.env
! grep -q '^DATABASE_URL_MIGRATE=.' runtime.env || exit 2
origin=$(sed -n 's/^PUBLIC_BASE_URL=//p' runtime.env)
old=""
if [[ -e current ]]; then
  read -r old oldsha < current
fi
new=18081
if [[ $old == 18081 ]]; then new=18082; fi

slot() {
  local port=$1 version=$2
  shift 2
  local dir="releases/$version"
  local files=(-f "$dir/compose.staging.yml")
  if [[ $stage == production ]]; then files+=(-f "$dir/compose.prod.yml"); fi
  files+=(-f "$dir/compose.slot.yml")
  local env=(--env-file runtime.env)
  if [[ $1 == run ]]; then env+=(--env-file migration.env); fi
  SLOT_PORT="$port" IMAGE_TAG="sha-$version" docker compose -p "matir-$stage-$port" "${env[@]}" "${files[@]}" "$@"
}
switch_upstream() {
  printf 'reverse_proxy 127.0.0.1:%s\n' "$1" > upstream.next
  chmod 644 upstream.next
  mv upstream.next upstream.caddy
  sudo -n systemctl reload caddy
}
rollback() {
  trap - ERR
  if [[ -n $old ]]; then
    switch_upstream "$old"
    slot "$old" "$oldsha" up -d --wait worker
  else
    mv previous.caddy upstream.caddy
    sudo -n systemctl reload caddy
  fi
  slot "$new" "$sha" down
  echo "Release failed. Check the previous service and preserve the expanded schema." >&2
  exit 1
}
slot "$new" "$sha" pull api worker caddy
slot "$new" "$sha" run --rm --no-deps migrate
cp -p upstream.caddy previous.caddy
trap rollback ERR
slot "$new" "$sha" up -d --wait --wait-timeout 180 api mcp caddy
curl -fsS --retry 4 --retry-connrefused "http://127.0.0.1:$new/api/v1/ready" | grep -q ready
if [[ -n $old ]]; then slot "$old" "$oldsha" stop worker; fi
slot "$new" "$sha" up -d --wait --wait-timeout 120 worker
switch_upstream "$new"
python3 "releases/$sha/smoke.py" "$origin"
printf '%s %s\n' "$new" "$sha" > current.next
mv current.next current
trap - ERR
if [[ -n $old ]]; then
  sleep 30
  slot "$old" "$oldsha" down
fi
