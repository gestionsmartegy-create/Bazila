import { z } from 'zod';
import type { Role } from './roles.js';

/**
 * Équipe interne BAZILA (API-WEB-002, Figma admin A13, variantes S07/S08).
 * Un rôle donne un socle de permissions ; certaines permissions sensibles ne viennent
 * qu'avec une habilitation individuelle (« admin habilité », « admin sécurité »).
 * La matrice est appliquée côté serveur ; l'interface s'en sert seulement pour masquer.
 */
export const StaffRole = z.enum(['super_admin', 'admin', 'support']);
export type StaffRole = z.infer<typeof StaffRole>;

export const Permission = z.enum([
  'dashboard.view',
  'users.view',
  'users.manage',
  'kyc.view',
  'kyc.decide',
  'transactions.view',
  'orders.view',
  'orders.manage',
  'payouts.view',
  'payouts.approve',
  'disputes.manage',
  'kiosks.view',
  'kiosks.activate',
  'support.view',
  'support.account_actions',
  'security.view',
  'security.manage',
  'roles.manage',
  'reports.view',
  'reports.export',
  'settings.view',
  'settings.manage',
]);
export type Permission = z.infer<typeof Permission>;

/** Permissions accordées individuellement en plus du rôle. */
export const GrantablePermission = Permission.extract([
  'payouts.approve',
  'kiosks.activate',
  'security.view',
  'security.manage',
]);
export type GrantablePermission = z.infer<typeof GrantablePermission>;

const ADMIN: Permission[] = [
  'dashboard.view',
  'users.view',
  'users.manage',
  'kyc.view',
  'kyc.decide',
  'transactions.view',
  'orders.view',
  'orders.manage',
  'payouts.view',
  'disputes.manage',
  'kiosks.view',
  'support.view',
  'support.account_actions',
  'reports.view',
  'reports.export',
  'settings.view',
  // Transitoire : tant qu'aucun Super Admin n'est désigné en staging, les admins gardent la main
  // sur les paramètres (comme dans la PWA). Retiré avec API-WEB-011.
  'settings.manage',
];

export const ROLE_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  super_admin: Permission.options,
  admin: ADMIN,
  // Le support suit les commandes pour répondre aux clients (lecture seule).
  support: ['support.view', 'support.account_actions', 'users.view', 'orders.view'],
};

export const STAFF_ROLE_LABEL: Record<StaffRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  support: 'Support',
};

/** Rôle interne le plus élevé d'un compte, ou null si le compte n'est pas de l'équipe. */
export function staffRoleOf(roles: readonly (Role | string)[]): StaffRole | null {
  if (roles.includes('super_admin')) return 'super_admin';
  if (roles.includes('admin')) return 'admin';
  if (roles.includes('support')) return 'support';
  return null;
}

/** Permissions effectives : celles du rôle interne plus les habilitations individuelles. */
export function permissionsFor(
  roles: readonly (Role | string)[],
  grants: readonly string[] = [],
): Permission[] {
  const role = staffRoleOf(roles);
  if (!role) return [];
  const set = new Set<Permission>(ROLE_PERMISSIONS[role]);
  for (const g of grants) {
    const p = GrantablePermission.safeParse(g);
    if (p.success) set.add(p.data);
  }
  return Permission.options.filter((p) => set.has(p));
}
