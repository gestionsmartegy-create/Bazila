import { markGuard } from './route-inventory.js';
import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  verifyAccessToken,
  verifyOnboardingToken,
  type AccessClaims,
  type OnboardingClaims,
} from './tokens.js';

function bearer(req: FastifyRequest): string | null {
  const h = req.headers.authorization;
  return h?.startsWith('Bearer ') ? h.slice(7) : null;
}

export function onboardingGuard(secret: string) {
  return markGuard(async (req: FastifyRequest, reply: FastifyReply) => {
    const t = bearer(req);
    if (!t) return reply.code(401).send({ error: 'unauthorized' });
    try {
      (req as FastifyRequest & { onboarding: OnboardingClaims }).onboarding =
        await verifyOnboardingToken(t, secret);
    } catch {
      return reply.code(401).send({ error: 'invalid_token' });
    }
  }, 'onboarding');
}

export function accessGuard(secret: string) {
  return markGuard(async (req: FastifyRequest, reply: FastifyReply) => {
    const t = bearer(req);
    if (!t) return reply.code(401).send({ error: 'unauthorized' });
    try {
      (req as FastifyRequest & { auth: AccessClaims }).auth = await verifyAccessToken(t, secret);
    } catch {
      return reply.code(401).send({ error: 'invalid_token' });
    }
  }, 'access');
}

export const getOnboarding = (req: FastifyRequest) =>
  (req as FastifyRequest & { onboarding: OnboardingClaims }).onboarding;
export const getAuth = (req: FastifyRequest) =>
  (req as FastifyRequest & { auth: AccessClaims }).auth;
