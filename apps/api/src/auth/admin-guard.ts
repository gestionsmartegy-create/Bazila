import type { FastifyReply, FastifyRequest } from 'fastify';
import type { UsersRepo } from '../users/repo.js';
import { getAuth } from './guards.js';
import { markGuard } from './route-inventory.js';
import { verifyAccessToken, type AccessClaims } from './tokens.js';

/**
 * Garde Admin : jeton d'accès valide ET rôle `admin` (ou `super_admin`, API-WEB-002) vérifié en base
 * (pas seulement dans le jeton), compte non suspendu. Répond 401 sans jeton, 403 sinon.
 */
export function adminGuard(secret: string, users: UsersRepo) {
  return markGuard(async (req: FastifyRequest, reply: FastifyReply) => {
    const h = req.headers.authorization;
    const t = h?.startsWith('Bearer ') ? h.slice(7) : null;
    if (!t) return reply.code(401).send({ error: 'unauthorized' });
    try {
      (req as FastifyRequest & { auth: AccessClaims }).auth = await verifyAccessToken(t, secret);
    } catch {
      return reply.code(401).send({ error: 'invalid_token' });
    }
    const u = await users.findById(getAuth(req).userId);
    if (!u || u.isSuspended || !(u.roles.includes('admin') || u.roles.includes('super_admin')))
      return reply.code(403).send({ error: 'admin_only' });
  }, 'access');
}
