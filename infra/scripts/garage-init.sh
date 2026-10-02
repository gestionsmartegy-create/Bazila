#!/usr/bin/env bash
# Initialise Garage (layout, bucket, clé) depuis l'hôte, de façon idempotente.
# L'image Garage ne contient pas de shell : on pilote le binaire via `docker compose exec`.
# Variables : GARAGE_COMPOSE (ex. "docker compose -f infra/docker-compose.dev.yml"),
#             S3_BUCKET, S3_ACCESS_KEY (GK + 24 hex), S3_SECRET_KEY (64 hex).
set -euo pipefail
: "${GARAGE_COMPOSE:=docker compose -f infra/docker-compose.dev.yml}"
: "${S3_BUCKET:=bazila}"
: "${S3_ACCESS_KEY:=GK0123456789abcdef01234567}"
: "${S3_SECRET_KEY:=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef}"
g() { $GARAGE_COMPOSE exec -T -e RUST_LOG=warn garage /garage "$@"; }

for _ in $(seq 1 20); do g status >/dev/null 2>&1 && break; sleep 1; done

if g status | grep -q "NO ROLE ASSIGNED"; then
  node_id=$(g node id -q | cut -d@ -f1)
  g layout assign -z dc1 -c 20G "$node_id" >/dev/null
  g layout apply --version 1 >/dev/null
fi
g bucket info "$S3_BUCKET" >/dev/null 2>&1 || g bucket create "$S3_BUCKET" >/dev/null
g key info "$S3_ACCESS_KEY" >/dev/null 2>&1 || g key import --yes -n bazila-api "$S3_ACCESS_KEY" "$S3_SECRET_KEY" >/dev/null
g bucket allow --read --write --owner "$S3_BUCKET" --key "$S3_ACCESS_KEY" >/dev/null
echo "garage prêt : bucket $S3_BUCKET, clé $S3_ACCESS_KEY"
