#!/usr/bin/env bash
set -euo pipefail
umask 077
stage=$1
[[ $stage == staging || $stage == production ]]
[[ $GITHUB_SHA =~ ^[a-f0-9]{40}$ ]]
[[ $DEPLOY_HOST =~ ^[A-Za-z0-9_]+@[A-Za-z0-9.-]+$ ]]
printf '%s\n' "$DEPLOY_KEY" > "$RUNNER_TEMP/identity"
printf '%s\n' "$DEPLOY_HOST_KEY" > "$RUNNER_TEMP/known_hosts"
remote_dir="matir/$stage/releases/$GITHUB_SHA"
ssh_args=(-o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes
          -o "UserKnownHostsFile=$RUNNER_TEMP/known_hosts" -i "$RUNNER_TEMP/identity")
tar -C deploy -cf - compose.staging.yml compose.slot.yml compose.prod.yml rollout.sh smoke.py |
  ssh "${ssh_args[@]}" "$DEPLOY_HOST" "mkdir -p '$remote_dir' && tar -xf - -C '$remote_dir'"
ssh "${ssh_args[@]}" "$DEPLOY_HOST" "bash '$remote_dir/rollout.sh' '$stage' '$GITHUB_SHA'"
