#!/usr/bin/env bash
# Exécuté sur le VPS par GitHub Actions (utilisateur bazila) après rsync de la PWA et push de l'image.
set -euo pipefail
cd /opt/bazila
export API_TAG="${1:-staging}"
sudo /usr/bin/install -m 644 -o root -g root /opt/bazila/caddy/bazila-staging.caddy /etc/caddy/sites/bazila-staging.caddy
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || true
sudo /usr/bin/systemctl reload caddy
docker compose --env-file /opt/bazila/.env.staging -f docker-compose.staging.yml pull --quiet
docker compose --env-file /opt/bazila/.env.staging -f docker-compose.staging.yml up -d --remove-orphans
set -a; . /opt/bazila/.env.staging; set +a
GARAGE_COMPOSE="docker compose --env-file /opt/bazila/.env.staging -f docker-compose.staging.yml" bash /opt/bazila/garage-init.sh
docker image prune -f >/dev/null
echo "Déployé : API $API_TAG"
