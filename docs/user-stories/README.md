# User stories

Source de vérité des issues GitHub. Un fichier par périmètre, une story par bloc `###`.

## Format

```markdown
### US-ACH-001 · Parcourir le catalogue
labels: role:acheteur, epic:catalogue, P0
milestone: M2 · Acheteur : Catalogue & Panier
figma: 11:4058 330:19237

**En tant que** acheteuse, **je veux** … **afin de** …

#### Critères d'acceptation
- Étant donné … quand … alors …

#### Notes
…
```

- **Identifiant** stable : `US-<PÉRIMÈTRE>-<n°>`. Ne jamais renuméroter ; une story abandonnée reste dans le fichier avec la mention « Abandonnée ».
- **Tâches techniques** : même format avec un identifiant `API-<PÉRIMÈTRE>-<n°>` ; elles reçoivent le label `type:tech`.
- **labels** : un `role:*`, un `epic:*`, une priorité `P0` (MVP), `P1`, `P2`. Les labels sont créés à la volée par le script.
- **milestone** : nom exact, créé à la volée si absent.
- **figma** : un ou plusieurs nœuds (`section:id`). Le script génère les liens.
- **Notes techniques (PWA)** : sous-section optionnelle qui traduit la story en contraintes de plateforme, conformément à l'[ADR 001](../decisions/001-pwa.md).

## Fichiers

| Fichier | Périmètre | Préfixes |
|---|---|---|
| `transverse.md` | Onboarding, authentification, profil, paramètres, notifications | `US-ONB`, `US-AUTH`, `US-PROF`, `US-NOTIF` |
| `acheteur.md` | Parcours acheteur, du catalogue à l'évaluation | `US-ACH` |
| `producteur.md` | Tableau de bord, produits, offres, revenus, retrait, label, prix du marché | `US-PROD` |
| `franchise.md` | Kiosque : Click & Collect, stock, rapport, prix, label, vente au comptoir | `US-FRA` |
| `admin.md` | Back-office : KPI, analytiques, KYC, litiges, utilisateurs, paramètres | `US-ADM` |
| `admin-web.md` | Administration web (ordinateur) : 12 rubriques du Figma admin et tâches API | `US-WEB`, `API-WEB` |
| `mobile.md` | Applications Android et iOS (Capacitor, ADR 003) et tâches API | `US-MOB`, `API-MOB` |

## Milestones

| Milestone | Contenu |
|---|---|
| M0 · Socle & Onboarding | Squelette PWA (manifeste, service worker, TWA), design system, splash, choix du profil, OTP, installation |
| M1 · Authentification & Profil | Remember me, PIN, biométrie, multi-compte, profil, KYC, réglages |
| M2 · Acheteur : Catalogue & Panier | Catalogue, recherche, fiche produit, favoris, panier, adresses |
| M3 · Acheteur : Paiement & Suivi | Mobile money, suivi commande, Click & Collect, historique |
| M4 · Acheteur : Négociation & Avis | Négociation B2B, évaluation, centre de notifications |
| M5 · Producteur : Publier & Vendre | Dashboard, création produit, offres, négociation |
| M6 · Producteur : Revenus & Label | Historique, revenus, retrait, label, prix du marché |
| M7 · Franchisé : Kiosque | Dashboard kiosque, Click & Collect, stock, rapport, vente comptoir |
| M8 · Admin : Back-office | KPI, analytiques, validation KYC, litiges, utilisateurs, paramètres |
| M10 · Admin web : socle et rubriques existantes | App web `apps/admin`, connexion, menu, vue d'ensemble, utilisateurs, KYC, litiges, paramètres, rôles internes |
| M11 · Admin web : trésorerie, réseau et gouvernance | Transactions, validation des retraits (double approbation), kiosques, support, accès & rôles, sécurité, rapports |
| M12 · Mobile : préparation du code | Cible de build native, appareil identifié sans cookie, origines natives |
| M13 · Mobile : applications Android et iOS | Capacitor, stockage sécurisé, push natif, biométrie, liens profonds, mise à jour imposée |
| M14 · Mobile : publication | Compte de démonstration, fiches store, signature et CI, Play Store puis App Store |

## Synchronisation

```bash
python3 scripts/sync_issues.py --dry-run   # aperçu
python3 scripts/sync_issues.py             # crée / met à jour
```

## Points à trancher en revue

Questions ouvertes signalées dans les stories (section « Notes ») :

| Story | Question |
|---|---|
| US-ACH-007 | ~~Prestataire de paiement~~ Tranché : Wave Business en direct, Orange Money / Free Money en P2 ([ADR 002](../decisions/002-stack-technique.md)). |
| US-PROF-003, US-PROD-011 | Plafond de retrait avant validation KYC (placeholder 100 000 FCFA / mois). |
| US-ACH-007 | Plafond du paiement à la livraison (placeholder 50 000 FCFA). |
| US-ACH-005 | Frais de livraison : forfait 1 500 FCFA ou grille par zone ? |
| US-PROD-009 / US-PROD-010 | Fusionner « Historique des ventes » et « Mes revenus » en un seul écran à deux onglets ? |
| US-FRA-007 | Vente au comptoir : story déduite des KPI du dashboard, pas d'écran. Garder ? |
| US-ADM-005, US-ADM-006 | Gestion des utilisateurs et paramètres : pas d'écran dans les maquettes. Garder ? |
| US-ADM-004 | Ouverture d'un litige par l'acheteur : à ajouter dans le parcours Acheteur. |
| US-PROD-013 | Source des prix du marché : saisie admin, import, partenaire ? |
| US-ADM-002 | Définition d'un utilisateur « actif ». |
| Transverse | Numéro de support BAZILA (appel / WhatsApp) cité dans US-AUTH-005. |
