#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
compose=(docker compose --env-file .env.local -f compose.staging.yml -f compose.demo.yml -f compose.dev.yml)
if [[ "${1:-}" == start ]]; then
  "${compose[@]}" build api worker caddy
  if [[ ${CACHED_MINIO:-false} != true ]]; then "${compose[@]}" build minio; fi
  "${compose[@]}" up -d --wait postgres minio redis
  "${compose[@]}" run --rm --no-deps init-storage
  "${compose[@]}" run --rm --no-deps migrate
  "${compose[@]}" up --no-build --wait --wait-timeout 150 -d
else
  "${compose[@]}" "$@"
fi
