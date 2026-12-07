# User stories · Transverse

Onboarding, authentification, profil et paramètres. Communs aux cinq profils.

Personas de référence (issus des maquettes) : **Modou Diallo**, producteur à Niayes, parle wolof, utilise un téléphone Android d'entrée de gamme. **Fatou Ndiaye**, acheteuse professionnelle à Dakar. **Ibou Sarr**, franchisé du kiosque Parcelles Assainies.

---

## Onboarding

### US-ONB-001 · Afficher l'écran de démarrage
labels: role:transverse, epic:onboarding, P0
milestone: M0 · Socle & Onboarding
figma: 2:182

**En tant que** nouvel utilisateur, **je veux** voir un écran de démarrage BAZILA MARKET clair **afin de** savoir que l'application se charge et reconnaître la marque.

#### Critères d'acceptation
- Étant donné que l'app est lancée à froid, quand le splash s'affiche, alors il montre le logo feuille sur fond vert `primary`, le nom « BAZILA » et le sous-titre « MARKET ».
- Le splash dure au plus 2 s hors chargement réseau, puis redirige vers l'écran « Bon retour » si une session existe, sinon vers « Choix du profil ».
- Un indicateur de pagination (3 points) est présent, prévu pour un carrousel d'onboarding ultérieur (P2).

#### Notes techniques (PWA)
- ~~Si l'app n'est pas installée, le splash peut enchaîner (une seule fois par semaine) sur US-ONB-006.~~ Retiré : l'app vient des stores (ADR 003).
- Le splash est le shell mis en cache par le service worker : il s'affiche même hors ligne.

### US-ONB-002 · Choisir mon profil
labels: role:transverse, epic:onboarding, P0
milestone: M0 · Socle & Onboarding
figma: 2:245

**En tant que** nouvel utilisateur, **je veux** choisir si je suis Producteur, Acheteur ou Franchisé **afin que** l'application m'affiche le bon parcours.

#### Critères d'acceptation
- Trois cartes radio : Producteur « Je vends ma récolte », Acheteur « Je cherche des produits », Franchisé « Je gère un kiosque BAZILA », chacune avec icône + texte.
- Le bouton « Continuer » est désactivé (vert atténué) tant qu'aucun profil n'est sélectionné.
- Un bouton vocal 🔊 lit la question « Qui êtes-vous ? » et les trois options dans la langue du téléphone (wolof si disponible, sinon français).
- Le profil choisi est mémorisé pour la création de compte ; il pourra être complété par un second rôle plus tard (voir US-AUTH-006).

### US-ONB-003 · Saisir mon numéro de téléphone
labels: role:transverse, epic:onboarding, P0
milestone: M0 · Socle & Onboarding
figma: 2:343

**En tant que** nouvel utilisateur, **je veux** entrer mon numéro sénégalais avec un grand clavier **afin de** recevoir un code SMS sans me tromper.

#### Critères d'acceptation
- Indicatif +221 🇸🇳 présélectionné et non modifiable au MVP.
- Clavier numérique intégré à l'écran (touches ≥ 56px), avec retour arrière rouge ; le clavier système n'est pas utilisé.
- Le champ affiche le masque `7X XXX XX XX` ; le CTA « Recevoir le code SMS » s'active uniquement quand 9 chiffres valides commençant par 7 sont saisis.
- En cas de numéro déjà inscrit, l'utilisateur est redirigé vers la connexion après l'OTP (pas de doublon de compte).
- Message d'erreur lisible et vocalisable si l'envoi du SMS échoue, avec bouton « Réessayer ».

#### Notes techniques (PWA)
- Clavier intégré à la page : aucun clavier système, donc aucune différence Android/iOS.
- Le SMS envoyé doit respecter le format WebOTP pour l'auto-remplissage Android : dernière ligne `@bazila.sn #123456`.

### US-ONB-004 · Vérifier le code OTP
labels: role:transverse, epic:onboarding, P0
milestone: M0 · Socle & Onboarding
figma: 2:448

**En tant que** nouvel utilisateur, **je veux** saisir le code reçu par SMS **afin de** prouver que le numéro est le mien.

#### Critères d'acceptation
- 6 cases, remplissage automatique depuis le SMS quand l'OS le permet (Android SMS Retriever, iOS autofill).
- Compte à rebours « Renvoyer (58s) » ; renvoi possible après expiration, maximum 3 renvois par 15 min.
- Le code expire après 5 min ; un code faux affiche une erreur sous les cases et vide la saisie.
- Après 5 échecs consécutifs, le compte passe en état bloqué (voir US-AUTH-005).
- « Confirmer » mène à « Créer mon profil » (nouveau) ou à l'écran d'accueil du rôle (existant).

#### Notes techniques (PWA)
- Android Chrome : auto-remplissage via l'API WebOTP (`navigator.credentials.get({ otp: { transport: ['sms'] } })`).
- iOS Safari : auto-remplissage via `<input autocomplete="one-time-code" inputmode="numeric">`.
- Si aucune des deux API n'est disponible, la saisie manuelle fonctionne à l'identique.

### US-ONB-005 · Créer mon profil minimal
labels: role:transverse, epic:onboarding, P0
milestone: M0 · Socle & Onboarding
figma: 2:1758

**En tant que** nouvel utilisateur vérifié, **je veux** renseigner ma photo, mon prénom, mon nom et ma langue **afin que** les autres utilisateurs me reconnaissent et que l'app me parle dans ma langue.

#### Critères d'acceptation
- Photo optionnelle (caméra ou galerie), avatar par défaut sinon.
- Prénom et nom obligatoires, 2 caractères minimum.
- Langue préférée parmi Wolof, Français, Pulaar, Sérère ; appliquée immédiatement à l'interface et à la synthèse vocale.
- « Suivant » mène à la configuration de l'empreinte (US-AUTH-003), ignorable.

### US-ONB-006 · Installer BAZILA sur mon téléphone

> **Remplacée (2026-11-25, ADR 003).** BAZILA s'installe depuis le Play Store et l'App Store : la PWA ne propose plus son installation (feuille et bouton retirés, mini-barre Chrome supprimée, manifeste avec `prefer_related_applications` vers `sn.bazila.market`). Le texte ci-dessous est conservé pour l'historique. Le bandeau de mise à jour du service worker reste actif pour la version web.
labels: role:transverse, epic:onboarding, P1
milestone: M0 · Socle & Onboarding
figma: 2:182

**En tant qu'** utilisateur régulier, **je veux** installer BAZILA sur mon écran d'accueil **afin de** l'ouvrir comme une app, la garder hors ligne et recevoir des notifications.

#### Critères d'acceptation
- Android Chrome : l'app intercepte `beforeinstallprompt` et affiche sa propre bannière « Ajouter BAZILA à l'écran d'accueil » après la première action réussie (profil créé ou première commande), jamais au premier écran.
- iOS Safari : un tutoriel illustré en 2 étapes (« Partager », « Sur l'écran d'accueil ») s'affiche au même moment, avec le bouton vocal 🔊.
- La bannière est refusable ; on la repropose au plus une fois par semaine.
- Une fois installée, l'app démarre en plein écran avec le splash (US-ONB-001), l'icône et la couleur de thème définies dans le manifeste.
- L'app est publiée sur le Play Store en Trusted Web Activity avec le même manifeste ; la fiche store est hors périmètre de cette story.

#### Notes techniques (PWA)
- Manifeste : `display: standalone`, `theme_color: #00A550`, icônes maskable 192/512, `id` stable.
- Les `assetlinks.json` du domaine doivent référencer la signature de la TWA.

---

## Authentification

### US-AUTH-001 · Me reconnecter rapidement (Bon retour)
labels: role:transverse, epic:auth, P0
milestone: M1 · Authentification & Profil
figma: 2:1195

**En tant qu'** utilisateur déjà connecté sur cet appareil, **je veux** retrouver mon compte à l'ouverture **afin de** me connecter en un geste.

#### Critères d'acceptation
- L'écran affiche l'avatar, « Bon retour, {prénom nom} », le rôle actif et la localité.
- Bouton principal « Empreinte » si la biométrie est activée, sinon « Entrer mon code PIN » devient le bouton principal.
- Lien « Ce n'est pas moi → Changer de compte » et liste « Autres comptes » (voir US-AUTH-007) avec « Ajouter un compte ».
- Le jeton de session est conservé 30 jours (Remember Me) ; passé ce délai, retour à la saisie du numéro.

#### Notes techniques (PWA)
- La session « Remember Me » est un refresh token stocké dans un cookie `HttpOnly; Secure; SameSite=Lax` (ou IndexedDB chiffré si le cookie est impossible), pas dans `localStorage`.
- Le bouton « Empreinte » n'apparaît que si `PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()` renvoie vrai et qu'une passkey existe pour ce compte sur cet appareil.

### US-AUTH-002 · Me connecter avec mon code PIN
labels: role:transverse, epic:auth, P0
milestone: M1 · Authentification & Profil
figma: 2:1299

**En tant qu'** utilisateur, **je veux** saisir un PIN à 6 chiffres **afin de** me connecter sans SMS quand la biométrie n'est pas disponible.

#### Critères d'acceptation
- PIN 6 chiffres défini à la première connexion après l'OTP ; stocké haché côté serveur et jamais en clair sur l'appareil.
- Clavier intégré ≥ 56px, points qui se remplissent, retour arrière.
- Lien « Code oublié ? Utiliser le SMS » qui relance le flux OTP puis la redéfinition du PIN.
- 5 échecs → blocage 15 min (US-AUTH-005).

#### Notes techniques (PWA)
- Le PIN est vérifié côté serveur (jamais comparé localement). Limitation de débit serveur : 5 essais / 15 min par compte et par appareil.

### US-AUTH-003 · Activer la connexion par empreinte
labels: role:transverse, epic:auth, P1
milestone: M1 · Authentification & Profil
figma: 2:1376

**En tant qu'** utilisateur, **je veux** activer l'empreinte digitale **afin de** me connecter sans rien taper.

#### Critères d'acceptation
- Proposé après la création du profil et depuis Confidentialité & Sécurité.
- Utilise la biométrie du système via WebAuthn (voir notes) ; aucune donnée biométrique ne quitte l'appareil.
- « Ignorer pour l'instant » toujours visible ; l'activation reste possible plus tard.
- Si l'appareil n'a pas de capteur, l'écran est sauté sans erreur.

#### Notes techniques (PWA)
- Implémentation : WebAuthn / passkey. Enrôlement avec `navigator.credentials.create()` : `authenticatorAttachment: "platform"`, `userVerification: "required"`, `residentKey: "preferred"`. Connexion avec `navigator.credentials.get()` sur un défi serveur.
- Backend relying party FIDO2 (ex. SimpleWebAuthn, py_webauthn) lié au domaine de production ; les passkeys ne survivent pas à un changement de domaine.
- L'invite Face ID / Touch ID / empreinte est celle du système : l'écran « Posez votre doigt » n'est que l'écran d'explication qui précède l'appel.
- Le titre « Empreinte » devient « Face ID » ou « Déverrouillage du téléphone » selon ce que l'OS annonce ; libellé générique « Connexion rapide » si inconnu.
- iOS : fonctionne dans Safari et dans la PWA installée depuis iOS 16.4. En dessous, l'étape est sautée sans erreur.

### US-AUTH-004 · Confirmer mon identité sur un nouvel appareil
labels: role:transverse, epic:auth, P1
milestone: M1 · Authentification & Profil
figma: 2:1445

**En tant qu'** utilisateur qui se connecte depuis un nouveau téléphone, **je veux** confirmer mon identité par SMS ou email **afin de** protéger mon compte et mon solde.

#### Critères d'acceptation
- Détection par empreinte d'appareil ; l'écran affiche la dernière connexion connue (appareil, ville, heure).
- Deux canaux : SMS au numéro masqué `+221 77 XXX XX XX`, email masqué `m***@gmail.com` (seulement si un email est renseigné).
- Après validation, l'appareil est ajouté à « Appareils connectés » (US-PROF-006).

#### Notes techniques (PWA)
- La détection de nouvel appareil repose sur l'absence de passkey et de cookie de session connus pour ce compte, pas sur une empreinte de navigateur fragile.
- Après confirmation, proposer immédiatement l'enrôlement d'une passkey (US-AUTH-003).

### US-AUTH-005 · Être informé d'un blocage temporaire
labels: role:transverse, epic:auth, P1
milestone: M1 · Authentification & Profil
figma: 2:1514

**En tant qu'** utilisateur ayant trop échoué, **je veux** voir clairement combien de temps mon compte est bloqué et comment le débloquer **afin de** ne pas rester coincé.

#### Critères d'acceptation
- Compte à rebours 15:00 visible, mis à jour chaque seconde, persistant si l'app est relancée.
- « Recevoir un SMS de déblocage » lance un OTP qui lève le blocage et force la redéfinition du PIN.
- « Contacter le support BAZILA » ouvre un appel ou WhatsApp vers le numéro support (à définir).

### US-AUTH-006 · Changer de rôle actif
labels: role:transverse, epic:auth, P0
milestone: M1 · Authentification & Profil
figma: 2:1569

**En tant que** producteur qui achète aussi, **je veux** basculer entre Producteur et Acheteur en deux taps **afin d'** utiliser un seul compte pour vendre et acheter.

#### Critères d'acceptation
- Accessible depuis « Mon profil » et depuis la bannière de rôle ; au plus deux taps depuis n'importe quel écran principal.
- Affiche le mode actif avec un résumé (ex. « 8 produits en vente · 3 offres en attente »).
- « Basculer vers Acheteur » recharge la navigation et la barre d'onglets du rôle cible sans déconnexion.
- Carte « Devenir Franchisé » avec bouton « Demander » qui crée une demande traitée par l'Admin (hors MVP côté admin, la demande est juste enregistrée).

#### Notes techniques (PWA)
- Le changement de rôle est un changement de route et de contexte côté client ; le service worker conserve les caches des deux rôles.

### US-AUTH-007 · Gérer plusieurs comptes sur un téléphone
labels: role:transverse, epic:auth, P2
milestone: M1 · Authentification & Profil
figma: 2:1668

**En tant que** membre d'une famille ou d'une coopérative partageant un téléphone, **je veux** avoir plusieurs comptes BAZILA et basculer entre eux **afin que** chacun garde ses ventes et son solde.

#### Critères d'acceptation
- Liste des comptes avec avatar, nom, rôle, localité et badge « Actif ».
- « Basculer » demande le PIN ou l'empreinte du compte cible.
- « Ajouter un compte » lance le flux numéro + OTP sans déconnecter le compte courant.
- « Se déconnecter de tous les comptes » demande une confirmation rouge.

---

## Profil & paramètres

### US-PROF-001 · Consulter mon profil
labels: role:transverse, epic:profil, P0
milestone: M1 · Authentification & Profil
figma: 330:15647 330:14926 2:2579

**En tant qu'** utilisateur, **je veux** voir mon profil et accéder à mes réglages **afin de** gérer mon compte au même endroit.

#### Critères d'acceptation
- En-tête : avatar, nom, puces de rôles (🌾 Producteur, 🛒 Acheteur), localité.
- Trois compteurs : ventes ou achats, note moyenne, année « Membre depuis ».
- Sections : Mon compte (Modifier mon profil, Mes adresses pour un acheteur, Mes profils), Préférences (Notifications, Confidentialité & Sécurité), Aide & Support (Centre d'aide), Se déconnecter.
- La déconnexion demande confirmation et conserve les comptes mémorisés (US-AUTH-001).

### US-PROF-002 · Modifier mon profil
labels: role:transverse, epic:profil, P0
milestone: M1 · Authentification & Profil
figma: 330:15756 2:2796

**En tant qu'** utilisateur, **je veux** modifier ma photo, mes noms, mon email, ma bio et ma langue **afin que** mon profil reste à jour.

#### Critères d'acceptation
- Téléphone affiché mais non modifiable (changement de numéro = flux dédié, P2).
- Email optionnel, validé par format ; bio ≤ 200 caractères.
- Langue via puces (Wolof, Français, Pulaar, Sérère), appliquée dès l'enregistrement.
- « Enregistrer » en haut à droite, désactivé tant que rien n'a changé ; toast de confirmation.

### US-PROF-003 · Vérifier mon identité (KYC)
labels: role:transverse, epic:kyc, P0
milestone: M1 · Authentification & Profil
figma: 330:15152 2:2888

**En tant que** producteur, **je veux** envoyer ma CNI, un selfie et une photo de mon exploitation **afin de** recevoir des paiements sans limite et obtenir le badge « Vérifié ».

#### Critères d'acceptation
- Trois étapes avec état « À faire / ✓ Fait » : CNI recto/verso, selfie avec CNI, photo de l'exploitation (producteur uniquement).
- Photos prises depuis l'app, compressées < 1 Mo, envoyées en HTTPS, supprimables avant soumission.
- Quatrième étape « Validation BAZILA » en statut « En attente » puis « Validé » ou « Refusé » avec motif (traitement côté Admin, US-ADM à venir).
- Tant que le KYC n'est pas validé, un producteur peut publier mais les retraits sont plafonnés (seuil à définir, placeholder 100 000 FCFA).

#### Notes techniques (PWA)
- Capture via `<input type="file" accept="image/*" capture="environment">` (CNI, exploitation) et `capture="user"` pour le selfie ; `getUserMedia` avec gabarit superposé pour guider le selfie avec CNI quand l'API est disponible.
- Compression côté client (canvas, cible < 1 Mo, EXIF orientation corrigée) avant envoi ; reprise de l'envoi à la reconnexion si la connexion coupe.

#### Parcours guidé (livré)
- Accueil : pourquoi vérifier (plafond de retrait affiché depuis les paramètres), ce qu'il faut prévoir, confidentialité des photos, statut du dossier (à faire, reçu, vérifié, à reprendre avec motif).
- Chaque étape s'ouvre en plein écran : 3 conseils illustrés, bouton vocal 🔊, caméra intégrée avec gabarit (cadre de carte, ovale du visage + carte), repli sur l'appareil photo du téléphone ou la galerie.
- Vérification avant envoi : alerte si la photo semble floue, sombre ou surexposée (conseil, jamais bloquant) ; envoi avec « Réessayer » si le réseau coupe, la photo est gardée.
- Après un refus, le motif reste affiché jusqu'au nouvel envoi et les photos à reprendre sont signalées (déduites du motif : illisible ou non conforme → CNI, selfie non conforme → selfie, pièce expirée → CNI et selfie).

### US-PROF-004 · Localiser mon exploitation
labels: role:transverse, epic:profil, P1
milestone: M1 · Authentification & Profil
figma: 330:15226 2:2985

**En tant que** producteur, **je veux** indiquer où se trouve mon exploitation et sa surface **afin que** les acheteurs filtrent par région et que la logistique soit possible.

#### Critères d'acceptation
- Bouton « Utiliser ma position GPS » qui préremplit Région, Département, Commune/Village par géocodage inversé.
- Saisie manuelle possible via listes déroulantes (référentiel administratif du Sénégal).
- Surface cultivée en hectares, sélecteur +/− par pas de 0,5.
- Conformément à US-PROF-006, seule la région est visible des acheteurs, jamais la position précise.

### US-PROF-005 · Régler mes notifications
labels: role:transverse, epic:notifications, P1
milestone: M1 · Authentification & Profil
figma: 330:15824 2:3073

**En tant qu'** utilisateur, **je veux** choisir pour chaque type d'événement si je reçois un push, un SMS, ou les deux **afin de** ne recevoir que ce qui m'importe sans manquer une vente.

#### Critères d'acceptation
- Interrupteur global « Toutes les notifications » puis groupes : Ventes & Offres, Commandes & Livraisons, BAZILA & Marché.
- Chaque ligne a deux toggles Push et SMS, taille 51×31px.
- Les SMS liés aux paiements ne peuvent pas être désactivés (exigence de confirmation par SMS).
- Les réglages sont synchronisés côté serveur et appliqués dans la minute.

#### Notes techniques (PWA)
- Push = Web Push (VAPID) via le service worker. Sur iOS, le toggle Push est désactivé avec l'explication « Installez BAZILA sur votre écran d'accueil pour recevoir les notifications » tant que la PWA n'est pas installée (iOS ≥ 16.4).
- La permission de notification n'est demandée qu'après une action de l'utilisateur sur cet écran, jamais au premier lancement.

### US-PROF-006 · Gérer confidentialité et sécurité
labels: role:transverse, epic:profil, P1
milestone: M1 · Authentification & Profil
figma: 330:15979 2:3260

**En tant qu'** utilisateur, **je veux** contrôler ma sécurité et mes données **afin de** rester maître de mon compte.

#### Critères d'acceptation
- Sécurité : empreinte (activée/désactivée), code PIN (changer), appareils connectés (liste avec révocation).
- Confidentialité : visibilité du profil (tous les acheteurs / acheteurs vérifiés), partage de localisation (région uniquement par défaut), historique de navigation (effacer).
- Mes données : « Télécharger mes données » (export JSON envoyé par email ou lien), « Supprimer mon compte » en rouge avec double confirmation et délai de rétractation de 30 jours.

#### Notes techniques (PWA)
- « Empreinte digitale » correspond à la gestion des passkeys WebAuthn : activer (enrôler), désactiver (révoquer la clé publique côté serveur). Libellé adapté selon l'OS (Face ID, Touch ID, empreinte).
- « Appareils connectés » liste une entrée par passkey et par session active (nom d'appareil déduit du user agent, date de dernière utilisation) ; « Révoquer » invalide la clé et les refresh tokens associés.
- « Historique de navigation » : vider les caches locaux (IndexedDB, Cache Storage) en plus de l'historique serveur.
- « Télécharger mes données » génère un export asynchrone envoyé par lien SMS/email (pas de téléchargement bloquant dans l'onglet).

### US-NOTIF-001 · Consulter le centre de notifications
labels: role:transverse, epic:notifications, P1
milestone: M4 · Acheteur : Négociation & Avis
figma: 330:16073 2:3395

**En tant qu'** utilisateur, **je veux** retrouver toutes mes notifications dans l'app **afin de** ne pas dépendre des SMS et de retrouver une information passée.

#### Critères d'acceptation
- Liste groupée par jour (Aujourd'hui, Hier, date), chaque entrée avec icône de type, titre, heure, texte.
- Types au MVP : paiement reçu, nouvelle offre, commande prête, nouvelle évaluation, alerte prix, label BAZILA.
- Tap sur une notification ouvre l'écran concerné (commande, négociation, produit).
- « Tout lire » marque tout comme lu ; badge de compteur sur l'icône cloche de l'accueil.

#### Notes techniques (PWA)
- Le centre de notifications est la source de vérité : il s'alimente depuis le serveur, pas depuis les push reçus, pour rester complet même sans permission push (cas iOS non installé).

