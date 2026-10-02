import type { Role } from '@bazila/shared';

/** Rôle actif côté client (US-AUTH-006) : persiste entre lancements, par appareil. */
const KEY = 'bazila.activeRole';
export function getActiveRole(roles: string[]): Role | null {
  try {
    const v = localStorage.getItem(KEY);
    if (v && roles.includes(v)) return v as Role;
  } catch {
    /* ignore */
  }
  return (roles[0] as Role | undefined) ?? null;
}
export function setActiveRole(role: Role) {
  try {
    localStorage.setItem(KEY, role);
  } catch {
    /* ignore */
  }
}
