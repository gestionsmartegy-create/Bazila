# User stories · Applications mobiles (Play Store et App Store)

Publication de BAZILA comme application Android et iOS à partir du code de la PWA (`apps/pwa`) avec **Capacitor**. Décision : [ADR 003](../decisions/003-apps-mobiles-stores.md). La PWA reste en ligne ; une seule base de code produit la cible web et la cible native.

Ordre de livraison : M12 (préparer le code, sans impact sur la PWA) → M13 (apps Android et iOS) → M14 (publication, Android d'abord).

---

## M12 · Préparer le code

### US-MOB-001 · Construire une version native de l'application
labels: role:transverse, epic:mobile, P0
milestone: M12 · Mobile : préparation du code

**En tant qu'** équipe BAZILA, **je veux** que le même code produise une version web et une version native **afin de** publier sur les stores sans dupliquer l'application.

#### Critères d'acceptation
- `pnpm --filter @bazila/pwa build:native` produit un build sans service worker ni manifeste d'installation ; `pnpm build` (web) est inchangé.
- Le build natif échoue si `VITE_API_URL` n'est pas une URL absolue.
- `isNative()` (`src/lib/platform.ts`) est vrai uniquement dans le build natif.
- En natif : pas de bannière « Installer BAZILA », pas de bandeau de mise à jour du service worker, pas d'offre de passkey (la biométrie native arrive avec US-MOB-005).
- En natif, chaque appel à l'API envoie le jeton d'appareil dans `X-Bazila-Device` (API-MOB-001) ; le jeton est créé au premier lancement (aléatoire, 32 octets) et conservé (stockage sécurisé avec US-MOB-003).

### API-MOB-001 · Identifier l'appareil sans cookie
labels: role:transverse, epic:mobile, P0
milestone: M12 · Mobile : préparation du code

Dans la WebView, le cookie `bz_device` est tiers par rapport à l'API et iOS le bloque : « Bon retour », comptes mémorisés et appareils connectés ne fonctionneraient pas.

#### Critères d'acceptation
- L'API accepte l'en-tête `X-Bazila-Device` comme identifiant d'appareil, au même titre que le cookie (le cookie reste prioritaire s'il est présent).
- Format imposé : 43 à 128 caractères base64url ; un en-tête invalide est ignoré (traité comme un appareil inconnu).
- Avec l'en-tête, l'API ne pose pas de cookie.
- Seul le haché est stocké, comme pour le cookie.

### API-MOB-002 · Autoriser les origines de l'application native
labels: role:transverse, epic:mobile, P0
milestone: M12 · Mobile : préparation du code

#### Critères d'acceptation
- Variable `NATIVE_APP_ORIGINS` (liste séparée par des virgules), par défaut `capacitor://localhost,https://localhost`, ajoutée aux origines CORS de l'API.
- Les autres origines restent refusées.

---

## M13 · Applications Android et iOS

### US-MOB-002 · Ouvrir BAZILA comme une vraie application
labels: role:transverse, epic:mobile, P0
milestone: M13 · Mobile : applications Android et iOS

**En tant qu'** utilisateur, **je veux** installer BAZILA depuis le Play Store ou l'App Store **afin de** l'utiliser comme toutes mes applications.

#### Critères d'acceptation
- Projets Capacitor `apps/pwa/android` et `apps/pwa/ios`, identifiant `sn.bazila.market`, nom « BAZILA », icônes et écran de démarrage aux couleurs de la marque.
- Autorisations déclarées avec un texte en français : caméra (KYC, photos produit, scan QR), photos, localisation pendant l'utilisation (adresse, exploitation, kiosque proche).
- Barre d'état et bouton retour Android cohérents avec la navigation (retour = page précédente, quitter depuis l'accueil).
- Testé sur un Android Go (2 Go RAM), un Android milieu de gamme et un iPhone récent : connexion, catalogue, panier, paiement, KYC, scan QR.

### US-MOB-003 · Garder mon appareil reconnu en toute sécurité
labels: role:transverse, epic:mobile, P0
milestone: M13 · Mobile : applications Android et iOS

**En tant qu'** utilisateur, **je veux** que mon téléphone reste reconnu **afin de** me reconnecter avec mon PIN sans refaire l'OTP.

#### Critères d'acceptation
- Le jeton d'appareil (US-MOB-001) est conservé dans le Keychain (iOS) ou le Keystore (Android), plus dans le stockage web.
- Il survit aux mises à jour de l'app ; il est effacé à la désinstallation.

### US-MOB-004 · Recevoir les notifications sur mon téléphone
labels: role:transverse, epic:notifications, P1
milestone: M13 · Mobile : applications Android et iOS

**En tant qu'** utilisateur, **je veux** être prévenu d'une commande, d'un paiement ou d'une offre même app fermée.

#### Critères d'acceptation
- Demande d'autorisation après la première action utile, jamais au premier lancement.
- Les notifications respectent les réglages (US-PROF-005) ; un appui ouvre l'écran concerné.
- Désactiver dans les réglages du téléphone est respecté sans erreur.

### API-MOB-003 · Envoyer les notifications push natives
labels: role:transverse, epic:notifications, P1
milestone: M13 · Mobile : applications Android et iOS

#### Critères d'acceptation
- Enregistrement et suppression d'un jeton push par appareil (`fcm` ou `apns`), rattaché au compte connecté.
- Envoi via FCM (Android) et APNs (iOS) pour les événements déjà notifiés en Web Push ; jetons invalides supprimés.
- Clés serveur en variables d'environnement, jamais dans le dépôt.

### US-MOB-005 · Déverrouiller l'app avec mon empreinte ou mon visage
labels: role:transverse, epic:auth, P1
milestone: M13 · Mobile : applications Android et iOS

**En tant qu'** utilisateur, **je veux** déverrouiller BAZILA avec la biométrie du téléphone **afin de** ne pas taper mon PIN à chaque fois.

#### Critères d'acceptation
- Proposé après une connexion par PIN réussie, refusable.
- Le PIN reste le secours (biométrie absente, changée ou en échec).
- Une nouvelle empreinte enregistrée sur le téléphone désactive la biométrie BAZILA jusqu'au prochain PIN.

### US-MOB-006 · Revenir dans BAZILA après un paiement
labels: role:acheteur, epic:paiement, P0
milestone: M13 · Mobile : applications Android et iOS

**En tant qu'** acheteur, **je veux** revenir automatiquement dans BAZILA après avoir payé avec Wave ou Orange Money **afin de** voir ma commande confirmée.

#### Critères d'acceptation
- Les liens `https://<domaine BAZILA>/…` (retour de paiement, partage de produit, notification) ouvrent l'app si elle est installée, sinon la PWA.
- Le retour de paiement affiche l'état réel de la commande (confirmé par le webhook), jamais le seul paramètre d'URL.

### API-MOB-004 · Publier les fichiers d'association des liens
labels: role:transverse, epic:mobile, P0
milestone: M13 · Mobile : applications Android et iOS

#### Critères d'acceptation
- `/.well-known/assetlinks.json` (empreinte de signature Android) et `/.well-known/apple-app-site-association` (Team ID + bundle) servis par Caddy sur le domaine de la PWA, en `application/json`, sans redirection.

### US-MOB-007 · Être invité à mettre l'application à jour
labels: role:transverse, epic:mobile, P1
milestone: M13 · Mobile : applications Android et iOS

**En tant qu'** utilisateur, **je veux** savoir quand une mise à jour est nécessaire **afin de** ne pas utiliser une version incompatible.

#### Critères d'acceptation
- Au lancement, l'app compare sa version à la version minimale de l'API (API-MOB-005).
- Version inférieure au minimum : écran bloquant « Mettre à jour » vers la fiche du store. Version inférieure à la recommandée : bandeau refusable.

### API-MOB-005 · Version minimale de l'application
labels: role:transverse, epic:mobile, P1
milestone: M13 · Mobile : applications Android et iOS

#### Critères d'acceptation
- `GET /v1/app/version` public : versions minimale et recommandée par plateforme, URL des fiches store.
- Valeurs réglables dans les paramètres de la plateforme (admin), changements journalisés.

---

## M14 · Publication

### API-MOB-006 · Compte de démonstration pour la revue des stores
labels: role:transverse, epic:mobile, P0
milestone: M14 · Mobile : publication

Les testeurs d'Apple et de Google ne reçoivent pas de SMS sénégalais.

#### Critères d'acceptation
- Un seul numéro réservé (variable `STORE_REVIEW_PHONE`) accepte un code OTP fixe (`STORE_REVIEW_OTP`) en production ; tous les autres numéros sont inchangés.
- Ce compte ne peut ni retirer d'argent ni payer réellement ; chaque connexion est journalisée.
- Désactivé si les variables sont absentes.

### US-MOB-008 · Publier BAZILA sur le Play Store puis l'App Store
labels: role:transverse, epic:mobile, P0
milestone: M14 · Mobile : publication

**En tant que** product owner, **je veux** les deux applications en ligne **afin que** les utilisateurs les trouvent dans leur store.

#### Critères d'acceptation
- Comptes : Google Play **Organisation** (D-U-N-S), Apple Developer Program.
- Fiches : nom, description FR, captures 6,7" et Android, icône 1024 px, politique de confidentialité en ligne, formulaire « Sécurité des données » (Google) et étiquettes de confidentialité (Apple), coordonnées du compte de démonstration.
- Signature : clé d'upload Android et certificats iOS hors du dépôt ; build et envoi automatisés en CI (GitHub Actions, macOS pour iOS).
- Parcours : test interne → test fermé → production, Android d'abord.
