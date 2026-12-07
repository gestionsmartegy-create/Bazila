<!-- figma-file: fzpXzvgCR0PuEc0tGydpMx -->
# User stories · Administration web

Console d'administration **web** (ordinateur, référence 1440 px), distincte de la PWA : `apps/admin`. Les écrans admin mobiles de la PWA (`apps/pwa/src/admin`, US-ADM-001 à 006) sont conservés pour un usage d'appoint sur téléphone ; les deux consomment la même API `/v1/admin`.

- Maquettes : Figma « admin — Wireframes développeur » (`fzpXzvgCR0PuEc0tGydpMx`), reconstruit depuis le prototype Manus `bazilamockup-gfoy6uzx.manus.space/admin`. Page 02 = écrans A01–A16, page 03 = modales A04/A06/A08/A11, page 04 = variantes S01–S12. La page 99 (archive) est hors périmètre.
- Charte propre à l'admin : vert action `#007F40`, texte `#132019`, fond blanc, vert léger `#E8F5ED`, accents lavande `#F0EFFF`, ambre `#FFF5DA`, corail `#FFF0ED`, menthe `#E7F8F0` ; Inter.
- Règle des maquettes : **aucun formulaire ni règle inventés**. Quand un bouton n'a pas d'écran conçu (Ajouter un utilisateur, Créer un rapport…), il affiche l'état documenté (S01–S03) jusqu'à ce que l'écran soit conçu.

Décisions du propriétaire (2026-10-07) :
- Connexion des collaborateurs : ~~téléphone + OTP + PIN~~ → **email + mot de passe + code d'une application d'authentification (TOTP)** depuis le 2026-12-06 (API-WEB-017) : ne dépend plus de l'envoi de SMS. La passkey obligatoire sera traitée plus tard.
- Paiements au-delà de **500 000 FCFA** : **second approbateur obligatoire**, différent de celui qui a préparé ou examiné la demande.
- Périmètre : les 12 rubriques, avec les tâches backend correspondantes (`API-WEB-…`, label `type:tech`).

Points encore ouverts (à trancher en revue) : règle de double contrôle des dossiers KYC à risque élevé (A16 l'annonce, aucun écran ne la montre) ; règle bloquante d'activation d'un kiosque (incohérence Ndar Tout, A10/A11) ; session assistée du support (décrite en A12, non conçue).

---

## Écrans

### US-WEB-001 · Accéder à la console d'administration web
labels: role:admin, epic:socle-admin, P0
milestone: M10 · Admin web : socle et rubriques existantes
figma: 6:2 13:1761

**En tant que** membre de l'équipe BAZILA, **je veux** une console web sur mon ordinateur avec un menu et une recherche **afin de** traiter mes dossiers plus vite que sur téléphone.

#### Critères d'acceptation
- Application web `apps/admin` (React + Vite + Tailwind), **sans** service worker ni manifeste : c'est un site, pas une PWA. Servie sur son propre sous-domaine.
- Connexion par **email professionnel + mot de passe**, puis le **code à 6 chiffres d'une application d'authentification** (Google Authenticator, Authy…), à chaque connexion (API-WEB-017). Au premier accès : QR code à scanner, confirmation par un premier code, puis 10 codes de secours à usage unique, affichés une seule fois. Seuls les comptes ayant un rôle interne (admin, super admin, support) entrent ; les autres voient « Cet espace est réservé à l'équipe BAZILA ».
- Mise en page : menu latéral « BAZILA CONTROL ROOM » groupé **Pilotage** (Vue d'ensemble, Utilisateurs, Validation KYC, Transactions, Paiements, Litiges, Kiosques, Support) et **Configuration** (Accès & rôles, Sécurité, Rapports, Paramètres), avec compteurs d'actions ; barre du haut avec fil d'Ariane, recherche, « Aujourd'hui », Notifications, nom et rôle.
- Chaque rubrique a sa propre URL (`/kyc`, `/paiements`…) : lien direct, bouton retour et rafraîchissement fonctionnent (écart assumé avec la maquette, qui garde tout sous `/admin`).
- Les entrées que le rôle ne permet pas sont masquées ; l'API refuse de toute façon (API-WEB-002).
- Le menu se réduit en rail d'icônes (S12) ; tables à défilement horizontal local sous 1180 px ; modales avec focus piégé, Échap et retour du focus.
- Recherche ⌘K : utilisateurs (nom, téléphone), commandes (référence), dossiers KYC, litiges (API-WEB-003).
- Notifications : panneau « 1 dossier KYC à risque élevé · 3 paiements demandent un contrôle » avec « Voir les actions » (API-WEB-015).
- Session : le jeton d'accès (12 h) est gardé pour l'onglet uniquement ; à expiration ou à la fermeture de l'onglet, retour à la connexion puis à la page demandée. Aucun compte n'est mémorisé sur un ordinateur partagé.

### US-WEB-002 · Piloter la plateforme depuis la vue d'ensemble
labels: role:admin, epic:dashboard, P1
milestone: M10 · Admin web : socle et rubriques existantes
figma: 6:2

**En tant qu'** administrateur, **je veux** voir l'activité du jour et ce qui attend une décision **afin de** traiter d'abord ce qui a le plus d'impact.

#### Critères d'acceptation
- « Bonjour, {prénom}. » et quatre indicateurs : Volume de transactions (FCFA, ce mois, variation), Producteurs actifs (+ nouveaux ce mois), Commandes livrées (30 derniers jours), Cas à traiter (KYC, paiements, litiges, avec le nombre d'urgents).
- Bandeau « {n} actions demandent une décision · Votre file de priorité » ; « Ouvrir les files d'action » mène à la conformité (KYC).
- Graphique « Volume de transactions » sur 12 mois avec la variation ; « À surveiller » : paiements inhabituels, KYC à risque élevé, kiosques sous seuil, chacun ouvrant son module.
- « Derniers dossiers reçus » (dossier, profil, risque, Examiner → A04) et « Activité de la plateforme » (dernières décisions horodatées, depuis le journal d'audit).
- « Actualiser » recalcule ; l'heure de calcul est affichée (cache 5 min, API-WEB-004).

### US-WEB-003 · Rechercher et gérer les utilisateurs
labels: role:admin, epic:utilisateurs, P1
milestone: M10 · Admin web : socle et rubriques existantes
figma: 6:161 13:671

**En tant qu'** administrateur, **je veux** retrouver un utilisateur et voir l'état de son compte **afin de** répondre au support et traiter les abus.

#### Critères d'acceptation
- Indicateurs : Utilisateurs actifs (variation vs mois dernier), Nouveaux cette semaine (inscrits aujourd'hui), Profils à contrôler (traités sous 24 h).
- Recherche par nom, téléphone ou identifiant ; filtres rôle, zone, état (Actif, À vérifier, Suspendu) ; tableau Utilisateur (avatar, UID), Rôle, Zone, État, Dernière activité ; pagination.
- Un clic ouvre la fiche existante (profil, rôles, KYC, appareils, dernières transactions, litiges, notes) avec les actions déjà disponibles : suspendre / réactiver, déconnecter tous les appareils, rôles, demande « Devenir franchisé ». Chaque action est journalisée.
- « Ajouter » affiche « Création d'utilisateur disponible dans le produit final » (S01) : aucun formulaire n'est conçu.

### US-WEB-004 · Contrôler les dossiers KYC avant toute opération sensible
labels: role:admin, epic:kyc, P0
milestone: M10 · Admin web : socle et rubriques existantes
figma: 6:305 10:2 13:706 13:902 13:695

**En tant qu'** administrateur, **je veux** examiner les pièces et les incohérences d'un dossier avant de décider **afin que** chaque validation soit tracée et jamais automatique.

#### Critères d'acceptation
- Bandeau « Décision assistée, jamais automatique » ; compteurs Tous les profils / Producteur / Acheteur / Franchisé ; onglets Tous, À vérifier, Risque élevé, Validés ; recherche, filtres, export CSV.
- Tableau : dossier (nom, ville, KYC-xxxx), type, soumis il y a, pièces reçues, **risque** (Faible / Moyen / Élevé, API-WEB-005), état, Ouvrir.
- Modale A04 : statut, soumis, pièces, décision requise ; « Contrôle documentaire » avec les 4 pièces (recto, verso, selfie, attestation ou contrat kiosque) et l'aperçu de la pièce choisie, en plein écran et zoomable (l'API sert déjà les fichiers) ; « Éléments à confirmer » ; chronologie du dossier.
- Actions : **Valider le dossier**, **Refuser** (motif obligatoire, envoyé à l'utilisateur), **Demander un complément** (pièce attendue + message, le dossier repasse « À compléter »).
- Variantes : risque élevé (S04) ; dossier validé (S05) sans boutons de décision, « Décision requise : Non ».
- Si le double contrôle des dossiers à risque élevé est activé dans les paramètres, la première validation passe le dossier en « Second contrôle » et un autre administrateur confirme.

### US-WEB-005 · Suivre les transactions et leurs exceptions
labels: role:admin, epic:paiement, P1
milestone: M11 · Admin web : trésorerie, réseau et gouvernance
figma: 6:506 10:227 13:1119 13:1311 13:1668

**En tant qu'** administrateur, **je veux** voir tous les flux d'argent et isoler les exceptions **afin de** garantir que chaque franc est expliqué.

#### Critères d'acceptation
- Indicateurs du jour : Encaissements, Commissions estimées, Taux de succès ; « Télécharger le journal » (CSV).
- Compteurs par flux : Tous, Encaissement, Commission, Remboursement, Exception (nombre et montant) ; onglets Tous, À vérifier, Réussie, Échec ; période ; recherche (n° de commande, montant, bénéficiaire).
- Tableau : référence (#BZ / CMD), flux, parties, montant FCFA, canal (Wave, espèces, solde BAZILA), état, heure ; état vide explicite quand les filtres ne renvoient rien (S10 n'en conçoit pas : message simple).
- Modale A06 « Journal de transaction » : montant, type, canal ; Qui est impliqué ? ; Preuve et risque (référence unique, canal et montant reçus, nouveau bénéficiaire) ; événements enregistrés.
- « Envoyer au contrôle » uniquement pour « À vérifier » ; pour Réussie / Échec : « Télécharger le reçu » et « Fermer » (S06A/B).

### US-WEB-006 · Valider les retraits avec un double contrôle au-delà du seuil
labels: role:admin, epic:paiement, P0
milestone: M11 · Admin web : trésorerie, réseau et gouvernance
figma: 8:172 10:419 13:1533

**En tant qu'** administrateur habilité, **je veux** valider chaque retrait après lecture des contrôles **afin qu'** aucun décaissement ne parte sans vérification.

#### Critères d'acceptation
- En-tête « Demandes à valider · {montant} FCFA · {n} demandes en attente, {k} exigent une attention particulière » ; solde contrôlé, bénéficiaires analysés, SLA moyen.
- Onglets À traiter, Approuvés, Historique ; filtres, export.
- Tableau : demande (PAY-AAAA-nnnn, heure), bénéficiaire, canal (numéro masqué « •• 48 29 »), montant, contrôle (Contrôles OK, Nouveau bénéficiaire, Montant élevé), état. Le statut de paiement est distinct du contrôle de risque.
- Modale A08 « Approuver ce paiement ? » : référence, bénéficiaire, canal, montant, checklist (solde disponible confirmé, bénéficiaire conforme, historique cohérent) ; Annuler / Approuver le paiement ; Refuser avec motif.
- **Au-delà de 500 000 FCFA** (valeur réglable, A16) : la première approbation passe la demande en « Second contrôle » ; un **autre** administrateur habilité confirme. Personne ne confirme seul une demande qu'il a déjà approuvée (S09 montre la même checklist : l'écran ajoute l'étape et le nom du premier approbateur).
- Le décaissement Wave ne part qu'après la dernière approbation (API-WEB-007). Chaque étape est journalisée et le producteur voit « En vérification ».

### US-WEB-007 · Prioriser et résoudre les litiges
labels: role:admin, epic:litiges, P1
milestone: M10 · Admin web : socle et rubriques existantes
figma: 8:330

**En tant qu'** administrateur du service qualité, **je veux** une file de litiges priorisée avec le dossier ouvert à côté **afin de** répondre dans le délai cible.

#### Critères d'acceptation
- Bandeau « {n} litiges ouverts · délai cible de première réponse : 4 heures » ; « Règles de résolution ».
- Colonnes (kanban) : Nouveaux, En investigation, Résolus aujourd'hui (nombre, temps moyen) ; carte : LIT-nnnn, priorité (Haute / Moyenne), type, commande et produit, agent assigné, ancienneté.
- Dossier sélectionné à droite : description, pièces reçues, puis **Demander un complément** et **Proposer une résolution**, qui ouvre les décisions existantes (remboursement total ou partiel, clôture sans remboursement, médiation).
- Priorité Haute si > 100 000 FCFA ou ouvert depuis > 48 h (règle existante US-ADM-004).

### US-WEB-008 · Ouvrir et superviser le réseau de kiosques
labels: role:admin, epic:kiosques, P1
milestone: M11 · Admin web : trésorerie, réseau et gouvernance
figma: 8:421 10:564 13:1696

**En tant qu'** administrateur habilité, **je veux** valider chaque kiosque avant son premier encaissement et suivre le réseau **afin d'** éviter l'ouverture d'un point de vente non conforme.

#### Critères d'acceptation
- Bandeau « Ouverture contrôlée du réseau » et parcours en 4 contrôles : 1 Pré-dossier (exploitant, contrat, zone), 2 Audit terrain (adresse, photos, équipements), 3 Test d'encaissement (wallet, commission, reçu), 4 Activation (accord final, traçabilité).
- Compteurs : Dossiers à valider, Audit terrain en cours, Sous surveillance, Kiosques actifs ; « Créer un dossier ».
- Couverture par région (Dakar, Thiès, Saint-Louis, Kaolack, Ziguinchor) ; « Blocages d'ouverture » (justificatif manquant, test de paiement requis, visite de suivi due).
- Onglets À valider, En audit, Actif, Sous surveillance (S11) ; tableau Kiosque, Région, Exploitant, Contrôle actuel, État, Mise à jour, Examiner.
- Modale A11 « Valider Kiosque {nom} ? » : les 4 contrôles avec leur état ; **Valider et activer** refusé par le serveur tant qu'un contrôle bloquant manque ; Demander un complément ; suivi 30 jours après ouverture.

### US-WEB-009 · Aider les utilisateurs sans devenir une faille de sécurité
labels: role:admin, epic:support, P1
milestone: M11 · Admin web : trésorerie, réseau et gouvernance
figma: 8:590 13:684

**En tant qu'** agent support, **je veux** traiter les demandes avec le contexte utile, sans jamais voir de secret **afin d'** aider vite et en sécurité.

#### Critères d'acceptation
- Règle affichée : les équipes BAZILA ne voient jamais le PIN, le code OTP ni les codes de récupération.
- File « Demandes à traiter » : ticket SUP-nnnn, utilisateur, demande, contrôle requis (identité à confirmer, double vérification), priorité ; « Créer un ticket » (S02 tant que le formulaire n'est pas conçu).
- Qualité de service : temps de réponse moyen et part des premières réponses en moins de 30 minutes.
- Actions de compte, toutes journalisées : **Réinitialiser l'accès** (lien à durée limitée envoyé par SMS, le support ne définit aucun PIN, preuve d'identité requise) ; **Récupérer un compte** (changement de téléphone, double contrôle) ; **Clore les sessions** (révoque les appareils connus). La **session assistée** reste hors périmètre tant qu'elle n'est pas conçue.

### US-WEB-010 · Attribuer les accès de l'équipe interne
labels: role:admin, epic:acces, P1
milestone: M11 · Admin web : trésorerie, réseau et gouvernance
figma: 9:304 13:1503 13:1518

**En tant que** Super Admin, **je veux** donner à chacun le juste niveau d'accès **afin de** respecter le moindre privilège.

#### Critères d'acceptation
- Compteurs : Super Admin, Admins opérationnels, Agents Support, Accès temporaires actifs.
- Trois rôles décrits, avec « Rôle sélectionné » : Autorisé / Interdit ou limité (matrice S07 Admin, S08 Support), appliquée **côté serveur** (API-WEB-002).
- « Qui valide quoi ? » : Support documente et escalade, Admin décide dans les seuils, Super Admin gère exceptions, politiques et droits.
- Tableau « Accès en cours » : collaborateur, rôle, protection (PIN, passkey plus tard), dernière activité, revue d'accès (à jour, à revoir tous les 90 jours) ; « Exporter la revue ».
- « Inviter un collaborateur » : numéro de téléphone + rôle (formulaire minimal, à valider en revue puisque la maquette ne le montre pas). Retirer un accès est immédiat et journalisé.

### US-WEB-011 · Surveiller la sécurité des comptes
labels: role:admin, epic:securite, P1
milestone: M11 · Admin web : trésorerie, réseau et gouvernance
figma: 9:485

**En tant que** Super Admin ou admin sécurité, **je veux** voir les sessions, récupérations et changements sensibles **afin de** réagir avant un abus.

#### Critères d'acceptation
- Indicateurs : comptes internes protégés (aujourd'hui par PIN, demain par passkey), récupérations à contrôler (dont à risque élevé), alertes de connexion (nouvel appareil ou zone).
- « Décisions de sécurité » : changements de téléphone, récupérations, nouvelles sessions administrateur, avec niveau (Élevé, Moyen, Info) et Examiner.
- « Ouvrir le registre d'audit » : journal des actions privilégiées, filtrable (qui, quoi, cible, période), non modifiable.
- « Politiques d'accès » : état des contrôles (authentification, réinitialisation par lien expirant, blocage défensif après tentatives) ; modification réservée au Super Admin.

### US-WEB-012 · Préparer les rapports de pilotage
labels: role:admin, epic:rapports, P2
milestone: M11 · Admin web : trésorerie, réseau et gouvernance
figma: 9:628

**En tant qu'** administrateur, **je veux** des synthèses prêtes à partager **afin de** préparer le pilotage quotidien et les comités.

#### Critères d'acceptation
- Quatre rapports : Synthèse opérationnelle (aujourd'hui : volumes, commandes, exceptions), Rapport des paiements (semaine : décaissements et contrôles), Rapport réseau kiosques (mois : ventes, disponibilité, alertes), Journal de conformité (mois : décisions KYC).
- « Ouvrir » affiche le rapport et propose l'export CSV ; réservé aux rôles avec droit d'export.
- « Créer un rapport » : état documenté tant que le formulaire n'est pas conçu (pas de filtres ni formats supposés).

### US-WEB-013 · Régler les règles de contrôle de la plateforme
labels: role:admin, epic:parametres, P1
milestone: M10 · Admin web : socle et rubriques existantes
figma: 9:724

**En tant que** Super Admin, **je veux** régler les contrôles et alertes **afin que** les règles s'appliquent sans déploiement.

#### Critères d'acceptation
- « Règles opérationnelles » avec interrupteurs : Validation KYC (double contrôle des dossiers à risque élevé), Paiements (seuil d'approbation renforcée, 500 000 FCFA par défaut, montant réglable), Notifications (résumé opérationnel chaque matin), Réseau kiosques (alerte de stock sous le seuil).
- Les paramètres existants (commissions, frais de livraison, plafonds, expiration des offres, relance Click & Collect, prix du marché) restent accessibles sur la même page.
- Chaque changement est versionné (auteur, date, ancienne et nouvelle valeur) et visible dans le registre d'audit ; libellés accessibles corrects (« Désactiver… » quand l'interrupteur est actif).

---

## Tâches backend

### API-WEB-001 · Ouvrir l'API à l'origine de l'admin web
labels: role:admin, epic:socle-admin, P0
milestone: M10 · Admin web : socle et rubriques existantes

**Pourquoi** : CORS n'autorise aujourd'hui que `PWA_PUBLIC_URL`. L'admin web vit sur un autre sous-domaine et doit s'authentifier avec les mêmes routes.

**À faire**
- Variable `ADMIN_PUBLIC_URL` ; CORS avec la liste des deux origines, `credentials: true`.
- Vérifier le cookie de session (domaine, `SameSite`) pour qu'il fonctionne depuis les deux origines du même site, sans l'élargir à des tiers.
- Connexion de l'équipe : `POST /v1/auth/staff/login` `{onboardingToken, pin}` qui exige l'OTP vérifié **côté serveur** (aujourd'hui `/pin/login` accepte `{phone, pin}` sans OTP, l'obligation n'est tenue que par la PWA) et refuse les comptes sans rôle interne ; ne pose pas le cookie `bz_device` (pas de compte mémorisé sur un poste partagé). Journal d'audit « nouvelle session administrateur ».
- Garde-fou : un compte sans rôle interne reçoit 403 sur `/v1/admin/*` (déjà le cas).
- Passkeys : hors périmètre pour l'instant (le `rpID` WebAuthn est celui de la PWA ; à revoir avec la décision passkey).
- Tests : préflight depuis l'origine admin acceptée, origine inconnue refusée ; connexion équipe refusée sans OTP, sans PIN, pour un acheteur, pour un compte suspendu.

### API-WEB-002 · Rôles internes et permissions appliqués côté serveur
labels: role:admin, epic:acces, P0
milestone: M10 · Admin web : socle et rubriques existantes

**Pourquoi** : seuls `admin` et `agent` existent. Le Figma demande Super Admin, Admin (dont « habilité » pour paiements et kiosques, « sécurité » pour A14) et Support, avec une matrice Autorisé / Interdit.

**À faire**
- Rôles `super_admin`, `admin`, `support` (le rôle `admin` existant est conservé) et permissions nommées dans `packages/shared` (ex. `kyc.decide`, `payouts.approve`, `kiosks.activate`, `security.manage`, `roles.manage`, `reports.export`, `support.account_actions`), avec la matrice rôle → permissions et des habilitations individuelles (« admin habilité »).
- `requirePermission(...)` en remplacement progressif de `adminGuard` ; rôle vérifié en base, compte non suspendu.
- `GET /v1/admin/me` : rôles, permissions, prénom, pour que l'interface masque ce qui n'est pas permis.
- Migration ; tests de la matrice (le support ne peut ni approuver un paiement ni activer un kiosque).

### API-WEB-003 · Recherche globale
labels: role:admin, epic:socle-admin, P1
milestone: M10 · Admin web : socle et rubriques existantes

- `GET /v1/admin/search?q=` : utilisateurs (nom, téléphone, UID), commandes (référence), dossiers KYC, litiges ; 5 résultats par catégorie, insensible aux accents (pg_trgm déjà utilisé pour le catalogue).
- Téléphones masqués pour le rôle support.

### API-WEB-004 · Vue d'ensemble et listes paginées pour le web
labels: role:admin, epic:dashboard, P1
milestone: M10 · Admin web : socle et rubriques existantes

- Compléter `GET /v1/admin/dashboard` : commandes livrées sur 30 jours, cas à traiter et urgents, série 12 mois du volume, « À surveiller » (paiements inhabituels, KYC à risque élevé, kiosques sous seuil), activité récente (journal d'audit) ; cache serveur 5 min avec l'heure de calcul (reste de TECH-013).
- `GET /v1/admin/users` : pagination réelle (aujourd'hui plafonnée à 50 résultats, `total` compte tous les utilisateurs), tri, filtres rôle / zone / état / recherche, dernière activité ; compteurs actifs, nouveaux de la semaine, profils à contrôler. Les listes admin ne chargent plus des tables entières en mémoire.

### API-WEB-005 · KYC : risque, filtres, complément et second contrôle
labels: role:admin, epic:kyc, P0
milestone: M10 · Admin web : socle et rubriques existantes

- Niveau de risque calculé et expliqué (première version : refus antérieur, pièce manquante ou illisible, incohérence nom / numéro, ancienneté > 24 h, franchisé) ; règle à valider en revue.
- Liste filtrable (type, état, risque), compteurs par type, export CSV ; référence `KYC-nnnn`.
- `POST /v1/admin/kyc/:userId/request-info` : pièce attendue + message, statut « À compléter », notification et SMS.
- Second contrôle optionnel des dossiers à risque élevé, piloté par le paramètre `kyc_dual_control_high_risk` : le second valideur doit être différent du premier.
- Chronologie du dossier depuis le journal d'audit.

### API-WEB-006 · Journal unifié des transactions
labels: role:admin, epic:paiement, P1
milestone: M11 · Admin web : trésorerie, réseau et gouvernance

- `GET /v1/admin/transactions` : flux encaissement (paiements de commande), commission (part BAZILA), remboursement (litiges), exception (paiement en attente anormalement long ou échoué) ; filtres type / état / période / recherche ; compteurs et montants par flux ; encaissements du jour, commissions estimées, taux de succès.
- `GET /v1/admin/transactions/:ref` : parties, canal, preuves, événements.
- `POST /v1/admin/transactions/:ref/review` : « Envoyer au contrôle » (drapeau + journal d'audit).
- Export CSV du journal.

### API-WEB-007 · Retraits soumis à validation, double approbation au-delà du seuil
labels: role:admin, epic:paiement, P0
milestone: M11 · Admin web : trésorerie, réseau et gouvernance

**Pourquoi** : un retrait producteur part aujourd'hui immédiatement (paiement simulé). Le Figma et la décision du propriétaire exigent une validation, et une seconde au-delà de 500 000 FCFA.

**À faire**
- Nouveau cycle de vie des retraits : `pending_review` → (`second_review` si montant > seuil) → `approved` → décaissement (`done` / `failed`) ; `rejected` avec motif.
- Contrôles calculés : solde disponible, nouveau bénéficiaire (premier retrait vers ce numéro), montant élevé (> seuil), historique de paiement ; références `PAY-AAAA-nnnn`.
- `GET /v1/admin/payouts` (onglets À traiter / Approuvés / Historique, totaux, SLA moyen), `POST /v1/admin/payouts/:id/approve`, `POST /v1/admin/payouts/:id/reject`.
- Séparation des tâches : le second approbateur doit être différent du premier ; une personne ne peut pas approuver un retrait vers son propre compte. Seuil lu dans le paramètre `payout_dual_approval_threshold` (500 000 FCFA par défaut).
- Côté producteur : statut « En vérification » dans l'écran Revenus ; notification à chaque étape. Journal d'audit à chaque décision.
- Tests : < seuil (une approbation), > seuil (deux approbateurs distincts), même personne refusée, refus.

### API-WEB-008 · Litiges : file priorisée et suivi des délais
labels: role:admin, epic:litiges, P1
milestone: M10 · Admin web : socle et rubriques existantes

- Priorité (Haute / Moyenne), agent assigné, étape (Nouveau, En investigation, Résolu), horodatage de première réponse ; délai cible 4 h (paramètre).
- `POST /v1/admin/disputes/:id/assign`, `POST /v1/admin/disputes/:id/request-info`.
- Statistiques : résolus aujourd'hui, temps moyen de résolution.
- Rappel : un remboursement ne fait aujourd'hui que diminuer le solde du producteur ; le remboursement réel à l'acheteur arrive avec TECH-003 (Wave au réel).

### API-WEB-009 · Réseau de kiosques : dossier d'ouverture et activation contrôlée
labels: role:admin, epic:kiosques, P1
milestone: M11 · Admin web : trésorerie, réseau et gouvernance

Reprend et remplace l'écran Kiosques de TECH-013 (#104).
- Dossier d'ouverture par kiosque : 4 contrôles (pré-dossier, audit terrain, test d'encaissement, activation) avec état, pièces et auteur ; états du kiosque `a_valider`, `en_audit`, `actif`, `sous_surveillance`.
- `POST /v1/admin/kiosks` (créer un dossier), `GET /v1/admin/kiosks` (onglets, compteurs, couverture par région, blocages), `POST /v1/admin/kiosks/:id/checks/:step`, `POST /v1/admin/kiosks/:id/activate` **refusé** tant qu'un contrôle bloquant manque ; suivi 30 jours.
- Tests : activation refusée sans test d'encaissement.

### API-WEB-010 · Support : tickets et actions de compte sécurisées
labels: role:admin, epic:support, P1
milestone: M11 · Admin web : trésorerie, réseau et gouvernance

- Table `support_tickets` (référence SUP-nnnn, utilisateur, demande, contrôle requis, priorité, statut, assigné, horodatages) ; liste et statistiques de temps de réponse.
- Réinitialisation de l'accès : lien à usage unique et expirant envoyé par SMS, qui permet à l'utilisateur de définir lui-même un nouveau PIN ; aucune route ne renvoie de PIN, d'OTP ou de secret.
- Récupération de compte (changement de téléphone) avec double contrôle ; clôture des sessions (réutilise `logout-all`).
- Toutes les actions journalisées avec le ticket associé.

### API-WEB-011 · Équipe interne : invitations, revue des accès
labels: role:admin, epic:acces, P1
milestone: M11 · Admin web : trésorerie, réseau et gouvernance

- `GET /v1/admin/team` : collaborateurs, rôle, protection, dernière activité, date de dernière revue (90 jours).
- Aujourd'hui aucune route ne peut attribuer `admin` (seulement en base ou dans le jeu de démo). `POST /v1/admin/team/invite` (téléphone + rôle, SMS d'invitation), `POST /v1/admin/team/:id/role`, `DELETE /v1/admin/team/:id` (retrait immédiat, sessions révoquées) ; réservé à `roles.manage`.
- Export CSV de la revue d'accès.

### API-WEB-012 · Sécurité : signaux et registre d'audit
labels: role:admin, epic:securite, P1
milestone: M11 · Admin web : trésorerie, réseau et gouvernance

- `GET /v1/admin/security/overview` : comptes internes protégés, récupérations à contrôler, alertes de connexion (nouvel appareil, blocages).
- `GET /v1/admin/audit` : journal paginé et filtrable (acteur, action, cible, période).
- Registre non modifiable : aucune route de modification ni de suppression ; trigger Postgres qui refuse `UPDATE` et `DELETE` sur `admin_audit_log`.
- Journaliser aussi les connexions à la console (nouvelle session administrateur).

### API-WEB-013 · Rapports générés
labels: role:admin, epic:rapports, P2
milestone: M11 · Admin web : trésorerie, réseau et gouvernance

- `GET /v1/admin/reports` et `GET /v1/admin/reports/:type?period=` pour les quatre rapports (opérationnel du jour, paiements de la semaine, réseau kiosques du mois, conformité KYC du mois), en JSON et CSV ; droit `reports.export`.

### API-WEB-014 · Nouveaux paramètres de contrôle
labels: role:admin, epic:parametres, P1
milestone: M10 · Admin web : socle et rubriques existantes

- Paramètres `kycDualControlHighRisk` (booléen), `payoutDualApprovalThresholdFcfa` (500 000), `dailySummaryEnabled` (booléen), `kioskStockAlertEnabled` (booléen), `disputeFirstResponseHours` (4) dans `PlatformSettings` (`packages/shared`).
- **Historique** : aujourd'hui une ligne par clé, sans version (seule trace : l'entrée d'audit `settings_updated`, illisible par l'API). Table `platform_settings_history` (clé, ancienne et nouvelle valeur, auteur, date) et `GET /v1/admin/settings/history`.
- Modification réservée au Super Admin.

### API-WEB-015 · Compteurs d'actions et notifications de l'équipe
labels: role:admin, epic:socle-admin, P1
milestone: M10 · Admin web : socle et rubriques existantes

- `GET /v1/admin/inbox` : compteurs par rubrique pour le menu (KYC à vérifier, paiements à traiter, litiges ouverts, kiosques à valider, tickets, alertes de sécurité) et liste des alertes prioritaires pour le panneau Notifications.

### API-WEB-016 · Mettre l'admin web en ligne sur le staging
labels: role:admin, epic:socle-admin, P0
milestone: M10 · Admin web : socle et rubriques existantes

- CI : build de `apps/admin` avec `VITE_API_URL`, publication par rsync comme la PWA.
- Caddy : troisième bloc de site **dans `infra/caddy/bazila-staging.caddy`** (la règle sudoers n'autorise que ce fichier) pour le sous-domaine de l'admin (ex. `admin-bazila.2-24-110-184.sslip.io`), fichiers statiques, repli SPA sur `index.html`, en-têtes de sécurité stricts (pas d'indexation, `frame-ancestors 'none'`).
- `ADMIN_PUBLIC_URL` dans l'environnement de l'API de staging.

### API-WEB-017 · Connexion de l'équipe par email, mot de passe et code d'authentification
labels: role:admin, epic:socle-admin, P0
milestone: M10 · Admin web : socle et rubriques existantes

Décision du propriétaire (2026-12-06) : remplacer téléphone + OTP + PIN par email + mot de passe + TOTP, pour ne plus dépendre d'un fournisseur SMS.

- Table `staff_credentials` (un enregistrement par collaborateur) : email unique en minuscules, mot de passe haché argon2id, secret TOTP **chiffré** (AES-256-GCM, clé dérivée de `JWT_SECRET`), dernier pas TOTP accepté (anti-rejeu), empreintes SHA-256 des codes de secours restants.
- `POST /v1/auth/staff/password-login` `{email, password}` : 5 échecs → 15 min de blocage par email ; email inconnu traité comme un mauvais mot de passe (même réponse, même coût). Mot de passe vérifié **avant** le rôle. Renvoie un jeton de défi signé (5 min) et, au premier accès, le secret, l'URI `otpauth://` et le QR code (SVG).
- `POST /v1/auth/staff/totp` `{challengeToken, code}` : code TOTP (±30 s, un code ne sert qu'une fois) ou code de secours (retiré dès qu'il est utilisé) ; 5 échecs → 15 min de blocage. À l'enrôlement, renvoie les 10 codes de secours. Ouvre la même session que l'ancienne connexion (jeton 12 h, aucun cookie d'appareil).
- Journal d'audit : `staff_login` (méthode : totp, enrôlement ou code de secours), `staff_2fa_enabled`, `staff_recovery_code_used`.
- Attribution des accès, en attendant l'invitation par email (pas encore de fournisseur d'email) : script `staff-access`, sur un compte existant qui a un rôle interne. Mot de passe de 12 caractères minimum, saisi masqué, jamais en argument. Réinitialise la 2FA (sauf `--keep-2fa`) : c'est aussi la procédure si un collaborateur perd son téléphone et ses codes de secours.
  - Dev (lit `apps/api/.env`) : `pnpm --filter @bazila/api staff:access --phone +221771234567 --email prenom@bazila.sn`
  - Staging : `cd /opt/bazila && docker compose --env-file .env.staging -f docker-compose.staging.yml exec -it api node dist/scripts/staff-access.js --phone … --email …`
- Gestion depuis la console (Super Admin, `roles.manage`, 2026-12-06) :
  - « Inviter un collaborateur » exige l'**email professionnel** ; `POST /v1/admin/team/invite` crée l'accès avec un mot de passe aléatoire jamais communiqué et envoie par SMS un **lien d'activation** (`ADMIN_PUBLIC_URL/?activation=…`, 72 h, usage unique), aussi affiché au Super Admin pour le transmettre autrement.
  - `POST /v1/auth/staff/setup-password` `{token, password}` : le collaborateur choisit son mot de passe (12 caractères minimum) ; le lien porte la date du dernier changement de mot de passe et ne ressert donc jamais.
  - `POST /v1/admin/team/:id/access` `{email?, reset2fa?}` : créer l'accès d'un membre existant ou « mot de passe oublié » (nouveau lien, 2FA conservée par défaut). `POST /v1/admin/team/:id/reset-2fa` : téléphone perdu (mot de passe conservé, appareils mémorisés révoqués, nouveau QR code à la connexion). Jamais sur son propre compte.
  - La liste de l'équipe et la page Sécurité affichent l'état réel : « Aucun accès », « Activation en attente », « Mot de passe + 2FA », codes de secours restants ; l'utilisation d'un code de secours remonte en alerte.
  - Emails par **SMTP OVH** (choix du propriétaire, 2026-12-06) : boîte Zimbra `noreply@bazila.sn`, `EMAIL_PROVIDER=smtp`, `SMTP_HOST=smtp.mail.ovh.net`, `SMTP_PORT=465`, `SMTP_USER`, `SMTP_PASSWORD` ; le SPF de bazila.sn autorise déjà OVH. Test : `node dist/scripts/email-test.js --to …`. Resend reste possible (`EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, domaine vérifié). Dans les deux cas : le lien d'activation part par email, le SMS prévient seulement le collaborateur ; si l'email échoue, le lien est affiché au Super Admin (`emailSent: false`). En dev, les emails sont écrits dans les logs.
  - `POST /v1/auth/staff/forgot-password` `{email}` : « Mot de passe oublié ? » en libre-service sur la page de connexion. Réponse identique pour un email inconnu, au plus un email par compte toutes les 15 min, mot de passe actuel valable tant que le lien n'a pas servi, 2FA conservée.
  - Le script `staff-access` reste la procédure de secours (premier Super Admin, ou Super Admin seul ayant perdu son accès).
- `POST /v1/auth/staff/login` (téléphone + OTP + PIN) reste disponible côté API mais n'est plus utilisé par la console.
