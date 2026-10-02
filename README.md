# BAZILA MARKET

Marketplace agricole mobile pour le Sénégal. Les producteurs vendent leur récolte, les acheteurs (particuliers et professionnels) achètent et négocient, les franchisés gèrent des kiosques de retrait, et l'équipe BAZILA administre la plateforme.

Ce dépôt porte **le produit** : cadrage, maquettes, user stories, puis le code de l'application.

## Organisation

| Dossier | Contenu |
|---|---|
| `docs/design/` | Design system, inventaire des 54 écrans avec leurs identifiants Figma, exports PNG des maquettes |
| `docs/user-stories/` | User stories par périmètre. **Source de vérité** des issues GitHub |
| `docs/decisions/` | Architecture Decision Records. [ADR 001](docs/decisions/001-pwa.md) : l'app est une PWA. [ADR 002](docs/decisions/002-stack-technique.md) : stack TypeScript, React + Vite, Fastify + Postgres, Wave, Hostinger |
| `scripts/sync_issues.py` | Crée ou met à jour les issues GitHub à partir des user stories |
| `.github/ISSUE_TEMPLATE/` | Gabarit d'issue « User story » |

## Maquettes

Fichier Figma : [BAZILA APP (Copy)](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-) — 54 écrans, 7 sections, 5 profils (Producteur, Acheteur, Franchisé, Admin, Agent de livraison implicite).

Pour les rôles Acheteur, Producteur et Franchisé, la référence est la frame native [Group 45](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-14922). Voir [`docs/design/screens.md`](docs/design/screens.md) pour la liste complète et [`docs/design/design-system.md`](docs/design/design-system.md) pour les tokens.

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
- [ ] Développement M0 → M4
