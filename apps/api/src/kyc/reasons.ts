/**
 * Motifs de refus KYC : libellé envoyé à l'utilisateur et photos à reprendre pour chacun.
 * Le libellé est stocké tel quel dans `kycRejectionReason` (suivi d'une précision facultative) ;
 * on retrouve le motif à partir de ce préfixe pour guider l'utilisateur vers les bonnes photos.
 */
export const KYC_REJECT_REASONS = [
  'illisible',
  'non_conforme',
  'selfie_mismatch',
  'expire',
  'incomplet',
  'autre',
] as const;
export type KycRejectReason = (typeof KYC_REJECT_REASONS)[number];

export const KYC_REASON_LABEL: Record<KycRejectReason, string> = {
  illisible: 'Photo illisible ou floue',
  non_conforme: 'Pièce non conforme',
  selfie_mismatch: 'Le selfie ne correspond pas à la pièce',
  expire: 'Pièce expirée',
  incomplet: 'Dossier incomplet',
  autre: 'Autre motif',
};

const RETAKE: Record<KycRejectReason, readonly string[]> = {
  illisible: ['cni_front', 'cni_back'],
  non_conforme: ['cni_front', 'cni_back'],
  selfie_mismatch: ['selfie'],
  expire: ['cni_front', 'cni_back', 'selfie'],
  incomplet: [],
  autre: [],
};

/** Motif et photos à reprendre, déduits du texte de refus enregistré. */
export function rejectionOf(reason: string | null | undefined) {
  if (!reason) return { code: null, retake: [] as string[] };
  const code =
    KYC_REJECT_REASONS.find((r) => reason.startsWith(KYC_REASON_LABEL[r])) ?? ('autre' as const);
  return { code, retake: [...RETAKE[code]] };
}
