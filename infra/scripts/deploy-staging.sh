#!/usr/bin/env bash
# Exécuté sur le VPS par GitHub Actions (utilisateur bazila) après rsync de la PWA et push de l'image.
set -euo pipefail
cd /opt/bazila
export API_TAG="${1:-staging}"
sudo /usr/bin/install -m 644 -o root -g root /opt/bazila/caddy/bazila-staging.caddy /etc/caddy/sites/bazila-staging.caddy
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || true
sudo /usr/bin/systemctl reload caddy
docker compose -f docker-compose.staging.yml pull --quiet
docker compose -f docker-compose.staging.yml up -d --remove-orphans
docker image prune -f >/dev/null
echo "Déployé : API $API_TAG"
