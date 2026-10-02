# Inventaire des écrans

Fichier Figma : [BAZILA APP (Copy)](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-) · clé `R1lxA9BI1m6IHVpzjzS5UN` · page unique `0:1`.

## Référence par rôle

**Pour Acheteur, Producteur et Franchisé, la référence de design est la frame native « Group 45 »** ([330:14922](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-14922)) : trois planches d'écrans 375px reconstruits en calques Figma natifs (auto-layout, composants, textes éditables), exploitables avec `get_design_context`.

| Planche | Export |
|---|---|
| Acheteur (fond vert) | ![](screenshots/native-acheteur.png) |
| Producteur (fond rose) | ![](screenshots/native-producteur.png) |
| Franchisé (fond beige) | ![](screenshots/native-franchise.png) |

Les **sept maquettes desktop** importées depuis le site Manus avec html.to.design (frames 1920px « 1920w default ») restent la référence pour **Onboarding, Authentification, Profil & Paramètres et Admin**, qui n'ont pas d'équivalent natif. Pour les trois rôles, elles ne servent que de contexte (texte d'origine, bloc Design System) ; en cas d'écart, la planche native fait foi.

Export PNG de chaque section : `docs/design/screenshots/`.

## Onboarding

Nœud section : [2:149](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-149) · 4 écrans · Inscription, choix du profil, OTP SMS · ![](screenshots/01-onboarding.png)

| # | Écran | Nœud Figma |
|---|---|---|
| 01 | Splash | [2:182](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-182) |
| 02 | Choix du profil | [2:245](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-245) |
| 03 | Numéro de téléphone | [2:343](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-343) |
| 04 | Vérification OTP | [2:448](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-448) |

## Authentification

Nœud section : [2:1184](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-1184) · 8 écrans · Remember Me, biométrie, PIN, multi-compte, switch de rôle, création de profil · ![](screenshots/02-authentification.png)

| # | Écran | Nœud Figma |
|---|---|---|
| 01 | Bon retour (Remember Me) | [2:1195](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-1195) |
| 02 | Saisie du PIN | [2:1299](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-1299) |
| 03 | Configurer l'empreinte | [2:1376](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-1376) |
| 04 | Nouveau téléphone | [2:1445](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-1445) |
| 05 | Compte bloqué | [2:1514](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-1514) |
| 06 | Changer de profil | [2:1569](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-1569) |
| 07 | Mes comptes | [2:1668](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-1668) |
| 08 | Créer mon profil | [2:1758](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-1758) |

## Profil & Paramètres

Nœud section : [2:2569](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-2569) · 7 écrans · Vue profil, édition, KYC, localisation, notifications, confidentialité · ![](screenshots/03-profil-parametres.png)

| # | Écran | Nœud Figma |
|---|---|---|
| 01 | Mon profil | [2:2579](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-2579) |
| 02 | Modifier le profil | [2:2796](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-2796) |
| 03 | Vérification KYC | [2:2888](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-2888) |
| 04 | Mon exploitation | [2:2985](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-2985) |
| 05 | Notifications (réglages) | [2:3073](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-3073) |
| 06 | Confidentialité & Sécurité | [2:3260](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-3260) |
| 07 | Centre de notifications | [2:3395](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=2-3395) |

## Producteur

Nœud section : [4:4511](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=4-4511) · 13 écrans · Dashboard, produits, brouillons, négociation, revenus, retrait, label BAZILA · ![](screenshots/04-producteur.png)

| # | Écran | **Nœud natif (référence)** | Import desktop |
|---|---|---|---|
| 01 | Tableau de bord | [330:16150](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-16150) | [4:4521](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=4-4521) |
| 02 | État vide (1er produit) | [330:16275](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-16275) | [4:4695](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=4-4695) |
| 03 | Mes produits & brouillons | [330:16333](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-16333) | [4:4771](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=4-4771) |
| 04 | Créer produit — Photo | [330:16460](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-16460) | [4:4913](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=4-4913) |
| 05 | Créer produit — Quantité | [330:16586](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-16586) | [4:5002](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=4-5002) |
| 06 | Créer produit — Confirmer | [330:16667](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-16667) | [4:5117](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=4-5117) |
| 07 | Offres reçues | [330:16742](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-16742) | [4:5214](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=4-5214) |
| 08 | Négociation (détail) | [330:16833](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-16833) | [4:5346](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=4-5346) |
| 09 | Historique des ventes | [330:16925](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-16925) | [4:5468](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=4-5468) |
| 10 | Retirer mes gains | [330:17071](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-17071) | [4:5655](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=4-5655) |
| 11 | Mes revenus | [330:17167](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-17167) | [4:5779](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=4-5779) |
| 12 | Label BAZILA | [330:17306](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-17306) | [4:5949](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=4-5949) |
| 13 | Prix du marché & alertes | [330:17428](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-17428) | [4:6103](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=4-6103) |

## Franchisé

Nœud section : [11:1052](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-1052) · 6 écrans · Dashboard, Click & Collect, stock, rapport journalier, prix marché · ![](screenshots/05-franchise.png)

| # | Écran | **Nœud natif (référence)** | Import desktop |
|---|---|---|---|
| 01 | Dashboard kiosque | [330:17537](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-17537) | [11:1062](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-1062) |
| 02 | Click & Collect (file) | [330:17665](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-17665) | [11:1229](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-1229) |
| 03 | Gestion du stock | [330:17759](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-17759) | [11:1352](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-1352) |
| 04 | Rapport du jour | [330:17855](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-17855) | [11:1469](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-1469) |
| 05 | Prix du marché | [330:17964](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-17964) | [11:1602](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-1602) |
| 06 | Label BAZILA (kiosque) | [330:18084](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-18084) | [11:1753](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-1753) |

## Admin

Nœud section : [11:2410](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-2410) · 4 écrans · KPI, analytiques, validation utilisateurs, litiges · ![](screenshots/06-admin.png)

| # | Écran | Nœud Figma |
|---|---|---|
| 01 | Dashboard KPI | [11:2421](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-2421) |
| 02 | Analytiques avancées | [11:2616](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-2616) |
| 03 | Validation utilisateurs | [11:2789](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-2789) |
| 04 | Litiges & Réclamations | [11:2923](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-2923) |

## Acheteur

Nœud section : [11:4048](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-4048) · 12 écrans · Catalogue, filtres, favoris, panier, paiement, négociation B2B, suivi, avis · ![](screenshots/07-acheteur.png)

| # | Écran | **Nœud natif (référence)** | Import desktop |
|---|---|---|---|
| 01 | Catalogue produits | [330:19237](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-19237) | [11:4058](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-4058) |
| 02 | Recherche & Filtres | [330:19082](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-19082) | [11:4279](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-4279) |
| 03 | Fiche produit | [330:18996](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-18996) | [11:4432](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-4432) |
| 04 | Favoris | [330:18904](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-18904) | [11:4555](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-4555) |
| 05 | Panier | [330:18778](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-18778) | [11:4655](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-4655) |
| 06 | Paiement Mobile Money | [330:18161](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-18161) | [11:4789](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-4789) |
| 07 | Négociation B2B | [330:18701](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-18701) | [11:4890](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-4890) |
| 08 | Suivi commande | [330:18480](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-18480) | [11:4996](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-4996) |
| 09 | Suivi livraison (détail) | [330:18368](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-18368) | [11:5101](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-5101) |
| 10 | Historique commandes | [330:18561](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-18561) | [11:5240](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-5240) |
| 11 | Évaluer la commande | [330:18283](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-18283) | [11:5383](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-5383) |
| 12 | Mes adresses | [330:18229](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=330-18229) | [11:5514](https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id=11-5514) |

**Total : 54 écrans.**

## Correspondance complète avec les écrans natifs (Group 45)

| Écran | Nœud natif |
|---|---|
| Acheteur · Catalogue produits | `330:19237` |
| Acheteur · Recherche & Filtres | `330:19082` |
| Acheteur · Fiche produit | `330:18996` |
| Acheteur · Favoris | `330:18904` |
| Acheteur · Panier | `330:18778` |
| Acheteur · Paiement | `330:18161` |
| Acheteur · Négociation B2B | `330:18701` |
| Acheteur · Suivi commande | `330:18480` |
| Acheteur · Suivi livraison (détail) | `330:18368` |
| Acheteur · Historique commandes | `330:18561` |
| Acheteur · Évaluer la commande | `330:18283` |
| Acheteur · Mes adresses | `330:18229` |
| Profil · Mon profil | `330:15647` (acheteur) · `330:14926` (producteur) |
| Profil · Modifier le profil | `330:15756` · `330:15080` |
| Profil · Vérification KYC | `330:15152` |
| Profil · Mon exploitation | `330:15226` |
| Profil · Notifications (réglages) | `330:15824` · `330:15293` |
| Profil · Confidentialité | `330:15979` · `330:15452` |
| Profil · Centre de notifications | `330:16073` · `330:15550` |
| Producteur · Tableau de bord | `330:16150` |
| Producteur · État vide | `330:16275` |
| Producteur · Mes produits & brouillons | `330:16333` |
| Producteur · Créer produit — Photo | `330:16460` |
| Producteur · Créer produit — Quantité | `330:16586` |
| Producteur · Créer produit — Confirmer | `330:16667` |
| Producteur · Offres reçues | `330:16742` |
| Producteur · Négociation (détail) | `330:16833` |
| Producteur · Historique des ventes | `330:16925` |
| Producteur · Retirer mes gains | `330:17071` |
| Producteur · Mes revenus | `330:17167` |
| Producteur · Label BAZILA | `330:17306` |
| Producteur · Prix du marché & alertes | `330:17428` |
| Franchisé · Dashboard kiosque | `330:17537` |
| Franchisé · Click & Collect | `330:17665` |
| Franchisé · Gestion du stock | `330:17759` |
| Franchisé · Rapport du jour | `330:17855` |
| Franchisé · Prix du marché | `330:17964` |
| Franchisé · Label BAZILA (kiosque) | `330:18084` |

Les écrans Onboarding, Authentification et Admin n'ont pas d'équivalent natif : utiliser les nœuds des maquettes desktop.

