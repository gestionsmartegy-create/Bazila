# Textes du KYC à traduire (wolof, pulaar, sérère)

Les fichiers `wo.json`, `ff.json` et `srr.json` restent volontairement sans texte KYC : l'app affiche le français tant qu'une traduction **validée par un locuteur natif** n'est pas livrée (note produit US-ONB-005).

Consignes pour la traduction :

- phrases courtes, vocabulaire de tous les jours (le public lit peu : ces textes sont aussi lus à voix haute par le bouton 🔊) ;
- garder tels quels les éléments entre doubles accolades, par exemple `{{cap}}` ou `{{reason}}` : l'app les remplace par une valeur ;
- « CNI » peut rester tel quel s'il est compris localement.

| Clé | Français | Wolof | Pulaar | Sérère |
|---|---|---|---|---|
| `kyc.title` | Vérification d'identité | | | |
| `kyc.introTitle` | Vérifiez votre identité en 5 minutes | | | |
| `kyc.introBody` | Sans vérification, vos retraits sont limités à {{cap}} par mois. Une fois vérifié : retraits sans limite et badge « Vérifié » sur votre profil. | | | |
| `kyc.needs` | Prévoyez votre carte d'identité (CNI) et un endroit bien éclairé. | | | |
| `kyc.privacy` | Vos photos sont vues uniquement par l'équipe BAZILA, pour vérifier votre identité. Elles ne sont jamais montrées aux acheteurs. | | | |
| `kyc.pendingTitle` | Dossier reçu | | | |
| `kyc.pendingBody` | Notre équipe vérifie vos photos sous 24 h. Vous recevrez une notification dès que c'est fait. | | | |
| `kyc.approvedTitle` | Identité vérifiée | | | |
| `kyc.approvedBody` | Vos retraits sont sans limite et le badge « Vérifié » est visible sur votre profil. | | | |
| `kyc.rejectedTitle` | Dossier à reprendre | | | |
| `kyc.rejectedReason` | Motif : {{reason}} | | | |
| `kyc.rejectedRetake` | Reprenez : {{docs}}. Puis renvoyez votre dossier. | | | |
| `kyc.rejectedAny` | Vérifiez vos photos, remplacez celles qui posent problème, puis renvoyez votre dossier. | | | |
| `kyc.stepsTitle` | Les étapes | | | |
| `kyc.progress` | {{done}} sur {{total}} faites | | | |
| `kyc.stepOf` | Étape {{n}} sur {{total}} | | | |
| `kyc.tapToReplace` | Fait · touchez pour remplacer | | | |
| `kyc.state.done` | Fait | | | |
| `kyc.state.todo` | À faire | | | |
| `kyc.state.retake` | À reprendre | | | |
| `kyc.cta.start` | Commencer | | | |
| `kyc.cta.continue` | Continuer | | | |
| `kyc.cta.retake` | Reprendre la photo | | | |
| `kyc.allReady` | Toutes les photos sont prêtes. Envoyez votre dossier. | | | |
| `kyc.retakeThis` | Cette photo a été refusée : reprenez-la en suivant les conseils ci-dessous. | | | |
| `kyc.openCamera` | Ouvrir la caméra | | | |
| `kyc.fromGallery` | Choisir une photo déjà prise | | | |
| `kyc.camera.card` | Placez la carte dans le cadre jaune, à plat, bien éclairée | | | |
| `kyc.camera.selfie` | Votre visage dans l'ovale, votre carte dans le rectangle | | | |
| `kyc.camera.none` | Cadrez votre champ ou votre entrepôt | | | |
| `kyc.camera.shoot` | Prendre la photo | | | |
| `kyc.review.question` | La photo est-elle bonne ? | | | |
| `kyc.review.use` | Utiliser cette photo | | | |
| `kyc.review.again` | Reprendre la photo | | | |
| `kyc.review.retry` | Réessayer l'envoi | | | |
| `kyc.review.failed` | Envoi impossible. Vérifiez votre connexion puis réessayez : la photo est gardée. | | | |
| `kyc.review.blurry` | La photo semble floue. Tenez le téléphone immobile et reprenez-la. | | | |
| `kyc.review.dark` | La photo semble trop sombre. Mettez-vous près d'une fenêtre ou à la lumière. | | | |
| `kyc.review.bright` | La photo semble trop claire ou avec un reflet. Évitez le flash et le soleil direct. | | | |
| `kyc.submit` | Envoyer pour validation | | | |
| `kyc.submitted` | Dossier envoyé. Réponse sous 24 h. | | | |
| `kyc.submitFailed` | Envoi impossible. Vérifiez votre connexion puis réessayez. | | | |
| `kyc.validation` | Validation BAZILA | | | |
| `kyc.validationHint` | Réponse sous 24 h | | | |
| `kyc.status.none` | Pas envoyé | | | |
| `kyc.status.pending` | En attente | | | |
| `kyc.status.approved` | Vérifié | | | |
| `kyc.status.rejected` | Refusé | | | |
| `kyc.steps.cni_front.title` | CNI, recto | | | |
| `kyc.steps.cni_front.short` | CNI recto | | | |
| `kyc.steps.cni_front.hint` | Le côté avec votre photo. | | | |
| `kyc.steps.cni_front.tip1` | Posez la carte à plat sur une surface sombre. | | | |
| `kyc.steps.cni_front.tip2` | Les 4 coins de la carte sont visibles. | | | |
| `kyc.steps.cni_front.tip3` | Pas de reflet, pas de doigt sur la carte. | | | |
| `kyc.steps.cni_back.title` | CNI, verso | | | |
| `kyc.steps.cni_back.short` | CNI verso | | | |
| `kyc.steps.cni_back.hint` | Retournez la carte. | | | |
| `kyc.steps.cni_back.tip1` | Posez la carte à plat sur une surface sombre. | | | |
| `kyc.steps.cni_back.tip2` | Les 4 coins de la carte sont visibles. | | | |
| `kyc.steps.cni_back.tip3` | Le texte doit être net et lisible. | | | |
| `kyc.steps.selfie.title` | Selfie avec votre CNI | | | |
| `kyc.steps.selfie.short` | selfie | | | |
| `kyc.steps.selfie.hint` | Vous, avec votre carte à côté du visage. | | | |
| `kyc.steps.selfie.tip1` | Visage découvert : sans lunettes de soleil ni casquette. | | | |
| `kyc.steps.selfie.tip2` | Tenez la carte près du visage, sans cacher votre photo. | | | |
| `kyc.steps.selfie.tip3` | Face à la lumière, pas dos à une fenêtre. | | | |
| `kyc.steps.farm.title` | Photo de votre exploitation | | | |
| `kyc.steps.farm.short` | photo de l'exploitation | | | |
| `kyc.steps.farm.hint` | Votre champ, verger ou entrepôt. | | | |
| `kyc.steps.farm.tip1` | On doit reconnaître le lieu : cultures, bâtiment ou stock. | | | |
| `kyc.steps.farm.tip2` | Prenez la photo en plein jour. | | | |
| `kyc.steps.farm.tip3` | Si possible, mettez-vous sur la photo ou montrez votre récolte. | | | |
