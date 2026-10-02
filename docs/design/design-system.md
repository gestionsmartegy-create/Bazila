# Design System BAZILA

Extrait du bloc « Design System BAZILA » présent sous chaque section des maquettes Figma (v2.0, juillet 2025). Police unique : **Inter**.

## Logo

Nouveau logo fourni par le propriétaire le 2026-10-02 (`brand/logo-source.jpg`) : un triangle formé de **trois paires de barres** (une longue à l'extérieur, une courte à l'intérieur), en symétrie de rotation d'ordre 3, avec le mot-symbole **BAZILA** en capitales grasses. Il remplace la feuille des maquettes v2.0 : les écrans Figma ne sont pas à jour sur ce point.

| Fichier | Usage |
|---|---|
| `brand/bazila-mark.svg` | Marque seule, hérite de `currentColor` |
| `brand/bazila-lockup.svg` | Marque + mot-symbole, vertical |
| `brand/bazila-icon.svg` | Icône PWA : marque blanche sur vert `#0B6B3A`, marge compatible « maskable » |
| `brand/logo-source.jpg` | Original reçu |

Règles : noir `#1D1D1F` ou blanc selon le fond, vert `primary` autorisé pour le favicon et les petites tailles ; jamais d'autre couleur ; zone de protection d'au moins une épaisseur de barre ; taille minimale 24 px pour la marque seule. Le composant React est `BrandMark` dans `packages/ui`.

Les SVG sont une vectorisation fidèle mais manuelle du JPG. Si le fichier vectoriel d'origine (AI, SVG, PDF) existe, le substituer sans changer les noms de fichiers.

## Couleurs

| Token | Hex | Usage |
|---|---|---|
| `primary-green` | `#00A550` | Actions, CTA principaux, succès, badge « Certifié BAZILA » |
| `gold` | `#FFB800` | Alertes, prix, label BAZILA, étoiles de notation |
| `destructive` | `#FF3B30` | Annuler, refuser, danger, suppression |
| `blue` | `#007AFF` | Liens, information, navigation, Wave |
| `background` | `#F2F2F7` | Fond d'application (style iOS) |
| `text-primary` | `#1D1D1F` | Titres, corps principal |
| `text-secondary` | `#6E6E73` | Labels, sous-titres, métadonnées |
| `surface` | `#FFFFFF` | Cartes, feuilles, champs |

Couleur de marque dominante dans les écrans : vert foncé `#0B6B3A` environ pour le splash et les cartes « hero » (solde, statut de livraison). À confirmer dans Figma avant implémentation.

## Typographie (Inter)

| Style | Graisse | Taille | Exemple |
|---|---|---|---|
| Display | 800–900 | 28–44px | « Bonjour » |
| Title 1 | 700–800 | 22–28px | « Mon tableau de bord » |
| Title 2 | 700 | 18–22px | « Mes produits » |
| Body | 400–600 | 15–17px | « Tomates fraîches » |
| Caption | 500–700 | 11–13px | « FCFA/kg · Niayes » |
| Price | 900 | 24–48px | « 175 000 » |
| Badge | 700, majuscules | 10–12px | « EN VENTE » |

## Espacements et composants

| Propriété | Valeur |
|---|---|
| Page padding | 20px |
| Card radius | 16–24px |
| Button radius | 14–16px |
| Pill radius | 100px |
| CTA height | 52–56px |
| List item height | 60–72px |
| Icon button size | 40–44px |
| Gap cards | 10–12px |
| Section gap | 24–32px |
| Toggle size | 51×31px |
| Largeur écran de référence | 375px (iPhone), hauteur 812–874px |

## Principes UX inclusifs

Public cible : producteurs ruraux, parfois peu lettrés, connexions mobiles instables. Ces principes sont des **exigences**, pas des recommandations.

- Un seul CTA principal par écran.
- Boutons d'au moins 56px de hauteur.
- Icône + texte sur chaque action.
- Bouton vocal 🔊 sur chaque écran clé (lecture des consignes dans la langue de l'utilisateur).
- Sélecteur +/− au lieu du clavier pour les quantités et les prix.
- Vert = confirmer, rouge = annuler. Jamais l'inverse.
- Feedback immédiat à chaque tap (état pressé, toast, vibration).
- Zéro jargon technique.
- Biométrie (empreinte) pour la connexion rapide, PIN en secours, SMS en dernier recours.
- Changement de rôle (Producteur ⇄ Acheteur) en 2 taps.
- Onboarding vocal disponible.
- Confirmation par SMS pour les paiements.
- Langues : Wolof, Français, Pulaar, Sérère.

## Navigation

Barre d'onglets Acheteur (5 entrées) : Accueil · Chercher · Panier · Commandes · Profil.
Barre d'onglets Producteur (5 entrées, lue sur les maquettes) : Accueil · Produits · Offres · Revenus · Profil.

## Icônes et illustrations

Les maquettes utilisent des emojis comme pictogrammes (🍅 🧅 🌾 🏪 🚚). À remplacer par un jeu d'icônes cohérent à l'implémentation, en conservant la couleur et la lisibilité à 24px minimum.

## Contraintes de plateforme (PWA)

Décision : [ADR 001 · PWA](../decisions/001-pwa.md). Conséquences pour le design :

- Prévoir l'écran et le tutoriel d'installation (Android : prompt natif ; iOS : « Partager → Sur l'écran d'accueil »).
- Les invites biométriques sont celles du système (feuille Face ID, boîte empreinte Android) : ne pas les redessiner, seulement l'écran qui les précède.
- Toute action critique doit avoir un état « hors ligne » ou « en attente de réseau » visible, avec file d'attente et reprise automatique.
- Le push n'est pas garanti sur iOS : chaque notification critique a un équivalent SMS.
- Hauteur utile variable (barre d'adresse Safari, encoche) : les CTA en bas d'écran respectent `env(safe-area-inset-bottom)` et ne sont jamais masqués.
- Budget de poids : images produit en WebP/AVIF, tailles servies selon l'écran, pas de police hors Inter.
