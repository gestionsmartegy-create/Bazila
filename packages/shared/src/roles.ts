import { z } from 'zod';

/** Rôles applicatifs. Un compte peut cumuler producteur et acheteur (US-AUTH-006). */
export const Role = z.enum([
  'producteur',
  'acheteur',
  'franchise',
  'admin',
  'agent',
  // Équipe interne (API-WEB-002) : voir staff.ts
  'super_admin',
  'support',
]);
export type Role = z.infer<typeof Role>;

/** Rôles proposés à l'inscription (US-ONB-002). */
export const OnboardingRole = Role.extract(['producteur', 'acheteur', 'franchise']);
export type OnboardingRole = z.infer<typeof OnboardingRole>;

export const Language = z.enum(['wo', 'fr', 'ff', 'srr']);
export type Language = z.infer<typeof Language>;
export const LANGUAGE_LABELS: Record<Language, string> = {
  wo: 'Wolof',
  fr: 'Français',
  ff: 'Pulaar',
  srr: 'Sérère',
};
