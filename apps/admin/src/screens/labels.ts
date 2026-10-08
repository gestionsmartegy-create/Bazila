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
};
