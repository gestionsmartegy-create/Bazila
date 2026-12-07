# BAZILA MARKET

Marketplace agricole mobile pour le Sénégal. Les producteurs vendent leur récolte, les acheteurs (particuliers et professionnels) achètent et négocient, les franchisés gèrent des kiosques de retrait, et l'équipe BAZILA administre la plateforme.

Ce dépôt porte **le produit** : cadrage, maquettes, user stories, puis le code de l'application.

## Organisation

| Dossier | Contenu |
|---|---|
| `apps/pwa` | Application PWA (React + Vite + Tailwind). Un seul code pour acheteur, producteur, franchisé et admin |
| `apps/admin` | Administration web pour ordinateur (« BAZILA Control Room », Figma admin web). Un site, pas une PWA ; connexion de l'équipe par téléphone + OTP + PIN |
| `apps/api` | API Fastify + PostgreSQL (Drizzle). Migrations dans `apps/api/drizzle` |
| `packages/shared` | Schémas Zod et règles métier partagés (rôles, FCFA, téléphone, statuts, paramètres) |
| `packages/ui` | Tokens Tailwind du design system et composants de base |
| `infra/` | Docker Compose dev et staging, config Caddy, scripts de provisioning et de déploiement |
| `docs/design/` | Design system, inventaire des 54 écrans avec leurs identifiants Figma, exports PNG des maquettes |
| `docs/user-stories/` | User stories par périmètre. **Source de vérité** des issues GitHub |
| `docs/decisions/` | Architecture Decision Records. [ADR 001](docs/decisions/001-pwa.md) : l'app est une PWA. [ADR 002](docs/decisions/002-stack-technique.md) : stack TypeScript, React + Vite, Fastify + Postgres, Wave, Hostinger |
| `scripts/sync_issues.py` | Crée ou met à jour les issues GitHub à partir des user stories |
| `.github/ISSUE_TEMPLATE/` | Gabarit d'issue « User story » |

## Maquettes

Fichier Figma : [BAZILA APP (Copy)](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-) — 54 écrans, 7 sections, 5 profils (Producteur, Acheteur, Franchisé, Admin, Agent de livraison implicite).

Pour les rôles Acheteur, Producteur et Franchisé, la référence est la frame native [Group 45](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-14922). Voir [`docs/design/screens.md`](docs/design/screens.md) pour la liste complète et [`docs/design/design-system.md`](docs/design/design-system.md) pour les tokens.

## Démarrer en local

Prérequis : Node 22.9+, Docker. pnpm est fourni par Corepack.

```bash
corepack enable
pnpm install
pnpm db:up                 # Postgres + Garage (S3) en conteneurs
pnpm s3:init               # bucket et clé S3 de dev (une fois)
cp .env.example apps/api/.env  # lu automatiquement par l'API (`pnpm dev`, `seed:demo`)
pnpm --filter @bazila/api db:migrate
pnpm --filter @bazila/api seed:demo   # facultatif : données de démo
pnpm --filter @bazila/shared build    # l'API et Vite importent `@bazila/shared/dist`
pnpm dev                   # API sur :3001, PWA sur :5173, administration web sur :5174 (proxy /api → API)
```

L'API charge `apps/api/.env` via `--env-file-if-exists` (Node ≥ 22.9) ; sans ce fichier, elle démarre en mémoire et logue « DATABASE_URL absent ». Une variable exportée dans le shell avant `pnpm dev` est transmise par Turbo et l'emporte sur le fichier (par exemple `PORT=3011 pnpm dev`).

Vérifications : `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. La CI rejoue les mêmes commandes et vérifie le budget JS (< 300 Ko gzip au premier chargement).

## Déploiement

- **Staging** : chaque push sur `main` construit l'image `ghcr.io/gestionsmartegy-create/bazila-api`, publie la PWA et l'administration web par rsync et relance la stack Compose sur le VPS Hostinger partagé (voir [ADR 002](docs/decisions/002-stack-technique.md)). URLs : https://bazila.2-24-110-184.sslip.io (PWA), https://admin.bazila.sn (administration web ; l’ancienne adresse admin-bazila.2-24-110-184.sslip.io y redirige) et https://api-bazila.2-24-110-184.sslip.io (API).
- **Production** : VPS dédié, même stack, domaine définitif. À venir.

## Workflow produit

1. Une user story est écrite ou modifiée dans `docs/user-stories/*.md` avec un identifiant stable (`US-ACH-003`).
2. `python3 scripts/sync_issues.py` crée l'issue GitHub correspondante, ou met à jour son corps si elle existe déjà. Labels et milestone viennent des métadonnées de la story.
3. Le développement se fait milestone par milestone. Chaque PR référence ses issues (`Closes #12`).
4. Les retours terrain reviennent dans le markdown, puis dans les issues via le script.

```bash
# dry-run : affiche ce qui serait créé/mis à jour
python3 scripts/sync_issues.py --dry-run
# synchronisation réelle (nécessite `gh auth login`)
python3 scripts/sync_issues.py
# un seul fichier
python3 scripts/sync_issues.py docs/user-stories/acheteur.md
```

## Statut

- [x] Maquettes v2.0 (juillet 2025, générées avec Manus, importées dans Figma)
- [x] Design system extrait
- [x] User stories Transverse (onboarding, auth, profil) et Acheteur, avec notes techniques PWA
- [x] Plateforme : PWA + TWA Play Store ([ADR 001](docs/decisions/001-pwa.md))
- [x] User stories Producteur, Franchisé, Admin
- [ ] Revue des 58 user stories par le propriétaire du produit (voir « Points à trancher » dans `docs/user-stories/README.md`)
- [x] Stack technique : React + Vite PWA, Fastify + PostgreSQL + Drizzle, Wave Business API, VPS Hostinger ([ADR 002](docs/decisions/002-stack-technique.md))
- [ ] Compte Wave Business (KYB), fournisseur SMS, domaine et VPS
- [x] M0 démarré : monorepo, design system Tailwind, API et PWA squelettes, Compose, CI et déploiement staging
- [ ] Développement M0 → M8
