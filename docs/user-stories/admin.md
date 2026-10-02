# User stories · Admin

Back-office de l'équipe BAZILA. Les écrans des maquettes sont au format mobile, mais l'Admin est principalement utilisé sur ordinateur : la PWA doit offrir une mise en page responsive (tableaux pleine largeur sur desktop). Accès réservé aux rôles `admin` et `agent` (agent terrain pour les inspections), avec authentification renforcée.

---

### US-ADM-001 · Suivre les KPI de la plateforme
labels: role:admin, epic:dashboard, P1
milestone: M8 · Admin : Back-office
figma: 11:2421

**En tant qu'** administrateur, **je veux** voir les indicateurs clés du mois et ce qui attend mon action **afin de** piloter la plateforme au quotidien.

#### Critères d'acceptation
- En-tête « Administration · BAZILA MARKET ».
- Carte hero sombre : « Volume transactions (mois) · 48 250 000 FCFA » et « COMMISSION · 2 412 500 FCFA ».
- Quatre tuiles : 👨‍🌾 Producteurs actifs (+34 ce mois), 💰 Transactions (+12 %), 🏪 Points de vente (+8 ce mois), ⚠️ Litiges ouverts (−3 résolus) ; chaque tuile ouvre l'écran détaillé.
- Section « Validations en attente · 7 en attente » : avatar, nom, « Producteur · Il y a 2h », tap → US-ADM-003.
- Raccourcis : Utilisateurs, Rapports, Litiges, Paramètres.
- Les chiffres sont calculés côté serveur, mis en cache 5 min, avec l'heure de calcul affichée.

### US-ADM-002 · Analyser l'activité par période et par région
labels: role:admin, epic:dashboard, P2
milestone: M8 · Admin : Back-office
figma: 11:2616

**En tant qu'** administrateur, **je veux** analyser le volume d'affaires, les utilisateurs actifs et le taux de litiges sur 7 jours, 30 jours ou 1 an **afin d'** orienter le déploiement.

#### Critères d'acceptation
- Sélecteur de période 7j / 30j / 1an.
- Carte « Volume de transactions (GMV) · 12 847 500 FCFA · +34% vs mois précédent » avec courbe.
- Quatre indicateurs : Producteurs actifs, Acheteurs actifs, Kiosques BAZILA, Taux de litiges (en %), chacun avec variation.
- « Top régions » : barres horizontales Dakar, Thiès, Saint-Louis, Kaolack avec montant.
- Export CSV de chaque bloc.
- Un utilisateur est « actif » s'il a eu au moins une transaction sur la période (définition à confirmer).

### US-ADM-003 · Valider les dossiers KYC des producteurs et franchisés
labels: role:admin, epic:kyc, P0
milestone: M8 · Admin : Back-office
figma: 11:2789

**En tant qu'** administrateur, **je veux** examiner les pièces envoyées et approuver ou refuser un utilisateur **afin de** garantir la confiance sur la plateforme.

#### Critères d'acceptation
- En-tête « Validation utilisateurs · 8 en attente » ; onglets En attente (8), Approuvés, Refusés.
- Carte par dossier : icône rôle, nom, badge « Prioritaire » (franchisé ou producteur avec ventes bloquées), « Producteur · Saint-Louis », « KYC: CNI + Selfie · Hier 14:30 », boutons « Voir le dossier » et « Approuver ».
- « Voir le dossier » : pièces en plein écran (CNI recto/verso, selfie, exploitation), zoom, comparaison selfie/CNI côte à côte, historique des décisions.
- « Approuver » débloque les retraits, affiche « ✓ Vérifié » sur le profil et avance le label (US-PROD-012). « Refuser » exige un motif parmi une liste + texte libre, envoyé à l'utilisateur par SMS et dans l'app (US-PROF-003).
- File triée par priorité puis ancienneté ; objectif de traitement sous 24 h affiché.
- Chaque décision est journalisée (qui, quand, motif).

### US-ADM-004 · Traiter les litiges et réclamations
labels: role:admin, epic:litiges, P1
milestone: M8 · Admin : Back-office
figma: 11:2923

**En tant qu'** administrateur, **je veux** voir les litiges entre acheteurs et producteurs et décider d'un remboursement ou d'une médiation **afin de** protéger les deux parties.

#### Critères d'acceptation
- En-tête « Litiges & Réclamations · 3 ouverts » ; filtres Ouverts / En cours / Résolus.
- Carte par litige : type (« Qualité non conforme », « Quantité incorrecte », « Paiement non reçu »), référence « #LIT-047 », badge « 🔴 Urgent » / « En cours » / « ✓ Résolu », Acheteur, Producteur, « Tomates · 500 kg · 175 000 FCFA ».
- Actions : « Rembourser acheteur » (total ou partiel, débite le solde producteur ou la réserve BAZILA selon la règle), « Médiation » (ouvre un fil à trois avec pièces jointes et photos).
- Un litige est « Urgent » si > 100 000 FCFA ou ouvert depuis > 48 h.
- Les fonds d'une commande en litige sont gelés jusqu'à résolution ; la résolution notifie les deux parties.
- Ouverture d'un litige par l'acheteur depuis le détail de commande (à ajouter dans US-ACH-010 en revue).

### US-ADM-005 · Gérer les utilisateurs et leurs rôles
labels: role:admin, epic:utilisateurs, P1
milestone: M8 · Admin : Back-office
figma: 11:2421

**En tant qu'** administrateur, **je veux** rechercher un utilisateur, voir son activité et agir sur son compte **afin de** répondre au support et traiter les abus.

#### Critères d'acceptation
- Recherche par nom, téléphone, référence de commande.
- Fiche : profil, rôles, statut KYC, appareils, dernières transactions, litiges, notes internes.
- Actions : suspendre / réactiver, forcer la déconnexion de tous les appareils, approuver une demande « Devenir Franchisé » (US-AUTH-006), attribuer le rôle agent.
- Toute action est journalisée et, si elle touche l'utilisateur, notifiée par SMS.

#### Notes
Pas d'écran dédié dans les maquettes v2.0 (seul le raccourci « Utilisateurs » existe). À confirmer en revue.

### US-ADM-006 · Paramétrer la plateforme
labels: role:admin, epic:parametres, P1
milestone: M8 · Admin : Back-office
figma: 11:2421

**En tant qu'** administrateur, **je veux** régler les commissions, les frais, les plafonds et les prix du marché **afin que** les règles métier soient modifiables sans déploiement.

#### Critères d'acceptation
- Paramètres : commission producteur (5 %), commission franchisé (3 %), frais de livraison (1 500 FCFA), plafond de retrait sans KYC, plafond paiement à la livraison, durée d'expiration des offres (2 h), délai de relance Click & Collect (48 h).
- Prix du marché : saisie quotidienne par produit et par marché source, ou import CSV ; historique conservé.
- Catalogue des catégories et produits de référence (nom, icône, unité).
- Kiosques : création, adresse, horaires, franchisé rattaché.
- Chaque changement est versionné avec auteur et date ; les écrans utilisateurs lisent toujours la valeur courante.

#### Notes
Pas d'écran dédié dans les maquettes v2.0 (raccourci « Paramètres »). Nécessaire pour que les règles citées dans les autres stories ne soient pas codées en dur.
