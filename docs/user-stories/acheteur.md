# User stories · Acheteur

Parcours de **Fatou Ndiaye**, acheteuse à Dakar (restauratrice ou grossiste), du catalogue jusqu'à l'évaluation de sa commande. Deux modes de réception : livraison à domicile par un agent BAZILA, ou retrait dans un kiosque franchisé (Click & Collect).

---

## Catalogue & recherche

### US-ACH-001 · Parcourir le catalogue
labels: role:acheteur, epic:catalogue, P0
milestone: M2 · Acheteur : Catalogue & Panier
figma: 330:19237

**En tant qu'** acheteuse, **je veux** voir les produits disponibles près de chez moi avec leur prix au kilo **afin de** trouver rapidement quoi commander.

#### Critères d'acceptation
- En-tête : localité de l'acheteuse (« Dakar, Sénégal »), « Bonjour {prénom} 👋 », bouton vocal 🔊, cloche avec badge.
- Champ de recherche « Tomates, oignons... » et bouton filtres.
- Rangée de catégories horizontales : Légumes, Fruits, Céréales, Légumineuses, Épices ; un tap filtre la grille.
- Grille 2 colonnes de cartes produit : photo, badge « ✓ BAZILA » si producteur certifié, nom, localité, prix `500 FCFA/kg`, cœur favori, bouton « + » d'ajout rapide au panier (1 unité).
- Compteur « 124 résultats » ; pagination infinie par 20.
- Barre d'onglets : Accueil, Chercher, Panier (avec badge quantité), Commandes, Profil.
- Hors ligne : la dernière liste chargée reste consultable avec un bandeau « Hors ligne ».

#### Notes techniques (PWA)
- Hors ligne : le service worker sert le shell et la dernière page de catalogue consultée (stratégie stale-while-revalidate) ; les images produits sont mises en cache à la volée avec un plafond de 50 Mo.
- Images en WebP/AVIF, dimensionnées pour une carte de ~170px de large ; `loading="lazy"`.

### US-ACH-002 · Rechercher et filtrer les produits
labels: role:acheteur, epic:catalogue, P0
milestone: M2 · Acheteur : Catalogue & Panier
figma: 330:19082

**En tant qu'** acheteuse professionnelle, **je veux** filtrer par catégorie, prix, quantité minimale, région et options **afin de** ne voir que les offres qui correspondent à mon besoin.

#### Critères d'acceptation
- Recherche texte avec suggestions sur le nom du produit (tolérance aux accents et fautes simples).
- Filtres : catégories (multi), prix FCFA/kg (double curseur min–max), quantité minimum (< 100 kg, 100–500 kg, 500 kg–1 t, > 1 tonne), région du producteur (multi), options (Producteurs certifiés BAZILA uniquement, Livraison disponible, Click & Collect kiosque, Disponible maintenant).
- Le CTA affiche le nombre de résultats en temps réel : « Voir 47 résultats ».
- « Réinitialiser » remet tous les filtres à zéro.
- Les filtres sont conservés pendant la session.

### US-ACH-003 · Consulter une fiche produit
labels: role:acheteur, epic:catalogue, P0
milestone: M2 · Acheteur : Catalogue & Panier
figma: 330:18996

**En tant qu'** acheteuse, **je veux** voir le détail d'un produit et de son producteur **afin de** décider en confiance.

#### Critères d'acceptation
- Photo plein écran avec retour et cœur favori ; badge « ✓ Certifié BAZILA » si applicable.
- Nom, localité, prix `500 FCFA / kg`, note moyenne et nombre d'avis `4.9 (32 avis)`.
- Carte producteur : avatar, nom, « Producteur · 3 ans sur BAZILA », badge « ✓ Vérifié » si KYC validé ; tap ouvre le profil public (P2).
- Deux tuiles : DISPONIBLE `100 kg`, LIVRAISON `24–48h`.
- Encart « Acheteur professionnel ? Négociez le prix pour +50 kg » avec bouton « Négocier » (US-ACH-011), visible seulement si la quantité disponible ≥ 50 kg.
- Sélecteur de quantité +/− (pas de 1 kg, min 1, max = disponible) et CTA « Ajouter au panier » avec feedback immédiat (toast + badge panier).

### US-ACH-004 · Gérer mes favoris et être alerté du retour en stock
labels: role:acheteur, epic:catalogue, P1
milestone: M2 · Acheteur : Catalogue & Panier
figma: 330:18904

**En tant qu'** acheteuse, **je veux** mettre des produits en favori et être prévenue quand un produit indisponible revient **afin de** ne pas rater les produits que j'achète souvent.

#### Critères d'acceptation
- Liste des favoris avec photo, nom, « par {producteur} », prix, cœur plein pour retirer, bouton « + » d'ajout au panier.
- Un produit indisponible est grisé avec le badge « Indisponible » et sans bouton « + ».
- Bandeau jaune : « Nous vous alerterons par SMS dès que les {produit} seront disponibles. » ; SMS et push envoyés au retour en stock.
- Compteur « 3 produits » dans l'en-tête.

#### Notes techniques (PWA)
- Un favori ajouté hors ligne est mis en file d'attente et synchronisé à la reconnexion (Background Sync si disponible, sinon au prochain lancement).

---

## Panier & adresses

### US-ACH-005 · Gérer mon panier et choisir le mode de réception
labels: role:acheteur, epic:panier, P0
milestone: M2 · Acheteur : Catalogue & Panier
figma: 330:18778

**En tant qu'** acheteuse, **je veux** ajuster les quantités, choisir entre livraison et retrait en kiosque, et voir le total **afin de** valider ma commande sans surprise.

#### Critères d'acceptation
- Lignes : photo, nom, prix unitaire, sélecteur +/−, sous-total ligne, croix rouge de suppression.
- Mode de réception : « Livraison à domicile · 24–48h · 1 500 FCFA » ou « Retrait en kiosque BAZILA · Gratuit · Dès demain » ; le choix met à jour la ligne Livraison.
- Si livraison : adresse par défaut affichée, modifiable (US-ACH-006). Si retrait : kiosque le plus proche proposé, modifiable parmi les kiosques actifs.
- Récapitulatif Sous-total, Livraison, Total ; CTA « Payer 7 500 FCFA ».
- Le panier est persistant (serveur) et multi-producteurs ; un produit devenu indisponible est signalé avant paiement.
- Frais de livraison : forfait 1 500 FCFA au MVP, règle par zone à venir.

#### Notes techniques (PWA)
- Le panier est persisté côté serveur et mis en cache localement ; les modifications hors ligne sont rejouées à la reconnexion, le serveur arbitre les quantités devenues indisponibles.

### US-ACH-006 · Gérer mes adresses de livraison
labels: role:acheteur, epic:panier, P1
milestone: M2 · Acheteur : Catalogue & Panier
figma: 330:18229

**En tant qu'** acheteuse, **je veux** enregistrer plusieurs adresses (maison, bureau, entrepôt) **afin de** me faire livrer au bon endroit sans ressaisir.

#### Critères d'acceptation
- Liste avec icône de type, libellé, badge « Par défaut », adresse complète ; tap pour éditer, glisser pour supprimer.
- « Ajouter une adresse » : libellé, type, adresse texte, repère (point GPS optionnel via carte), téléphone de contact.
- Une seule adresse par défaut ; la supprimer promeut la suivante.

---

## Paiement & suivi

### US-ACH-007 · Payer avec Wave ou à la livraison
labels: role:acheteur, epic:paiement, P0
milestone: M3 · Acheteur : Paiement & Suivi
figma: 330:18161

**En tant qu'** acheteuse, **je veux** payer avec Wave ou en espèces à la livraison **afin d'** utiliser le moyen que j'ai déjà.

#### Critères d'acceptation
- Montant « 7 500 FCFA » en grand ; liste radio des moyens avec icône, nom, sous-titre : 🌊 Wave « Paiement instantané », 💵 Paiement à la livraison « Cash à la réception ». Orange Money et Free Money sont affichés grisés « Bientôt disponible » (voir US-ACH-013).
- Le CTA reprend le moyen choisi : « 🌊 Payer avec Wave ».
- Wave : le serveur crée une session Checkout (montant XOF entier, `client_reference` = référence de commande, URLs de succès et d'erreur) ; l'app ouvre `wave_launch_url` ; au retour, l'écran affiche « Vérification du paiement… » et interroge le serveur jusqu'à la confirmation reçue par webhook (délai max 3 min, puis message « Nous vous confirmerons par SMS »).
- Paiement à la livraison : disponible uniquement pour la livraison à domicile et sous un plafond (placeholder 50 000 FCFA).
- Une confirmation SMS est envoyée après tout paiement réussi. En cas d'échec ou d'abandon, message clair et retour au choix du moyen sans perdre le panier.
- Idempotence : une commande ne peut pas être payée deux fois même si l'utilisateur revient plusieurs fois sur l'URL de succès.

#### Notes techniques (PWA)
- Deep link `wave://` avec repli sur l'URL web fournie par Wave. Retour dans la PWA via l'URL de callback ; le statut final vient du webhook serveur, jamais de l'URL de retour.
- La page de paiement n'est jamais servie depuis le cache.
- Décision : [ADR 002](../decisions/002-stack-technique.md), Wave Business API en direct.

### US-ACH-013 · Payer avec Orange Money ou Free Money
labels: role:acheteur, epic:paiement, P2
milestone: M3 · Acheteur : Paiement & Suivi
figma: 330:18161

**En tant qu'** acheteuse sans compte Wave, **je veux** payer avec Orange Money ou Free Money **afin de** ne pas être exclue de BAZILA.

#### Critères d'acceptation
- Les deux moyens deviennent sélectionnables sur l'écran de paiement, avec sous-titre « Paiement mobile ».
- L'écran affiche « Validez le paiement sur votre téléphone » pendant l'attente de confirmation (push USSD ou redirection selon l'intégration).
- Même contrat que Wave côté serveur (abstraction `PaymentProvider`, confirmation par webhook, idempotence).

#### Notes
Hors MVP par décision ADR 002. Intégration directe retenue : API Orange Money de Sonatel (« OM Merchant Payment » : QR code et deep link Max it, commission 1 %), dans la continuité de Wave en direct. Le propriétaire dispose d'un compte marchand OM ; les accès API Sonatel sont à demander.

#### État (2026-11-24)
Référence : spécification OpenAPI « Orange Money API v1.1.0 » du portail Sonatel (téléchargeable depuis https://developer.orange-sonatel.com/dev/docs/orange-money).

- Un encaisseur par moyen de paiement (`PaymentProviders`) ; moyens actifs exposés par `GET /v1/settings/public` (`paymentMethods`) ; écrans adaptés (« Validez le paiement sur votre téléphone »).
- `ORANGE_MONEY_PROVIDER` : `off`, `mock` (simulateur, interdit en prod) ou `sonatel` (`SonatelOrangeMoneyProvider`).
- Paiement : jeton `POST /oauth/v1/token` mis en cache ; `POST /api/eWallet/v4/qrcode` avec `reference` = identifiant de paiement BAZILA, `restrictions.isSingleUse`, en-tête `X-Callback-Url` = `{API_PUBLIC_URL}/v1/payments/orange-money/webhook` (HTTPS uniquement) ; l'acheteur est envoyé sur `deepLinks.MAXIT`.
- Confirmation : `POST /v1/payments/orange-money/webhook`. L'algorithme de `X-Sonatel-Signature` n'est pas documenté : le corps n'est jamais cru, la transaction est relue via `GET /api/eWallet/v1/transactions?transactionId=…` et doit être un `MERCHANT_PAYMENT` sur notre code marchand, avec notre référence et le bon montant. Réponses : `202` reçu, `401` rejet définitif, `503` à renvoyer (transaction pas encore finale, API indisponible). Idempotent (livraison « au moins une fois »).
- Option : `ORANGE_MONEY_CALLBACK_API_KEY` si un callback marchand est enregistré (`Authorization: Basic …`).
- Reste : test de bout en bout avec un vrai paiement sandbox (numéros de test via `GET /api/assignments/v1/partner/sim-cards`) sur un staging en HTTPS ; vérification de `X-Sonatel-Signature` quand Sonatel en publiera l'algorithme ; clés de production après validation des documents.

### US-ACH-008 · Suivre ma commande livrée à domicile
labels: role:acheteur, epic:commande, P0
milestone: M3 · Acheteur : Paiement & Suivi
figma: 330:18480

**En tant qu'** acheteuse, **je veux** voir l'état de ma commande et contacter le livreur **afin de** savoir quand je serai livrée.

#### Critères d'acceptation
- En-tête « Commande #4821 · 3 articles · 7 500 FCFA ».
- Carte hero verte avec statut courant (« En livraison ») et « Arrivée estimée : 14h–16h ».
- Timeline : Commande confirmée (horodatée), En préparation « Collecte chez le producteur », En livraison « Livraison en cours · Dakar », Livré (estimé) ; étapes faites en vert, courante en gras, à venir en gris.
- Carte agent de livraison : avatar, nom, « Agent de livraison BAZILA », bouton appel 📞 (numéro masqué via relais si possible, sinon direct).
- Les changements d'état déclenchent push/SMS selon les réglages (US-PROF-005).

#### Notes techniques (PWA)
- Pas de position en temps réel du livreur au MVP (pas de géolocalisation en arrière-plan en PWA) : la timeline est horodatée par les actions du livreur.

### US-ACH-009 · Retirer ma commande au kiosque (Click & Collect)
labels: role:acheteur, epic:commande, P0
milestone: M3 · Acheteur : Paiement & Suivi
figma: 330:18368

**En tant qu'** acheteuse ayant choisi le retrait, **je veux** savoir quand ma commande est au kiosque et présenter un code **afin de** la récupérer sans friction.

#### Critères d'acceptation
- En-tête « Suivi commande #BZ-2847 · {produit} · {quantité} ».
- Carte hero : « Arrivée estimée au kiosque · Aujourd'hui 14h00 · Kiosque BAZILA Parcelles · 2.3 km ».
- Timeline : Commande confirmée, Produit préparé, En route vers le kiosque, Disponible au kiosque (en jaune quand c'est l'étape courante), Récupéré.
- Carte kiosque : nom, adresse, horaires, boutons « 📍 Itinéraire » (ouvre Maps) et « 📞 Appeler ».
- Section « Code de retrait » : QR code + code court `BZ-2847`, « Montrez ce code au kiosque ». Le scan par le franchisé passe la commande en « Récupéré ».
- Rappel SMS/push à la mise à disposition, puis J+2 si non récupérée.

#### Notes techniques (PWA)
- Le QR code est généré côté client (librairie légère type `qrcode`) et mis en cache avec la commande, pour être affichable hors ligne au kiosque.
- « Itinéraire » ouvre `https://maps.google.com/?q=lat,lng` (pris en charge par Google Maps et Apple Plans).

### US-ACH-010 · Consulter l'historique de mes commandes
labels: role:acheteur, epic:commande, P1
milestone: M3 · Acheteur : Paiement & Suivi
figma: 330:18561

**En tant qu'** acheteuse, **je veux** retrouver toutes mes commandes par statut **afin de** suivre mes dépenses et recommander facilement.

#### Critères d'acceptation
- Onglets : Toutes, En cours, Livrées, Annulées.
- Chaque ligne : icône produit, nom, « {quantité} · #{référence} », montant FCFA, date relative (Aujourd'hui, Hier, 20 déc), badge de statut coloré (🚚 En livraison, ✓ Livré, ✗ Annulé), bouton « Détails ».
- « Détails » ouvre le suivi (US-ACH-008 ou US-ACH-009) ou le récapitulatif pour une commande terminée.
- Une commande livrée non évaluée affiche un rappel « Évaluer » (US-ACH-012).

---

## Négociation & avis

### US-ACH-011 · Négocier un prix en gros avec le producteur
labels: role:acheteur, epic:negociation, P1
milestone: M4 · Acheteur : Négociation & Avis
figma: 330:18701

**En tant qu'** acheteuse professionnelle, **je veux** proposer un prix au kilo pour une grande quantité et recevoir des contre-offres **afin d'** obtenir un tarif de gros.

#### Critères d'acceptation
- Ouverture depuis la fiche produit si quantité ≥ 50 kg ; en-tête « Négociation · {produit} · {producteur} ».
- Carte produit : quantité disponible et prix demandé.
- Fil de type chat : mes offres à droite en vert (« 300 FCFA/kg · pour 500 kg = 150 000 FCFA »), contre-offres du producteur à gauche, horodatage relatif.
- Chaque offre a une expiration (défaut 2 h) affichée : « Cette offre expire dans 1h 58min ».
- Barre d'action : « Accepter » (vert) / « Refuser » (rouge) sur la dernière contre-offre, et composeur avec sélecteur +/− du prix (pas de 5 FCFA) et bouton envoyer.
- Accepter crée une ligne de panier au prix négocié, verrouillée pour cette quantité, valable 24 h.
- Push/SMS au producteur à chaque offre ; miroir côté producteur dans US-PROD à venir.

### US-ACH-012 · Évaluer une commande livrée
labels: role:acheteur, epic:avis, P1
milestone: M4 · Acheteur : Négociation & Avis
figma: 330:18283

**En tant qu'** acheteuse, **je veux** noter le produit et le producteur après livraison **afin d'** aider les autres acheteurs et faire progresser les producteurs vers le label BAZILA.

#### Critères d'acceptation
- Rappel produit : nom, quantité, producteur, « Livré le {date} ».
- Note globale 5 étoiles avec libellé (« Très bien »), puis trois sous-notes : Qualité du produit, Respect de la quantité, Fraîcheur à la livraison.
- Commentaire optionnel ≤ 300 caractères, « Ajouter une photo » (max 3).
- « Envoyer mon évaluation » actif dès que la note globale est donnée ; une seule évaluation par commande, modifiable 7 jours.
- La note alimente la moyenne du produit et du producteur, et le critère « Note ≥ 4.5/5 » du label BAZILA.

#### Notes techniques (PWA)
- Photos d'avis : `<input type="file" accept="image/*" multiple>`, compression côté client comme pour le KYC.

