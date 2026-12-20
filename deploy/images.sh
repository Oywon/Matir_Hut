#!/usr/bin/env bash
set -euo pipefail
: "${GITHUB_SHA:?expected commit}"
[[ $GITHUB_SHA =~ ^[a-f0-9]{40}$ ]]
tag=sha-$GITHUB_SHA
api=matir-api:$tag
case "$1" in
  build)
    docker build -f deploy/Dockerfile.api -t "$api" .
    docker build -f deploy/Dockerfile.worker --build-arg "API_IMAGE=$api" -t "matir-worker:$tag" .
    docker build -f deploy/Dockerfile.web -t "matir-web:$tag" .
    ;;
  push)
    for image in api worker web; do
      remote="${IMAGE_PREFIX:?set registry prefix}-$image:$tag"
      docker tag "matir-$image:$tag" "$remote"
      docker push "$remote"
    done
    ;;
  *) exit 2 ;;
esac
