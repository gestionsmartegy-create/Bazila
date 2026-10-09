import { permissionsFor, staffRoleOf, type Permission, type StaffRole } from '@bazila/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { UserRecord, UsersRepo } from '../users/repo.js';
import { markGuard } from './route-inventory.js';
import { verifyAccessToken, type AccessClaims } from './tokens.js';

export interface StaffContext {
  user: UserRecord;
  role: StaffRole;
  permissions: Permission[];
}

/**
 * Garde de l'équipe interne (API-WEB-002) : jeton d'accès valide, compte relu en base,
 * non suspendu, avec un rôle interne et, si demandée, la permission exigée.
 * 401 sans jeton valide ; 403 `staff_only` hors équipe ; 403 `forbidden` sans la permission.
 */
export function staffGuard(secret: string, users: UsersRepo, permission?: Permission) {
  return markGuard(async (req: FastifyRequest, reply: FastifyReply) => {
    const h = req.headers.authorization;
    const t = h?.startsWith('Bearer ') ? h.slice(7) : null;
    if (!t) return reply.code(401).send({ error: 'unauthorized' });
    let claims: AccessClaims;
    try {
      claims = await verifyAccessToken(t, secret);
    } catch {
      return reply.code(401).send({ error: 'invalid_token' });
    }
    const u = await users.findById(claims.userId);
    const role = u && !u.isSuspended ? staffRoleOf(u.roles) : null;
    if (!u || !role) return reply.code(403).send({ error: 'staff_only' });
    const permissions = permissionsFor(u.roles, await users.listGrants(u.id));
    if (permission && !permissions.includes(permission))
      return reply.code(403).send({ error: 'forbidden', permission });
    const r = req as FastifyRequest & { auth: AccessClaims; staff: StaffContext };
    r.auth = claims;
    r.staff = { user: u, role, permissions };
  }, 'access');
}

export const getStaff = (req: FastifyRequest) =>
  (req as FastifyRequest & { staff: StaffContext }).staff;
