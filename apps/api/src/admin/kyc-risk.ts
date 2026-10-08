import type { AuditEntry } from './repo.js';
import type { KycDocument, UserRecord } from '../users/repo.js';

export type KycRiskLevel = 'faible' | 'moyen' | 'eleve';

/** Pièces attendues selon le profil (US-PROF-003) : CNI recto/verso et selfie, plus l'exploitation ou l'étalage. */
export function expectedDocs(u: UserRecord): string[] {
  const base = ['cni_front', 'cni_back', 'selfie'];
  if (u.roles.includes('franchise')) return [...base, 'display'];
  if (u.roles.includes('producteur')) return [...base, 'farm'];
  return base;
}

/**
 * Niveau de risque d'un dossier KYC (API-WEB-005), première version à valider en revue.
 * Chaque signal ajoute un point : refus antérieur, pièce manquante, attente de plus de 24 h,
 * profil franchisé (ouvre un point d'encaissement). 0 = faible, 1 = moyen, 2 et plus = élevé.
 * Le niveau est expliqué : l'équipe voit toujours pourquoi.
 */
export function kycRisk(
  u: UserRecord,
  docs: KycDocument[],
  history: AuditEntry[],
  now = new Date(),
): { level: KycRiskLevel; reasons: string[] } {
  const reasons: string[] = [];
  if (history.some((h) => h.action === 'kyc_rejected'))
    reasons.push('Dossier déjà refusé une fois');
  const have = new Set<string>(docs.map((d) => d.type));
  const missing = expectedDocs(u).filter((t) => !have.has(t));
  if (missing.length)
    reasons.push(
      `${missing.length} pièce${missing.length > 1 ? 's' : ''} manquante${missing.length > 1 ? 's' : ''}`,
    );
  const since = u.kycSubmittedAt ?? u.createdAt;
  if (now.getTime() - since.getTime() > 24 * 3600_000)
    reasons.push('En attente depuis plus de 24 h');
  if (u.roles.includes('franchise')) reasons.push('Franchisé : ouvre un point d’encaissement');
  const level: KycRiskLevel =
    reasons.length >= 2 ? 'eleve' : reasons.length === 1 ? 'moyen' : 'faible';
  return { level, reasons };
}

/** Première validation en attente d'un second contrôle, depuis la dernière soumission du dossier. */
export function pendingFirstApproval(u: UserRecord, history: AuditEntry[]): AuditEntry | null {
  const since = u.kycSubmittedAt ?? u.createdAt;
  const last = history
    .filter(
      (h) =>
        h.createdAt >= since &&
        (h.action === 'kyc_first_approval' ||
          h.action === 'kyc_rejected' ||
          h.action === 'kyc_approved'),
    )
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  return last?.action === 'kyc_first_approval' ? last : null;
}
