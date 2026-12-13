import { staffRoleOf } from '@bazila/shared';
import { hash, verify } from '@node-rs/argon2';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { SignJWT, jwtVerify } from 'jose';
import QRCode from 'qrcode';
import { z } from 'zod';
import type { AdminRepo } from '../admin/repo.js';
import { clearFailures, lockState, recordFailure } from '../auth/pin.js';
import { deviceNameFrom } from '../auth/remember.js';
import type { SessionStore } from '../auth/session-store.js';
import { normalizeEmail, type StaffCredentialsRepo } from '../auth/staff-credentials.js';
import { sendAccessEmail } from '../auth/staff-mail.js';
import {
  readSetupToken,
  SETUP_LINK_TTL_HOURS,
  setupUrl,
  signSetupToken,
} from '../auth/staff-setup.js';
import type { EmailProvider } from '../sms/provider.js';
import { signAccessToken } from '../auth/tokens.js';
import {
  decryptSecret,
  encryptSecret,
  hashRecoveryCode,
  newRecoveryCodes,
  newTotpSecret,
  otpauthUrl,
  verifyTotp,
} from '../auth/totp.js';
import type { UsersRepo } from '../users/repo.js';

export interface StaffAuthRoutesOptions {
  users: UsersRepo;
  sessions: SessionStore;
  credentials: StaffCredentialsRepo;
  jwtSecret: string;
  audit?: AdminRepo;
  /** Lien « mot de passe oublié » envoyé par email (absent : la route répond sans rien envoyer). */
  email?: EmailProvider;
  adminUrl?: string | null;
}

const ARGON = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };
export const hashPassword = (password: string) => hash(password, ARGON);
const verifyPassword = (h: string, password: string) => verify(h, password).catch(() => false);

/** Règle commune au script d'attribution et aux futurs écrans : 12 caractères minimum. */
export const PASSWORD_MIN_LENGTH = 12;

const CHALLENGE_AUD = 'bazila:staff-mfa';
const CHALLENGE_TTL = '5m';
type ChallengeStep = 'totp' | 'totp_setup';

const SessionResponse = z.object({ accessToken: z.string(), userId: z.string() });
const LockedResponse = z.object({ error: z.literal('locked'), retryInSec: z.number() });

/**
 * API-WEB-017 · Connexion de l'équipe à l'administration web : email + mot de passe, puis code à
 * usage unique d'une application d'authentification (TOTP). Au premier accès, le serveur propose un
 * secret (QR code) que le collaborateur confirme avec un premier code ; il reçoit alors 10 codes de
 * secours. Réservée aux rôles internes ; aucun compte n'est mémorisé sur le poste.
 */
export const staffAuthRoutes: FastifyPluginAsyncZod<StaffAuthRoutesOptions> = async (app, opts) => {
  const key = new TextEncoder().encode(opts.jwtSecret);
  // Empreinte factice : un email inconnu coûte autant qu'un mauvais mot de passe (pas d'énumération).
  const dummyHash = await hashPassword('bazila-dummy-password-for-timing');

  const signChallenge = (userId: string, step: ChallengeStep) =>
    new SignJWT({ step })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setAudience(CHALLENGE_AUD)
      .setIssuedAt()
      .setExpirationTime(CHALLENGE_TTL)
      .sign(key);

  const readChallenge = async (token: string) => {
    try {
      const { payload } = await jwtVerify(token, key, { audience: CHALLENGE_AUD });
      const step = payload['step'];
      if (typeof payload.sub !== 'string' || (step !== 'totp' && step !== 'totp_setup'))
        return null;
      return { userId: payload.sub, step: step as ChallengeStep };
    } catch {
      return null;
    }
  };

  /** Compte encore autorisé à entrer : existe, non suspendu, rôle interne. */
  const staffUser = async (userId: string) => {
    const u = await opts.users.findById(userId);
    if (!u) return { error: 'invalid_credentials' as const };
    if (u.isSuspended) return { error: 'suspended' as const };
    const role = staffRoleOf(u.roles);
    if (!role) return { error: 'staff_only' as const };
    return { user: u, role };
  };

  app.post(
    '/staff/password-login',
    {
      config: { rateLimit: { max: 20, timeWindow: '15 minutes' } },
      schema: {
        body: z.object({
          email: z.string().trim().min(3).max(254),
          password: z.string().min(1).max(256),
        }),
        response: {
          200: z.discriminatedUnion('step', [
            z.object({ step: z.literal('done'), accessToken: z.string(), userId: z.string() }),
            z.object({ step: z.literal('totp'), challengeToken: z.string() }),
            z.object({
              step: z.literal('totp_setup'),
              challengeToken: z.string(),
              secret: z.string(),
              otpauthUrl: z.string(),
              qrSvg: z.string(),
            }),
          ]),
          401: z.object({
            error: z.literal('invalid_credentials'),
            attemptsLeft: z.number().optional(),
          }),
          403: z.object({ error: z.enum(['staff_only', 'suspended']) }),
          423: LockedResponse,
        },
      },
    },
    async (req, reply) => {
      const email = normalizeEmail(req.body.email);
      const lockKey = `staff-email:${email}`;
      const state = await lockState(opts.sessions, lockKey);
      if (state.locked)
        return reply.code(423).send({ error: 'locked', retryInSec: state.retryInSec });

      const cred = await opts.credentials.findByEmail(email);
      const ok = await verifyPassword(cred?.passwordHash ?? dummyHash, req.body.password);
      if (!cred || !ok) {
        const after = await recordFailure(opts.sessions, lockKey);
        if (after.locked)
          return reply.code(423).send({ error: 'locked', retryInSec: after.retryInSec });
        return reply
          .code(401)
          .send({ error: 'invalid_credentials', attemptsLeft: after.attemptsLeft });
      }
      await clearFailures(opts.sessions, lockKey);

      // Le mot de passe est vérifié avant le rôle : la réponse ne révèle pas qui fait partie de l'équipe.
      const who = await staffUser(cred.userId);
      if ('error' in who) {
        if (who.error === 'invalid_credentials')
          return reply.code(401).send({ error: 'invalid_credentials' });
        return reply.code(403).send({ error: who.error });
      }

      if (cred.totpSecret)
        return { step: 'totp' as const, challengeToken: await signChallenge(cred.userId, 'totp') };

      // 2FA non exigée par le Super Admin pour ce compte : le mot de passe suffit (jamais pour un
      // Super Admin).
      if (!cred.totpRequired && who.role !== 'super_admin') {
        await opts.audit?.log({
          adminId: cred.userId,
          action: 'staff_login',
          targetUserId: null,
          details: JSON.stringify({
            role: who.role,
            method: 'password',
            device: deviceNameFrom(req.headers['user-agent']),
          }),
        });
        return {
          step: 'done' as const,
          accessToken: await signAccessToken(
            { userId: cred.userId, roles: who.user.roles },
            opts.jwtSecret,
          ),
          userId: cred.userId,
        };
      }

      // Premier accès (ou 2FA réinitialisée) : nouveau secret à scanner, confirmé par un premier code.
      const secret = newTotpSecret();
      await opts.credentials.setPendingTotp(cred.userId, encryptSecret(secret, opts.jwtSecret));
      const url = otpauthUrl(secret, cred.email);
      return {
        step: 'totp_setup' as const,
        challengeToken: await signChallenge(cred.userId, 'totp_setup'),
        secret,
        otpauthUrl: url,
        qrSvg: await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }),
      };
    },
  );

  app.post(
    '/staff/totp',
    {
      config: { rateLimit: { max: 20, timeWindow: '15 minutes' } },
      schema: {
        body: z.object({
          challengeToken: z.string().min(1),
          // 6 chiffres, ou un code de secours « XXXXX-XXXXX »
          code: z.string().trim().min(6).max(16),
        }),
        response: {
          200: SessionResponse.extend({ recoveryCodes: z.array(z.string()).optional() }),
          401: z.object({
            error: z.enum(['invalid_code', 'challenge_expired', 'invalid_credentials']),
            attemptsLeft: z.number().optional(),
          }),
          403: z.object({ error: z.enum(['staff_only', 'suspended']) }),
          423: LockedResponse,
        },
      },
    },
    async (req, reply) => {
      const challenge = await readChallenge(req.body.challengeToken);
      if (!challenge) return reply.code(401).send({ error: 'challenge_expired' });
      const { userId, step } = challenge;

      const lockKey = `staff-totp:${userId}`;
      const state = await lockState(opts.sessions, lockKey);
      if (state.locked)
        return reply.code(423).send({ error: 'locked', retryInSec: state.retryInSec });

      const who = await staffUser(userId);
      if ('error' in who) {
        if (who.error === 'invalid_credentials')
          return reply.code(401).send({ error: 'invalid_credentials' });
        return reply.code(403).send({ error: who.error });
      }
      const cred = await opts.credentials.findByUserId(userId);
      if (!cred) return reply.code(401).send({ error: 'invalid_credentials' });

      const fail = async () => {
        const after = await recordFailure(opts.sessions, lockKey);
        if (after.locked)
          return reply.code(423).send({ error: 'locked', retryInSec: after.retryInSec });
        return reply.code(401).send({ error: 'invalid_code', attemptsLeft: after.attemptsLeft });
      };
      const code = req.body.code.replace(/\s/g, '');
      const device = deviceNameFrom(req.headers['user-agent']);
      const openSession = async (method: string, extra?: { recoveryCodes: string[] }) => {
        await clearFailures(opts.sessions, lockKey);
        await opts.audit?.log({
          adminId: userId,
          action: 'staff_login',
          targetUserId: null,
          details: JSON.stringify({ role: who.role, method, device }),
        });
        return {
          accessToken: await signAccessToken({ userId, roles: who.user.roles }, opts.jwtSecret),
          userId,
          ...extra,
        };
      };

      if (step === 'totp_setup') {
        // Le jeton d'enrôlement ne sert plus si la 2FA a été activée entre-temps.
        if (cred.totpSecret || !cred.totpPendingSecret)
          return reply.code(401).send({ error: 'challenge_expired' });
        const pending = cred.totpPendingSecret;
        const accepted = verifyTotp(decryptSecret(pending, opts.jwtSecret), code, null);
        if (accepted === null) return fail();
        const recoveryCodes = newRecoveryCodes();
        await opts.credentials.enableTotp(
          userId,
          pending,
          recoveryCodes.map(hashRecoveryCode),
          accepted,
        );
        await opts.audit?.log({
          adminId: userId,
          action: 'staff_2fa_enabled',
          targetUserId: userId,
          details: JSON.stringify({ device }),
        });
        return openSession('password+totp_setup', { recoveryCodes });
      }

      if (!cred.totpSecret) return reply.code(401).send({ error: 'challenge_expired' });

      if (/^\d{6}$/.test(code)) {
        const accepted = verifyTotp(
          decryptSecret(cred.totpSecret, opts.jwtSecret),
          code,
          cred.totpLastStep,
          Date.now(),
        );
        if (accepted === null) return fail();
        await opts.credentials.setTotpLastStep(userId, accepted);
        return openSession('password+totp');
      }

      // Code de secours : à usage unique, retiré dès qu'il est utilisé.
      const h = hashRecoveryCode(code);
      if (!cred.recoveryCodes.includes(h)) return fail();
      const remaining = cred.recoveryCodes.filter((x) => x !== h);
      await opts.credentials.setRecoveryCodes(userId, remaining);
      await opts.audit?.log({
        adminId: userId,
        action: 'staff_recovery_code_used',
        targetUserId: userId,
        details: JSON.stringify({ remaining: remaining.length, device }),
      });
      return openSession('password+recovery_code');
    },
  );
  // Lien d'activation (invitation ou mot de passe oublié) : le collaborateur choisit son mot de passe.
  app.post(
    '/staff/setup-password',
    {
      config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
      schema: {
        body: z.object({
          token: z.string().min(1).max(2000),
          password: z.string().min(PASSWORD_MIN_LENGTH).max(256),
        }),
        response: {
          200: z.object({ email: z.string() }),
          401: z.object({ error: z.enum(['link_expired', 'link_used']) }),
          403: z.object({ error: z.enum(['staff_only', 'suspended']) }),
        },
      },
    },
    async (req, reply) => {
      const t = await readSetupToken(req.body.token, opts.jwtSecret);
      if (!t) return reply.code(401).send({ error: 'link_expired' });
      const cred = await opts.credentials.findByUserId(t.userId);
      if (!cred || cred.passwordUpdatedAt.getTime() !== t.version)
        return reply.code(401).send({ error: 'link_used' });
      const who = await staffUser(t.userId);
      if ('error' in who) {
        if (who.error === 'invalid_credentials')
          return reply.code(401).send({ error: 'link_used' });
        return reply.code(403).send({ error: who.error });
      }
      // La 2FA reste dans l'état choisi par le Super Admin (réinitialisée ou conservée).
      await opts.credentials.setPassword(
        t.userId,
        cred.email,
        await hashPassword(req.body.password),
        false,
      );
      await clearFailures(opts.sessions, `staff-email:${cred.email}`);
      await opts.audit?.log({
        adminId: t.userId,
        action: 'staff_password_set',
        targetUserId: t.userId,
        details: JSON.stringify({ device: deviceNameFrom(req.headers['user-agent']) }),
      });
      return { email: cred.email };
    },
  );
  // Mot de passe oublié en libre-service : lien de réinitialisation par email (2FA conservée).
  // Réponse identique que l'email existe ou non (pas d'énumération) ; le mot de passe actuel reste
  // valable tant que le lien n'est pas utilisé, donc une demande malveillante ne bloque personne.
  app.post(
    '/staff/forgot-password',
    {
      config: { rateLimit: { max: 5, timeWindow: '15 minutes' } },
      schema: {
        body: z.object({ email: z.string().trim().min(3).max(254) }),
        response: { 202: z.object({ ok: z.literal(true) }) },
      },
    },
    async (req, reply) => {
      const email = normalizeEmail(req.body.email);
      // Une demande au plus toutes les 15 minutes par compte (même mécanisme que le blocage), pour ne pas inonder sa boîte.
      const throttleKey = `staff-forgot:${email}`;
      const cred = await opts.credentials.findByEmail(email);
      const who = cred ? await staffUser(cred.userId) : null;
      if (cred && who && !('error' in who) && opts.email) {
        const recent = await lockState(opts.sessions, throttleKey);
        if (!recent.locked) {
          for (let i = 0; i < 5; i++) await recordFailure(opts.sessions, throttleKey);
          const url = setupUrl(opts.adminUrl ?? null, await signSetupToken(cred, opts.jwtSecret));
          await sendAccessEmail(opts.email, {
            to: cred.email,
            firstName: who.user.firstName,
            url,
            hours: SETUP_LINK_TTL_HOURS,
            kind: 'reset',
          }).catch((e: unknown) =>
            req.log.error({ err: e }, 'email de réinitialisation non envoyé'),
          );
          await opts.audit?.log({
            adminId: cred.userId,
            action: 'staff_password_reset_requested',
            targetUserId: cred.userId,
            details: JSON.stringify({ device: deviceNameFrom(req.headers['user-agent']) }),
          });
        }
      }
      return reply.code(202).send({ ok: true as const });
    },
  );
};
