import { maskPhone, SenegalMobile } from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { OtpService } from '../auth/otp-service.js';
import { signOnboardingToken } from '../auth/tokens.js';
import type { UsersRepo } from '../users/repo.js';
import type { SessionStore } from '../auth/session-store.js';
import { clearFailures } from '../auth/pin.js';

export interface AuthRoutesOptions {
  otp: OtpService;
  users: UsersRepo;
  sessions: SessionStore;
  jwtSecret: string;
}

const PhoneBody = z.object({ phone: SenegalMobile });
const RequestBody = PhoneBody.extend({ channel: z.enum(['sms', 'email']).default('sms') });

export const authRoutes: FastifyPluginAsyncZod<AuthRoutesOptions> = async (app, opts) => {
  // US-ONB-003 · Demande de code
  app.post(
    '/otp/request',
    {
      config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
      schema: {
        body: RequestBody,
        response: {
          200: z.object({
            maskedPhone: z.string(),
            channel: z.enum(['sms', 'email']),
            expiresInSec: z.number(),
            resendInSec: z.number(),
            devCode: z.string().optional(),
          }),
          429: z.object({ error: z.literal('too_many_requests'), retryInSec: z.number() }),
        },
      },
    },
    async (req, reply) => {
      let channel = req.body.channel;
      let email: string | null = null;
      if (channel === 'email') {
        const u = await opts.users.findByPhone(req.body.phone);
        if (u?.email) email = u.email;
        else channel = 'sms';
      }
      const r = await opts.otp.request(req.body.phone, email ? { email } : undefined);
      if (!r.ok) return reply.code(429).send({ error: r.reason, retryInSec: r.retryInSec });
      return {
        maskedPhone: maskPhone(req.body.phone),
        channel,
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
            error: z.string(),
            attemptsLeft: z.number().optional(),
            issues: z.array(z.any()).optional(),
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
      const isNewUser = !(await opts.users.findByPhone(req.body.phone));
      // US-AUTH-005 : un OTP réussi lève le verrouillage PIN du numéro
      await clearFailures(opts.sessions, req.body.phone);
      const onboardingToken = await signOnboardingToken(
        { phone: req.body.phone, isNewUser },
        opts.jwtSecret,
      );
      return { onboardingToken, isNewUser };
    },
  );
};
