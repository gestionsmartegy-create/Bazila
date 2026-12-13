import type { BadgeTone } from '../ui';
import type { KycStatusWeb, Risk, UserState } from '../lib/admin-api';

export const PROFILE_LABEL: Record<string, string> = {
  producteur: 'Producteur',
  acheteur: 'Acheteur',
  franchise: 'Franchisé',
  agent: 'Agent terrain',
  admin: 'Admin',
  super_admin: 'Super Admin',
  support: 'Support',
};
export const RISK: Record<Risk, { label: string; tone: BadgeTone }> = {
  faible: { label: 'Faible', tone: 'green' },
  moyen: { label: 'Moyen', tone: 'amber' },
  eleve: { label: 'Élevé', tone: 'coral' },
};
export const KYC_STATUS: Record<KycStatusWeb, { label: string; tone: BadgeTone }> = {
  a_verifier: { label: 'À vérifier', tone: 'amber' },
  second_controle: { label: 'Second contrôle', tone: 'lavender' },
  valide: { label: 'Validé', tone: 'green' },
  refuse: { label: 'Refusé', tone: 'coral' },
  a_completer: { label: 'À compléter', tone: 'grey' },
};
export const USER_STATE: Record<UserState, { label: string; tone: BadgeTone }> = {
  actif: { label: 'Actif', tone: 'green' },
  a_verifier: { label: 'À vérifier', tone: 'amber' },
  suspendu: { label: 'Suspendu', tone: 'coral' },
};
export const DOC_LABEL: Record<string, string> = {
  cni_front: "Pièce d'identité · recto",
  cni_back: "Pièce d'identité · verso",
  selfie: 'Selfie de contrôle',
  farm: "Photo de l'exploitation",
  display: "Photo de l'étalage (kiosque)",
};
export const ACTION_LABEL: Record<string, string> = {
  kyc_approved: 'Dossier validé',
  kyc_first_approval: 'Première validation (second contrôle requis)',
  kyc_rejected: 'Dossier refusé',
  kyc_info_requested: 'Complément demandé',
  user_suspended: 'Compte suspendu',
  user_reactivated: 'Compte réactivé',
  user_logout_all: 'Déconnexion de tous les appareils',
  role_added: 'Rôle ajouté',
  role_removed: 'Rôle retiré',
  label_granted: 'Label BAZILA accordé',
  label_revoked: 'Label BAZILA retiré',
  franchise_approved: 'Demande franchisé approuvée',
  franchise_rejected: 'Demande franchisé refusée',
  dispute_mediation: 'Médiation de litige',
  dispute_resolved: 'Litige résolu',
  dispute_assigned: 'Litige assigné',
  dispute_info_requested: 'Complément demandé (litige)',
  staff_login: 'Connexion à la console',
  settings_updated: 'Paramètres modifiés',
  market_price_set: 'Prix du marché mis à jour',
  payout_first_approval: 'Retrait : première approbation',
  payout_approved: 'Retrait approuvé',
  payout_rejected: 'Retrait refusé',
  commission_credit_adjusted: 'Crédit commission ajusté',
  transaction_review: 'Transaction envoyée au contrôle',
  kiosk_created: 'Dossier de kiosque créé',
  kiosk_check: 'Contrôle de kiosque',
  kiosk_activated: 'Kiosque activé',
  kiosk_watched: 'Kiosque sous surveillance',
  kiosk_unwatched: 'Surveillance levée',
  kiosk_ninea: 'NINEA du kiosque renseigné',
  stock_threshold: 'Seuil de stock modifié',
  promotion_stopped: 'Promotion arrêtée',
  user_confidential_viewed: 'Fiche confidentielle consultée',
  ticket_created: 'Ticket créé',
  ticket_taken: 'Ticket pris en charge',
  ticket_resolved: 'Ticket résolu',
  support_reset_access: 'Accès réinitialisé (support)',
  support_close_sessions: 'Sessions closes (support)',
  recovery_requested: 'Récupération de compte préparée',
  recovery_approved: 'Récupération de compte confirmée',
  recovery_rejected: 'Récupération de compte refusée',
  staff_invited: 'Collaborateur invité',
  staff_role_changed: 'Rôle interne modifié',
  staff_grant_added: 'Habilitation accordée',
  staff_grant_removed: 'Habilitation retirée',
  access_review: 'Revue d’accès',
  staff_removed: 'Accès retiré',
};

/** Les 14 régions administratives du Sénégal (filtres et carte). */
export const REGIONS = [
  'Dakar',
  'Thiès',
  'Saint-Louis',
  'Louga',
  'Kaolack',
  'Fatick',
  'Kaffrine',
  'Diourbel',
  'Tambacounda',
  'Kédougou',
  'Kolda',
  'Sédhiou',
  'Ziguinchor',
  'Matam',
] as const;
export const CATEGORY_LABEL: Record<string, string> = {
  legumes: 'Légumes',
  fruits: 'Fruits',
  cereales: 'Céréales',
  legumineuses: 'Légumineuses',
  tubercules: 'Tubercules',
  epices: 'Épices',
};
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** « dakar », « thies » → « Dakar », « Thiès ». */
export const regionLabel = (r: string | null | undefined) =>
  r ? (REGIONS.find((x) => fold(x) === fold(r)) ?? r) : '—';
