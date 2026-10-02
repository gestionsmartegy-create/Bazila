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
- **labels** : un `role:*`, un `epic:*`, une priorité `P0` (MVP), `P1`, `P2`. Les labels sont créés à la volée par le script.
- **milestone** : nom exact, créé à la volée si absent.
- **figma** : un ou plusieurs nœuds (`section:id`). Le script génère les liens.
- **Notes techniques (PWA)** : sous-section optionnelle qui traduit la story en contraintes de plateforme, conformément à l'[ADR 001](../decisions/001-pwa.md).

## Fichiers

| Fichier | Périmètre | Préfixes |
|---|---|---|
| `transverse.md` | Onboarding, authentification, profil, paramètres, notifications | `US-ONB`, `US-AUTH`, `US-PROF`, `US-NOTIF` |
| `acheteur.md` | Parcours acheteur, du catalogue à l'évaluation | `US-ACH` |
| `producteur.md` | À écrire | `US-PROD` |
| `franchise.md` | À écrire | `US-FRA` |
| `admin.md` | À écrire | `US-ADM` |

## Milestones

| Milestone | Contenu |
|---|---|
| M0 · Socle & Onboarding | Squelette PWA (manifeste, service worker, TWA), design system, splash, choix du profil, OTP, installation |
| M1 · Authentification & Profil | Remember me, PIN, biométrie, multi-compte, profil, KYC, réglages |
| M2 · Acheteur : Catalogue & Panier | Catalogue, recherche, fiche produit, favoris, panier, adresses |
| M3 · Acheteur : Paiement & Suivi | Mobile money, suivi commande, Click & Collect, historique |
| M4 · Acheteur : Négociation & Avis | Négociation B2B, évaluation, centre de notifications |

## Synchronisation

```bash
python3 scripts/sync_issues.py --dry-run   # aperçu
python3 scripts/sync_issues.py             # crée / met à jour
```
