# User stories · Producteur

Parcours de **Modou Diallo**, producteur de tomates et d'oignons à Niayes (Dakar), 15 ans d'expérience, parle wolof, téléphone Android d'entrée de gamme, lit peu. Il publie sa récolte, reçoit des offres, négocie, se fait payer par mobile money et progresse vers le label BAZILA.

Règles métier visibles dans les maquettes : commission BAZILA de **5 %** sur le prix de vente producteur ; paiement sous **24 h** après acceptation ; prix de marché de référence fourni chaque matin (source Marché Sandaga, Dakar).

Barre d'onglets Producteur : Accueil · Produits · Offres · Revenus · Profil.

---

## Tableau de bord & découverte

### US-PROD-001 · Voir mon tableau de bord
labels: role:producteur, epic:dashboard, P0
milestone: M5 · Producteur : Publier & Vendre
figma: 330:16150

**En tant que** producteur, **je veux** voir d'un coup d'œil mon solde, mes produits en vente, mes offres et mes ventes **afin de** savoir quoi faire aujourd'hui.

#### Critères d'acceptation
- En-tête « Bonjour 👋 {prénom nom} » avec bouton vocal 🔊 et cloche de notifications.
- Carte hero verte « Solde disponible · 124 500 FCFA » avec la variation du mois (« Ce mois +18% ») ; tap ouvre « Retirer mes gains » (US-PROD-011).
- CTA principal unique « Vendre un produit · Prendre une photo et publier » qui lance la création (US-PROD-004).
- Trois compteurs : 📦 En vente, 🤝 Offres reçues (badge si nouvelles), ✅ Vendus ; chacun ouvre la liste correspondante.
- Section « Mes produits · Voir tout » : 2 ou 3 derniers produits avec quantité, prix, statut (« En vente », « Offre reçue »).
- Toutes les données sont servies depuis le cache hors ligne avec un bandeau « Mis à jour il y a … ».

### US-PROD-002 · Être guidé pour ma première publication
labels: role:producteur, epic:produits, P0
milestone: M5 · Producteur : Publier & Vendre
figma: 330:16275

**En tant que** nouveau producteur sans produit, **je veux** comprendre en quatre images comment BAZILA fonctionne **afin d'** oser publier ma première récolte.

#### Critères d'acceptation
- L'onglet Produits vide affiche « 🌱 Votre première récolte » et le texte « Publiez votre premier produit et commencez à recevoir des offres d'acheteurs dans toute la région. »
- Quatre étapes illustrées : 📸 Prenez une photo, ⚖️ Indiquez la quantité, 💬 Recevez des offres, 💰 Acceptez et soyez payé en 24h.
- Le bouton vocal 🔊 lit les quatre étapes dans la langue du producteur.
- CTA « Publier mon premier produit » → US-PROD-004.
- L'état vide disparaît dès qu'un brouillon ou un produit existe.

---

## Mes produits

### US-PROD-003 · Gérer mes produits, brouillons et archives
labels: role:producteur, epic:produits, P0
milestone: M5 · Producteur : Publier & Vendre
figma: 330:16333

**En tant que** producteur, **je veux** retrouver mes produits en vente, mes brouillons et mes archives **afin de** reprendre une publication inachevée ou retirer un produit.

#### Critères d'acceptation
- Trois onglets avec compteurs : En vente (6), Brouillons (2), Archivés (3).
- Brouillon : icône, nom, « Brouillon · 60% complété » ; tap reprend la création à l'étape manquante.
- En vente : icône, nom, « 2 tonnes · 350 FCFA/kg », badge « 🔔 3 offres » ou « En attente d'offres » ; tap ouvre la fiche avec les actions Modifier, Mettre en pause, Archiver.
- Archivé : produit vendu ou retiré ; action « Republier » qui préremplit un nouveau brouillon.
- Un produit dont la quantité tombe à 0 passe automatiquement en Archivés.

### US-PROD-004 · Créer un produit : photo et catégorie
labels: role:producteur, epic:produits, P0
milestone: M5 · Producteur : Publier & Vendre
figma: 330:16460

**En tant que** producteur, **je veux** commencer une annonce par une photo et une catégorie **afin que** la publication soit rapide et visuelle.

#### Critères d'acceptation
- Zone photo plein largeur « 📸 Prenez une photo de votre produit · Appuyer pour prendre ou choisir dans la galerie » ; jusqu'à 3 photos, la première est la vignette.
- Catégories en tuiles icône + texte : Légumes, Fruits, Céréales, Légumineuses (plus Tubercules, Épices en défilement).
- Suggestion automatique du nom du produit à partir de la catégorie et des produits déjà publiés (ex. « Tomates fraîches »), modifiable ; saisie vocale du nom possible.
- « Suivant » actif dès qu'une photo et une catégorie sont fournies ; un brouillon est sauvegardé à chaque étape.

#### Notes techniques (PWA)
- Capture via `<input type="file" accept="image/*" capture="environment">` ; compression côté client < 1 Mo ; envoi différé si hors ligne, le brouillon reste local jusqu'à synchronisation.

### US-PROD-005 · Créer un produit : quantité et prix guidé par le marché
labels: role:producteur, epic:produits, P0
milestone: M5 · Producteur : Publier & Vendre
figma: 330:16586

**En tant que** producteur, **je veux** indiquer ma quantité et fixer mon prix en voyant le prix du marché du jour **afin de** vendre au bon prix sans me tromper.

#### Critères d'acceptation
- Rappel du produit : « Tomates fraîches · Légumes · Niayes ».
- Quantité disponible : sélecteur +/− (pas de 10 kg) et raccourcis 10 kg, 50 kg, 100 kg, 500 kg ; unité kg au MVP (tonne affichée automatiquement ≥ 1 000 kg).
- Encart « 💡 Prix du marché aujourd'hui · 500 FCFA/kg » avec deux actions : « ✓ Accepter ce prix » et « Modifier » (sélecteur +/− par pas de 5 FCFA).
- Avertissement doux si le prix s'écarte de plus de 30 % du marché (« Votre prix est bien au-dessus du marché, les acheteurs risquent de passer leur chemin »), sans blocage.
- « Suivant » → US-PROD-006.

### US-PROD-006 · Créer un produit : vérifier et publier
labels: role:producteur, epic:produits, P0
milestone: M5 · Producteur : Publier & Vendre
figma: 330:16667

**En tant que** producteur, **je veux** voir ce que je vais toucher après commission avant de publier **afin de** publier en confiance.

#### Critères d'acceptation
- Carte récapitulative : photo, nom, « Légumes · Niayes, Dakar », badge « ✓ BAZILA » si certifié, QUANTITÉ, PRIX.
- Bloc « Récapitulatif » : Revenu potentiel (quantité × prix), « Commission BAZILA (5%) » en négatif, « Vous recevrez » en gras vert.
- CTA « 🚀 Publier maintenant » ; lien secondaire « Enregistrer comme brouillon ».
- À la publication, le produit est visible dans le catalogue acheteur en moins d'une minute ; toast de confirmation et retour au tableau de bord.
- Le taux de commission est un paramètre serveur (US-ADM-006), affiché tel quel.

---

## Offres & négociation

### US-PROD-007 · Consulter les offres reçues
labels: role:producteur, epic:negociation, P0
milestone: M5 · Producteur : Publier & Vendre
figma: 330:16742

**En tant que** producteur, **je veux** voir toutes les offres des acheteurs sur mes produits **afin de** répondre vite et ne pas perdre une vente.

#### Critères d'acceptation
- Onglet Offres avec badge du nombre de nouvelles offres.
- Carte par offre : produit et « Demande : 80 kg », badge « 🔔 Nouvelle », ACHETEUR (nom, note « 4.8 · 47 achats »), OFFRE PROPOSÉE « 450 FCFA/kg » et « vs. votre prix : 500 ».
- Trois actions sur une offre ouverte : « Refuser » (rouge), « Contre-offre » (ouvre US-PROD-008), « Accepter » (vert).
- Offres terminées listées en dessous avec leur statut (« ✓ Acceptée », « Refusée », « Expirée »).
- Push/SMS à chaque nouvelle offre selon les réglages (US-PROF-005).

### US-PROD-008 · Négocier une offre en détail
labels: role:producteur, epic:negociation, P1
milestone: M5 · Producteur : Publier & Vendre
figma: 330:16833

**En tant que** producteur, **je veux** comparer l'offre à mon prix, voir qui est l'acheteur et proposer un contre-prix **afin de** conclure au meilleur prix.

#### Critères d'acceptation
- En-tête « Offre de {acheteur} · {produit} · {quantité} ».
- Deux colonnes : « Offre proposée 300 FCFA/kg » / « Votre prix 350 FCFA/kg », puis « Total offert 150 000 FCFA » / « Total demandé 175 000 FCFA ».
- Carte acheteur : avatar, nom, « ★ 4.8 · 23 achats · Dakar », badge « Vérifié » si KYC validé.
- Compte à rebours « Offre expire dans 2h 34min ».
- Bloc « Proposer un contre-prix » : sélecteur +/− (pas de 5 FCFA) et total recalculé « 162 500 FCFA pour 500 kg ».
- Trois CTA empilés : « Accepter l'offre (150 000 FCFA) » vert, « Contre-proposer 325 FCFA/kg » blanc, « Refuser » rouge.
- Accepter réserve la quantité, crée la commande et notifie l'acheteur ; la négociation est le miroir de US-ACH-011.

---

## Revenus & paiements

### US-PROD-009 · Consulter l'historique de mes ventes
labels: role:producteur, epic:revenus, P1
milestone: M6 · Producteur : Revenus & Label
figma: 330:16925

**En tant que** producteur, **je veux** voir mes ventes par mois et la liste de mes transactions **afin de** suivre mon activité sur l'année.

#### Critères d'acceptation
- En-tête « Total 2024 · 847 500 FCFA · +23% vs 2023 ».
- Histogramme « Revenus par mois (milliers FCFA) » sur 6 mois glissants, barres vertes, mois courant surligné ; tap sur une barre filtre la liste.
- « Transactions récentes · Filtrer » (par produit, par acheteur, par période) : produit, « {acheteur} · {quantité} », date, montant « +175 000 FCFA » ; les ventes à un kiosque indiquent « (Kiosque) ».
- Export CSV/PDF par SMS ou email (P2).

### US-PROD-010 · Suivre mes revenus
labels: role:producteur, epic:revenus, P1
milestone: M6 · Producteur : Revenus & Label
figma: 330:17167

**En tant que** producteur, **je veux** voir mon total encaissé et l'évolution sur 12 mois **afin de** comprendre mes meilleures périodes.

#### Critères d'acceptation
- Onglet Revenus : carte hero « Total encaissé (2024) · 1 245 000 FCFA ».
- Courbe ou barres « Évolution mensuelle » sur 12 mois (J F M A M J J A S O N D).
- « Dernières transactions » : icône produit, nom, « {acheteur abrégé} · {date relative} », montant.
- Les montants sont nets de commission ; un libellé l'indique (« net, après commission BAZILA »).

#### Notes
US-PROD-009 et US-PROD-010 se recouvrent dans les maquettes. Proposition : fusionner en un écran Revenus avec deux onglets (Vue d'ensemble / Transactions). À confirmer en revue.

### US-PROD-011 · Retirer mes gains vers mobile money ou banque
labels: role:producteur, epic:paiement, P0
milestone: M6 · Producteur : Revenus & Label
figma: 330:17071

**En tant que** producteur, **je veux** transférer mon solde vers Orange Money, Wave ou mon compte bancaire **afin de** disposer de mon argent rapidement.

#### Critères d'acceptation
- Trois montants : « Solde disponible 232 500 FCFA », « En attente 45 000 FCFA » (ventes non encore livrées/confirmées), « Ce mois +110 000 FCFA ».
- « Montant à retirer » : sélecteur +/− (pas de 5 000) et raccourcis 50 000, 100 000, « Tout » ; borné par le solde disponible.
- « Vers » : liste radio des destinations enregistrées. Au MVP : 📱 Wave (numéro masqué) ; 📱 Orange Money et 🏦 Compte bancaire sont affichés grisés « Bientôt disponible ». « Ajouter une destination » permet d'enregistrer un autre numéro Wave, vérifié par OTP.
- « Frais de retrait · Gratuit ✓ » au MVP ; le libellé vient du serveur.
- CTA « Retirer 100 000 FCFA » → confirmation par PIN ou biométrie, puis SMS de confirmation ; statut « En cours » puis « Effectué » dans l'historique.
- Si le KYC n'est pas validé, retrait plafonné (placeholder 100 000 FCFA / mois) avec message et lien vers US-PROF-003.

#### Notes techniques (PWA)
- La confirmation utilise la passkey WebAuthn si présente (US-AUTH-003), sinon le PIN. Le payout est exécuté côté serveur via la Wave Payout API (`POST /v1/payout`, destinataire = numéro mobile), suivi par `GET /v1/payout/:id` et webhook ; l'écran interroge le statut. Décision : [ADR 002](../decisions/002-stack-technique.md).

---

## Label BAZILA & marché

### US-PROD-012 · Progresser vers le label BAZILA
labels: role:producteur, epic:label, P1
milestone: M6 · Producteur : Revenus & Label
figma: 330:17306

**En tant que** producteur, **je veux** voir où j'en suis dans la certification et ce qu'elle m'apporte **afin d'** être motivé à compléter les étapes.

#### Critères d'acceptation
- Carte hero or « 🏅 Producteur Certifié · En cours de certification · 60% » avec barre de progression.
- Six étapes avec état : 1 Profil vérifié (KYC) ✓, 2 « 5 ventes réalisées » ✓, 3 « Note ≥ 4.5/5 » ✓, 4 « Formation BAZILA · Module 3/5 en cours · 60% » avec bouton « Continuer », 5 Inspection terrain, 6 Validation finale.
- Bloc « Avantages du label 🏅 » : badge sur tous les produits, priorité dans la recherche, accès aux acheteurs premium, « Prix de vente +15% en moyenne », accompagnement agronomique.
- Les étapes 1 à 3 se mettent à jour automatiquement ; 5 et 6 sont pilotées par l'Admin.
- Les modules de formation sont des vidéos courtes sous-titrées, lisibles hors ligne une fois téléchargées (contenu hors périmètre de cette story).

### US-PROD-013 · Suivre les prix du marché et créer une alerte
labels: role:producteur, epic:marche, P1
milestone: M6 · Producteur : Revenus & Label
figma: 330:17428

**En tant que** producteur, **je veux** connaître les prix du jour et être alerté quand un produit dépasse un seuil **afin de** vendre au bon moment.

#### Critères d'acceptation
- Bandeau d'actualité : « Les tomates sont en hausse ! Prix moyen aujourd'hui : 380 FCFA/kg (+8%) ».
- Tableau Produit / Prix moy. / Tendance (↑ +8% vert, ↓ -3% rouge, → 0% gris) pour les produits suivis par le producteur, puis les autres.
- Mention « Mis à jour aujourd'hui à 08:00 · Source : Marché Sandaga, Dakar ».
- « 🔔 Créer une alerte de prix » : choix du produit (puces), seuil « M'alerter si le prix dépasse : » avec sélecteur +/− (pas de 10 FCFA), « Activer l'alerte ».
- Alerte envoyée par push et SMS une fois par jour au plus quand le seuil est franchi ; gestion des alertes (liste, désactiver) dans la même page.
- Les prix sont saisis par l'Admin ou importés (source à définir) ; l'écran est partagé avec le franchisé (US-FRA-005).
