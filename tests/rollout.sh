#!/usr/bin/env bash
# Drive the actual rollout state machine using a disposable filesystem and no host services.
set -euo pipefail
export HOME
HOME=$(mktemp -d)
base="$HOME/matir/staging"
mkdir -p "$base"
printf 'ENV=staging\nPUBLIC_BASE_URL=https://staging.invalid\n' > "$base/runtime.env"
printf 'DATABASE_URL_MIGRATE=fixture\n' > "$base/migration.env"
printf 'respond 503\n' > "$base/upstream.caddy"
chmod 600 "$base/"*.env
docker() { echo "$*" >> "$HOME/log"; }
sudo() { [[ $* == '-n systemctl reload caddy' ]]; }
curl() { echo '{"status":"ready"}'; }
sleep() { [[ $1 == 30 ]]; }
python3() { [[ $2 == 'https://staging.invalid' && $SMOKE == ok ]]; }
export -f docker sudo curl sleep python3
if [[ ${OSTYPE:-} == msys* || ${OSTYPE:-} == cygwin* ]]; then
  stat() { echo 600; }
  flock() { return 0; }
  export -f stat flock
fi
a=$(printf 'a%.0s' {1..40})
b=$(printf 'b%.0s' {1..40})
if SMOKE=fail bash deploy/rollout.sh staging "$a"; then exit 1; fi
grep -qx 'respond 503' "$base/upstream.caddy"
test ! -e "$base/current"
SMOKE=ok bash deploy/rollout.sh staging "$a"
grep -qx "18081 $a" "$base/current"
if SMOKE=fail bash deploy/rollout.sh staging "$b"; then exit 1; fi
grep -qx "18081 $a" "$base/current"
grep -qx 'reverse_proxy 127.0.0.1:18081' "$base/upstream.caddy"
grep -q 'matir-staging-18082 .* down$' "$HOME/log"
SMOKE=ok bash deploy/rollout.sh staging "$b"
grep -qx "18082 $b" "$base/current"
grep -qx 'reverse_proxy 127.0.0.1:18082' "$base/upstream.caddy"
grep -q 'matir-staging-18081 .* down$' "$HOME/log"
if grep 'migration.env' "$HOME/log" | grep -v 'run --rm --no-deps migrate'; then exit 1; fi
echo "First release, rollback, promotion and credential separation passed."
