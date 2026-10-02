import { maskPhone, SenegalMobile } from '@bazila/shared';
import { eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { OtpService } from '../auth/otp-service.js';
import { signOnboardingToken } from '../auth/tokens.js';
import type { Db } from '../db/client.js';
import { users } from '../db/schema.js';

export interface AuthRoutesOptions {
  otp: OtpService;
  db: Db | null;
  jwtSecret: string;
}

const PhoneBody = z.object({ phone: SenegalMobile });

export const authRoutes: FastifyPluginAsyncZod<AuthRoutesOptions> = async (app, opts) => {
  // US-ONB-003 · Demande de code
  app.post(
    '/otp/request',
    {
      config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
      schema: {
        body: PhoneBody,
        response: {
          200: z.object({
            maskedPhone: z.string(),
            expiresInSec: z.number(),
            resendInSec: z.number(),
            devCode: z.string().optional(),
          }),
          429: z.object({ error: z.literal('too_many_requests'), retryInSec: z.number() }),
        },
      },
    },
    async (req, reply) => {
      const r = await opts.otp.request(req.body.phone);
      if (!r.ok) return reply.code(429).send({ error: r.reason, retryInSec: r.retryInSec });
      return {
        maskedPhone: maskPhone(req.body.phone),
        expiresInSec: r.expiresInSec,
        resendInSec: r.resendInSec,
        ...(r.devCode ? { devCode: r.devCode } : {}),
      };
    },
  );

  // US-ONB-004 · Vérification du code
  app.post(
    '/otp/verify',
    {
      config: { rateLimit: { max: 30, timeWindow: '15 minutes' } },
      schema: {
        body: PhoneBody.extend({ code: z.string().regex(/^\d{6}$/) }),
        response: {
          200: z.object({ onboardingToken: z.string(), isNewUser: z.boolean() }),
          400: z.object({
            error: z.enum(['invalid', 'expired']),
            attemptsLeft: z.number().optional(),
          }),
          423: z.object({ error: z.literal('locked'), retryInSec: z.number() }),
        },
      },
    },
    async (req, reply) => {
      const r = await opts.otp.verify(req.body.phone, req.body.code);
      if (!r.ok) {
        if (r.reason === 'locked')
          return reply.code(423).send({ error: 'locked', retryInSec: r.retryInSec });
        if (r.reason === 'invalid')
          return reply.code(400).send({ error: 'invalid', attemptsLeft: r.attemptsLeft });
        return reply.code(400).send({ error: 'expired' });
      }
      let isNewUser = true;
      if (opts.db) {
        const [existing] = await opts.db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.phone, req.body.phone))
          .limit(1);
        isNewUser = !existing;
      }
      const onboardingToken = await signOnboardingToken(
        { phone: req.body.phone, isNewUser },
        opts.jwtSecret,
      );
      return { onboardingToken, isNewUser };
    },
  );
};
