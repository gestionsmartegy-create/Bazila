#!/usr/bin/env bash
# Prépare le VPS partagé pour BAZILA staging. Idempotent. À lancer en root.
# - utilisateur de déploiement `bazila` (groupe docker), /opt/bazila
# - import des sites Caddy sans toucher au bloc existant
# - UFW : 80/443 (Caddy sert déjà chuckoumar.tech)
set -euo pipefail

id -u bazila >/dev/null 2>&1 || useradd -m -s /bin/bash -G docker bazila
install -d -o bazila -g bazila -m 755 /opt/bazila /opt/bazila/www
install -d -m 755 /etc/caddy/sites

# Sauvegarde puis import additif dans le Caddyfile
[ -e "/etc/caddy/Caddyfile.bak.$(date +%F)" ] || cp /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.bak.$(date +%F)"
grep -q '^import /etc/caddy/sites/\*.caddy' /etc/caddy/Caddyfile || printf '\nimport /etc/caddy/sites/*.caddy\n' >> /etc/caddy/Caddyfile

# L'utilisateur bazila peut recharger Caddy, et rien d'autre en sudo
cat > /etc/sudoers.d/bazila-caddy <<'SUDO'
bazila ALL=(root) NOPASSWD: /usr/bin/systemctl reload caddy, /usr/bin/install -m 644 -o root -g root /opt/bazila/caddy/bazila-staging.caddy /etc/caddy/sites/bazila-staging.caddy
SUDO
chmod 440 /etc/sudoers.d/bazila-caddy

ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null

echo "Provision OK. Déposer la clé de déploiement dans /home/bazila/.ssh/authorized_keys et .env.staging dans /opt/bazila."
