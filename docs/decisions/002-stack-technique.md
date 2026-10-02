# ADR 002 · Stack technique

**Statut** : acceptée · **Date** : 2026-10-02 · **Décideur** : product owner BAZILA · **Dépend de** : [ADR 001 · PWA](001-pwa.md)

## Contexte

L'application est une PWA (ADR 001). Il faut une stack qui tienne le budget de performance (300 Ko de JS, interactif en < 5 s sur Android Go en 3G), qui serve un seul code pour l'app mobile, le kiosque et l'admin, qui couvre OTP SMS, PIN, WebAuthn, Web Push, webhooks de paiement et règles métier paramétrables, et qui reste entretenable par une équipe réduite. Les maquettes Figma sont exploitées via le MCP Figma, qui génère du React et du Tailwind.

## Décisions

### Langage et organisation

- **TypeScript** de bout en bout. Les schémas **Zod** décrivent les entités une fois et servent à la validation API, aux formulaires et aux types partagés.
- **Monorepo pnpm workspaces + Turborepo** :
  - `apps/pwa` : l'application (acheteur, producteur, franchisé, admin par routes et code splitting par rôle)
  - `apps/api` : l'API
  - `packages/shared` : schémas Zod, types, constantes métier
  - `packages/ui` : composants du design system
  - `infra/` : Docker Compose, Caddy, scripts de déploiement

### Front PWA

| Besoin | Choix |
|---|---|
| Framework | **React 19 + Vite** en SPA. Pas de SSR : l'app est derrière une authentification et doit vivre hors ligne. |
| PWA | **vite-plugin-pwa** (Workbox) : manifeste, précache du shell, stratégies de cache par route, mise à jour avec invite « Nouvelle version disponible ». |
| Style | **Tailwind CSS** avec les tokens du [design system](../design/design-system.md) en configuration ; composants maison sur **Radix UI** (approche shadcn/ui) pour l'accessibilité. |
| Données | **TanStack Query** avec persistance IndexedDB (cache hors ligne, rejeu des mutations), **TanStack Router** (routes typées, garde par rôle). |
| Formulaires | React Hook Form + Zod. |
| i18n | **i18next** : wolof, français, pulaar, sérère. Bouton vocal 🔊 sur fichiers audio préenregistrés mis en cache. |
| Cartes | **Leaflet + OpenStreetMap**. |
| Graphiques | Recharts, chargé à la demande sur les écrans Revenus et Admin. |
| QR | `qrcode` pour la génération ; `BarcodeDetector` avec repli jsQR pour le scan. |
| Play Store | **Bubblewrap** pour la Trusted Web Activity. |

### API

| Besoin | Choix |
|---|---|
| Serveur | **Fastify** sur **Node 22 LTS**, validation Zod via `fastify-type-provider-zod`, OpenAPI généré. |
| Base de données | **PostgreSQL 16** + **Drizzle ORM** (schéma en TypeScript, migrations SQL versionnées). |
| Jobs et planification | **pg-boss** (file d'attente dans Postgres) : expiration des offres, relances Click & Collect, envoi SMS et push, rapports journaliers, exports. Pas de Redis. |
| Authentification | Maison : OTP SMS, PIN haché **argon2id**, passkeys via **SimpleWebAuthn**, JWT d'accès 15 min + refresh token rotatif en cookie `HttpOnly; Secure; SameSite=Lax`, multi-compte par appareil. |
| Push | **web-push** (VAPID). |
| Fichiers | Stockage S3-compatible : **Garage** (dxflrs/garage) auto-hébergé au MVP, nœud unique, avec sauvegarde externe quotidienne ; migration vers un stockage objet managé si le volume de photos KYC/produits l'exige. MinIO était prévu, mais ses images Docker publiques ne sont plus distribuées (constaté au déploiement du 2026-10-02). |
| Paiements | **Wave Business API** en direct (voir ci-dessous). |
| SMS | Fournisseur à valider par un test de délivrabilité au Sénégal (API Orange SMS ou agrégateur local). Abstraction `SmsProvider` pour en changer sans toucher au métier. |
| Observabilité | **Sentry** front et back, logs structurés **pino**, métriques de base exposées pour Uptime Kuma. |

### Paiements : Wave Business en direct

- **Encaissement** : Checkout API (`POST /v1/checkout/sessions` avec `amount` en XOF entier, `success_url`, `error_url`, `client_reference` = référence de commande) ; l'utilisateur est renvoyé vers `wave_launch_url` puis vers la PWA. Le statut final est confirmé par **webhook** côté serveur, jamais par l'URL de retour seule.
- **Retraits producteurs** : Payout API (`POST /v1/payout`, `GET /v1/payout/:id`, lots via `POST /v1/payout-batch`, annulation `POST /v1/payout/:id/reverse`), destinataire identifié par numéro mobile.
- **Sécurité** : clés API par périmètre gérées dans le portail Wave Business, signature HMAC des requêtes activée, liste blanche d'IP du VPS, idempotence par `client_reference`.
- **Contraintes** : pas de bac à sable documenté, les tests se font avec de petits montants réels sur un compte dédié. L'ouverture du compte exige une validation KYB (pièce d'identité du gérant, NINEA, extrait RCCM), 3 à 7 jours ouvrés : **à lancer dès maintenant**.
- **Conséquence produit** : au MVP, les moyens de paiement sont **Wave** et **paiement à la livraison**. Orange Money et Free Money passent en P2 et seront ajoutés via l'API Orange Money ou un agrégateur derrière la même abstraction `PaymentProvider`.

### Hébergement : Hostinger

**État réel au 2026-10-02.** Le VPS fourni (`srv1805661`, Ubuntu 24.04) est un KVM 1 : 1 vCPU, 4 Go de RAM, 50 Go NVMe, 2 Go de swap. Il héberge déjà un autre projet du propriétaire (« chuck-stack » : n8n, Postgres pgvector, workers vidéo, environ 1,2 Go de RAM) derrière un **Caddy installé comme service système** servant `chuckoumar.tech`. UFW refuse tout en entrée sauf SSH.

**Décision.**

- **Staging BAZILA sur ce VPS, en cohabitation.** Stack Docker Compose isolée (`/opt/bazila`), réseau Docker interne, aucun port publié : `api`, `postgres`, `garage`. Caddy système reste l'unique point d'entrée ; on **ajoute** des blocs de site au Caddyfile sans toucher au bloc existant, après sauvegarde du fichier.
- **Production sur un VPS dédié** (KVM 2 minimum : 2 vCPU, 8 Go) commandé à l'approche du lancement. La même stack Compose et le même pipeline s'y déploient sans changement de code.
- **Domaines de staging** : le propriétaire n'a pas la main sur les DNS de `chuckoumar.tech`. On utilise **sslip.io**, service DNS public gratuit qui encode l'IP dans le nom : `bazila.2-24-110-184.sslip.io` (PWA) et `api-bazila.2-24-110-184.sslip.io` (API). HTTPS indispensable (passkeys, service worker, caméra, push exigent un contexte sécurisé) : Caddy obtient les certificats via Let's Encrypt avec repli ZeroSSL. Limites : sslip.io n'est pas dans la Public Suffix List, les quotas Let's Encrypt sont partagés avec les autres utilisateurs du service ; les passkeys de staging sont liées à ce nom et ne seront pas transférables. Le domaine définitif arrive avec la production.
- Limites de ressources Compose : API 512 Mo, Postgres 512 Mo, Garage 256 Mo, pour ne jamais asphyxier n8n.
- La PWA est servie par Caddy (fichiers statiques, Brotli, cache long sur les assets hachés). Cloudflare en proxy gratuit reste recommandé pour la production.
- **Sauvegardes** : `pg_dump` quotidien et copie des objets Garage vers un stockage externe au VPS, en plus des sauvegardes hebdomadaires Hostinger. Test de restauration mensuel avant la mise en production.
- **Environnements** : `dev` en local via Docker Compose ; `staging` sur ce VPS ; `prod` sur le VPS dédié. Déploiement par **GitHub Actions** : build des images, push vers GHCR, `docker compose pull && up -d` via SSH.
- **Secrets** : fichiers `.env` sur le VPS, hors Git ; clés Wave et SMS uniquement sur `prod`.

### Qualité

- **Vitest** (unitaire), **Playwright** en émulation mobile (parcours critiques : OTP, publication produit, commande, retrait), **Lighthouse CI** avec budgets de performance bloquants en PR.
- Lint et format : ESLint + Prettier. Commits conventionnels. Une PR = une ou plusieurs issues fermées.

## Alternatives écartées

- **Next.js** : SSR inutile derrière authentification, bundle plus lourd, complexité de déploiement.
- **Supabase** : excellent pour démarrer, mais l'auth OTP + PIN + WebAuthn + multi-compte et les webhooks de paiement auraient exigé un second service ; deux systèmes à entretenir.
- **NestJS + Prisma** : même architecture, plus structurant mais plus verbeux ; réévaluer si l'équipe grandit.
- **Agrégateurs de paiement** (PayDunya, CinetPay, Bizao) : couverture multi-opérateurs immédiate, mais commission supplémentaire et dépendance ; le propriétaire préfère Wave en direct, dominant au Sénégal, avec abstraction pour ajouter les autres.
- **Cloudflare Pages + Fly.io + Neon** : coût quasi nul et CDN natif, mais le propriétaire préfère centraliser sur Hostinger, où il a déjà un VPS.

## Conséquences

- Les stories US-ACH-007 et US-PROD-011 sont ajustées : Wave et espèces au MVP, Orange Money et Free Money en P2.
- Démarrer immédiatement : ouverture du compte Wave Business (KYB), choix du fournisseur SMS par test réel, réservation du domaine et du VPS.
- Le milestone M0 commence par le squelette du monorepo, Docker Compose, la CI et le pipeline de déploiement.
