# User stories · Franchisé

Parcours d'**Ibou Sarr**, gérant du kiosque BAZILA de Parcelles Assainies (Dakar). Le kiosque est un point de retrait Click & Collect et un point de vente qui s'approvisionne auprès des producteurs. Le franchisé reverse une commission de **3 %** sur son chiffre d'affaires et peut lui aussi viser le label BAZILA.

Barre d'onglets Franchisé : Accueil · Commandes · Stock · Rapports · Profil. Le franchisé utilise la PWA sur téléphone ou sur tablette au comptoir.

---

### US-FRA-001 · Piloter mon kiosque depuis le tableau de bord
labels: role:franchise, epic:dashboard, P0
milestone: M7 · Franchisé : Kiosque
figma: 11:1062 330:17537

**En tant que** franchisé, **je veux** voir mes ventes du jour, les retraits en attente et les alertes stock **afin de** gérer la journée sans naviguer.

#### Critères d'acceptation
- En-tête « Kiosque BAZILA · Parcelles Assainies ».
- Deux KPI : « Ventes aujourd'hui · 84 500 FCFA », « Commandes · 23 · +12% vs hier ».
- Section « Click & Collect en attente · 5 en attente » : lignes client, « #4821 · 3 articles », délai (« Il y a 12 min »), bouton « Préparer » qui passe la commande en préparation.
- Section « Alertes stock » : produit, quantité restante (« Tomates · 5 kg »), bouton « Commander » → US-FRA-003.
- Rafraîchissement automatique toutes les 60 s quand l'écran est visible ; son discret et badge à l'arrivée d'une nouvelle commande.

### US-FRA-002 · Gérer la file Click & Collect et valider un retrait
labels: role:franchise, epic:commande, P0
milestone: M7 · Franchisé : Kiosque
figma: 11:1229 330:17665

**En tant que** franchisé, **je veux** voir les commandes attendues au kiosque et valider un retrait en scannant le code du client **afin que** chaque remise soit tracée.

#### Critères d'acceptation
- En-tête « Click & Collect · Kiosque Parcelles · Aujourd'hui · 7 en attente ».
- Carte par commande : icône produit, client, référence « BZ-2847 », « Tomates · 500 kg », état : « 🚚 En route · Arrivée 14h00 », « Attendu depuis 11h » (jaune), « Prêt à récupérer » (vert) avec bouton « Scanner le code & Valider », « ✓ Récupéré à 09:30 » (grisé).
- Le scan ouvre la caméra, lit le QR ou accepte la saisie du code court ; une correspondance passe la commande en « Récupéré », horodate, et notifie l'acheteur (miroir de US-ACH-009).
- Un code inconnu ou déjà utilisé affiche une erreur rouge explicite.
- Les commandes non récupérées après 48 h sont signalées pour relance (SMS automatique à l'acheteur).

#### Notes techniques (PWA)
- Scan via `BarcodeDetector` quand disponible (Android Chrome), repli jsQR sur flux `getUserMedia` ; saisie manuelle toujours possible.

### US-FRA-003 · Suivre mon stock et commander aux producteurs
labels: role:franchise, epic:stock, P0
milestone: M7 · Franchisé : Kiosque
figma: 11:1352 330:17759

**En tant que** franchisé, **je veux** voir mes niveaux de stock et réapprovisionner en un tap **afin de** ne jamais être en rupture sur les produits qui se vendent.

#### Critères d'acceptation
- Bandeau « 3 produits en rupture imminente ».
- Ligne par produit : icône, nom, jauge « 45 / 200 kg » (stock / capacité cible), badge « Bas » (< 25 %), « Critique » (< 10 %), « Rupture » (0) ; bouton « + Commander auprès des producteurs » sur les lignes Bas/Critique/Rupture.
- « Commander » ouvre le catalogue producteur filtré sur ce produit avec la quantité manquante préremplie ; le franchisé achète comme un acheteur professionnel (US-ACH-003, US-ACH-011).
- Les entrées de stock sont créées à la réception d'une commande producteur ; les sorties à chaque vente au comptoir ou retrait Click & Collect.
- Ajustement manuel du stock (perte, casse) avec motif obligatoire, tracé dans le rapport.
- La capacité cible par produit est modifiable depuis la ligne.

### US-FRA-004 · Consulter et exporter le rapport du jour
labels: role:franchise, epic:rapports, P1
milestone: M7 · Franchisé : Kiosque
figma: 11:1469 330:17855

**En tant que** franchisé, **je veux** un rapport quotidien de mon activité et de ma commission **afin de** tenir ma comptabilité et la partager avec BAZILA.

#### Critères d'acceptation
- En-tête « Rapport du jour · Kiosque Parcelles · {jour date} » et bouton « PDF ».
- Quatre KPI : 📦 Commandes traitées, 💰 Chiffre d'affaires FCFA, 👥 Clients servis, ⭐ Note du jour.
- « Produits les plus vendus » : top 3 avec montant et kg vendus.
- Carte sombre « Commission du jour · 14 550 FCFA · 3% sur 485 000 FCFA de CA » ; le taux vient des paramètres serveur (US-ADM-006).
- Navigation jour précédent / suivant ; vue semaine et mois en P2.
- Le PDF est généré côté serveur et envoyé par lien SMS/email ou téléchargé.

### US-FRA-005 · Consulter les prix du marché et les alertes de suroffre
labels: role:franchise, epic:marche, P1
milestone: M7 · Franchisé : Kiosque
figma: 11:1602 330:17964

**En tant que** franchisé, **je veux** connaître les prix et les excès d'offre de la semaine **afin d'** acheter au bon moment et fixer mes prix de vente.

#### Critères d'acceptation
- Mention « Mis à jour il y a 2h · Dakar ».
- Bandeau d'alerte « Suroffre détectée · Les tomates sont en excès cette semaine à Niayes » quand le volume publié dépasse un seuil (règle serveur).
- Liste produit : icône, nom, « par kg », prix, variation colorée (+12 %, -5 %, Stable).
- Tap sur un produit ouvre le catalogue filtré pour acheter.
- Même source de données que US-PROD-013 ; les alertes de prix personnelles sont disponibles aussi pour le franchisé.

### US-FRA-006 · Obtenir le label BAZILA pour mon kiosque
labels: role:franchise, epic:label, P2
milestone: M7 · Franchisé : Kiosque
figma: 11:1753 330:18084

**En tant que** franchisé, **je veux** suivre les critères de certification et demander la visite d'un agent **afin d'** afficher le badge qualité sur mon kiosque.

#### Critères d'acceptation
- Carte « 🏅 Certification BAZILA · Obtenez le badge de qualité et vendez plus facilement ».
- Cinq critères avec état : Photo de l'exploitation (du kiosque), Pièce d'identité (CNI), Photo des cultures (étalage), Visite d'un agent BAZILA, Validation finale.
- « Progression · 60% · 3 critères sur 5 validés ».
- CTA « Demander une visite d'agent » : crée une demande visible par l'Admin, avec créneau souhaité ; une seule demande ouverte à la fois.
- Les pièces réutilisent le KYC déjà fourni (US-PROF-003) pour éviter la double saisie.

### US-FRA-007 · Vendre au comptoir à un client de passage
labels: role:franchise, epic:commande, P1
milestone: M7 · Franchisé : Kiosque
figma: 11:1062

**En tant que** franchisé, **je veux** enregistrer une vente directe au kiosque **afin que** mon stock, mon chiffre d'affaires et ma commission soient justes.

#### Critères d'acceptation
- Depuis le tableau de bord ou l'onglet Commandes, action « Nouvelle vente » : choix des produits en stock, quantités au sélecteur +/−, total.
- Encaissement : espèces, Wave, Orange Money (lien de paiement affiché en QR au client).
- La vente décrémente le stock et alimente le rapport du jour et la commission.
- Reçu SMS optionnel si le client donne son numéro.

#### Notes
Cette story n'a pas d'écran dans les maquettes v2.0 ; elle découle des KPI « Ventes aujourd'hui » et « Clients servis » du dashboard et du rapport. À confirmer ou retirer en revue.
