import { maskPhone, SenegalMobile } from '@bazila/shared';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';
import { accessGuard, getAuth, getOnboarding, onboardingGuard } from '../auth/guards.js';
import {
  clearFailures,
  hashPin,
  isWeakPin,
  lockState,
  PIN_RULES,
  recordFailure,
  verifyPin,
} from '../auth/pin.js';
import {
  clearRememberCookie,
  deviceNameFrom,
  issueRememberCookie,
  readRemembered,
} from '../auth/remember.js';
import type { SessionStore } from '../auth/session-store.js';
import { signAccessToken } from '../auth/tokens.js';
import type { UserRecord, UsersRepo } from '../users/repo.js';

export interface SessionRoutesOptions {
  users: UsersRepo;
  sessions: SessionStore;
  jwtSecret: string;
  rememberDays: number;
  /** Origine et hôte de la PWA : relying party WebAuthn. */
  pwaOrigin: string;
  secureCookies: boolean;
}

const Pin = z.string().regex(PIN_RULES.pattern, 'PIN à 6 chiffres');

const Account = z.object({
  userId: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  maskedPhone: z.string(),
  roles: z.array(z.string()),
  avatarUrl: z.string().nullable(),
  hasPin: z.boolean(),
  hasPasskey: z.boolean(),
});

const SessionResponse = z.object({ accessToken: z.string(), userId: z.string() });

export const sessionRoutes: FastifyPluginAsyncZod<SessionRoutesOptions> = async (app, opts) => {
  const rpID = new URL(opts.pwaOrigin).hostname;
  const challengeKey = new TextEncoder().encode(opts.jwtSecret);

  const accountOf = async (u: UserRecord) => ({
    userId: u.id,
    firstName: u.firstName,
    lastName: u.lastName,
    maskedPhone: maskPhone(u.phone),
    roles: u.roles,
    avatarUrl: u.avatarKey ? `/v1/avatars/${u.id}` : null,
    hasPin: Boolean(u.pinHash),
    hasPasskey: (await opts.sessions.listPasskeys(u.id)).length > 0,
  });

  const openSession = async (
    reply: Parameters<typeof issueRememberCookie>[0],
    req: Parameters<typeof issueRememberCookie>[1],
    u: UserRecord,
    remember: boolean,
  ) => {
    if (remember)
      await issueRememberCookie(
        reply,
        req,
        opts.sessions,
        u.id,
        opts.rememberDays,
        opts.secureCookies,
      );
    return {
      accessToken: await signAccessToken({ userId: u.id, roles: u.roles }, opts.jwtSecret),
      userId: u.id,
    };
  };

  // Défi WebAuthn signé (stateless, 5 min)
  const signChallenge = (challenge: string, userId: string | null) =>
    new SignJWT({ challenge, userId })
      .setProtectedHeader({ alg: 'HS256' })
      .setAudience('bazila:webauthn')
      .setExpirationTime('5m')
      .sign(challengeKey);
  const readChallenge = async (token: string) => {
    const { payload } = await jwtVerify(token, challengeKey, { audience: 'bazila:webauthn' });
    return {
      challenge: String(payload['challenge']),
      userId: (payload['userId'] as string | null) ?? null,
    };
  };

  // ---- US-AUTH-001 · Compte mémorisé sur cet appareil
  app.get(
    '/session',
    { schema: { response: { 200: z.object({ account: Account.nullable() }) } } },
    async (req) => {
      const d = await readRemembered(req, opts.sessions);
      if (!d) return { account: null };
      const u = await opts.users.findById(d.userId);
      if (!u) return { account: null };
      await opts.sessions.touchRemembered(d.id, new Date());
      return { account: await accountOf(u) };
    },
  );

  app.post('/forget', async (req, reply) => {
    const d = await readRemembered(req, opts.sessions);
    if (d) await opts.sessions.revokeRemembered(d.id, new Date());
    clearRememberCookie(reply, opts.secureCookies);
    return reply.code(204).send();
  });

  // ---- US-AUTH-002 · PIN : définition (après OTP : jeton d'onboarding, ou connecté : jeton d'accès)
  const setPinBody = z.object({ pin: Pin });
  const applyPin = async (u: UserRecord, pin: string) => {
    if (isWeakPin(pin)) return 'weak' as const;
    await opts.users.setPinHash(u.id, await hashPin(pin));
    await clearFailures(opts.sessions, u.phone);
    return 'ok' as const;
  };

  app.post(
    '/pin/set',
    {
      preHandler: onboardingGuard(opts.jwtSecret),
      schema: {
        body: setPinBody,
        response: {
          200: SessionResponse,
          400: z.object({ error: z.literal('weak_pin') }),
          404: z.object({ error: z.string() }),
        },
      },
    },
    async (req, reply) => {
      const u = await opts.users.findByPhone(getOnboarding(req).phone);
      if (!u) return reply.code(404).send({ error: 'no_account' });
      if ((await applyPin(u, req.body.pin)) === 'weak')
        return reply.code(400).send({ error: 'weak_pin' });
      return openSession(reply, req, u, true);
    },
  );

  app.post(
    '/pin/change',
    {
      preHandler: accessGuard(opts.jwtSecret),
      schema: {
        body: setPinBody,
        response: {
          204: z.null(),
          400: z.object({ error: z.literal('weak_pin') }),
          401: z.object({ error: z.string() }),
        },
      },
    },
    async (req, reply) => {
      const u = await opts.users.findById(getAuth(req).userId);
      if (!u) return reply.code(401).send({ error: 'unauthorized' });
      if ((await applyPin(u, req.body.pin)) === 'weak')
        return reply.code(400).send({ error: 'weak_pin' });
      return reply.code(204).send(null);
    },
  );

  // ---- US-AUTH-002 · Connexion par PIN (compte mémorisé, ou numéro explicite)
  app.post(
    '/pin/login',
    {
      config: { rateLimit: { max: 20, timeWindow: '15 minutes' } },
      schema: {
        body: z.object({ pin: Pin, phone: SenegalMobile.optional() }),
        response: {
          200: SessionResponse,
          401: z.object({
            error: z.enum(['invalid_pin', 'no_account', 'no_pin']),
            attemptsLeft: z.number().optional(),
          }),
          423: z.object({ error: z.literal('locked'), retryInSec: z.number() }),
        },
      },
    },
    async (req, reply) => {
      let u: UserRecord | null = null;
      if (req.body.phone) u = await opts.users.findByPhone(req.body.phone);
      else {
        const d = await readRemembered(req, opts.sessions);
        if (d) u = await opts.users.findById(d.userId);
      }
      if (!u) return reply.code(401).send({ error: 'no_account' });
      if (!u.pinHash) return reply.code(401).send({ error: 'no_pin' });
      const state = await lockState(opts.sessions, u.phone);
      if (state.locked)
        return reply.code(423).send({ error: 'locked', retryInSec: state.retryInSec });
      if (!(await verifyPin(u.pinHash, req.body.pin))) {
        const after = await recordFailure(opts.sessions, u.phone);
        if (after.locked)
          return reply.code(423).send({ error: 'locked', retryInSec: after.retryInSec });
        return reply.code(401).send({ error: 'invalid_pin', attemptsLeft: after.attemptsLeft });
      }
      await clearFailures(opts.sessions, u.phone);
      return openSession(reply, req, u, !req.body.phone ? false : true);
    },
  );

  // ---- US-AUTH-003 · Passkeys (empreinte / Face ID)
  app.post(
    '/passkey/register/options',
    { preHandler: accessGuard(opts.jwtSecret) },
    async (req, reply) => {
      const u = await opts.users.findById(getAuth(req).userId);
      if (!u) return reply.code(401).send();
      const existing = await opts.sessions.listPasskeys(u.id);
      const options = await generateRegistrationOptions({
        rpName: 'BAZILA',
        rpID,
        userName: u.phone,
        userDisplayName: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.phone,
        attestationType: 'none',
        excludeCredentials: existing.map((k) => ({ id: k.id, transports: k.transports as never })),
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          residentKey: 'preferred',
          userVerification: 'required',
        },
      });
      return { options, challengeToken: await signChallenge(options.challenge, u.id) };
    },
  );

  app.post(
    '/passkey/register/verify',
    {
      preHandler: accessGuard(opts.jwtSecret),
      schema: { body: z.object({ challengeToken: z.string(), response: z.any() }) },
    },
    async (req, reply) => {
      const { challenge, userId } = await readChallenge(req.body.challengeToken).catch(() => ({
        challenge: '',
        userId: null,
      }));
      if (!challenge || userId !== getAuth(req).userId)
        return reply.code(400).send({ error: 'bad_challenge' });
      const v = await verifyRegistrationResponse({
        response: req.body.response as RegistrationResponseJSON,
        expectedChallenge: challenge,
        expectedOrigin: opts.pwaOrigin,
        expectedRPID: rpID,
        requireUserVerification: true,
      }).catch(() => null);
      if (!v?.verified || !v.registrationInfo)
        return reply.code(400).send({ error: 'not_verified' });
      const { credential, credentialBackedUp } = v.registrationInfo;
      await opts.sessions.createPasskey({
        id: credential.id,
        userId: getAuth(req).userId,
        publicKey: Buffer.from(credential.publicKey).toString('base64url'),
        counter: credential.counter,
        transports: credential.transports ?? null,
        deviceName: deviceNameFrom(req.headers['user-agent']),
        backedUp: credentialBackedUp,
      });
      return reply.code(201).send({ id: credential.id });
    },
  );

  app.post('/passkey/login/options', async (req) => {
    // Compte mémorisé → on restreint aux passkeys de ce compte ; sinon découverte (resident key)
    const d = await readRemembered(req, opts.sessions);
    const allow = d
      ? (await opts.sessions.listPasskeys(d.userId)).map((k) => ({
          id: k.id,
          transports: k.transports as never,
        }))
      : [];
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: 'required',
      allowCredentials: allow,
    });
    return { options, challengeToken: await signChallenge(options.challenge, d?.userId ?? null) };
  });

  app.post(
    '/passkey/login/verify',
    {
      schema: {
        body: z.object({ challengeToken: z.string(), response: z.any() }),
        response: { 200: SessionResponse, 401: z.object({ error: z.string() }) },
      },
    },
    async (req, reply) => {
      const { challenge } = await readChallenge(req.body.challengeToken).catch(() => ({
        challenge: '',
      }));
      const resp = req.body.response as AuthenticationResponseJSON;
      const key = challenge ? await opts.sessions.findPasskey(resp.id) : null;
      if (!key) return reply.code(401).send({ error: 'unknown_passkey' });
      const v = await verifyAuthenticationResponse({
        response: resp,
        expectedChallenge: challenge,
        expectedOrigin: opts.pwaOrigin,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: {
          id: key.id,
          publicKey: new Uint8Array(Buffer.from(key.publicKey, 'base64url')),
          counter: key.counter,
          transports: key.transports as never,
        },
      }).catch(() => null);
      if (!v?.verified) return reply.code(401).send({ error: 'not_verified' });
      await opts.sessions.updatePasskeyCounter(key.id, v.authenticationInfo.newCounter, new Date());
      const u = await opts.users.findById(key.userId);
      if (!u) return reply.code(401).send({ error: 'no_account' });
      return openSession(reply, req, u, true);
    },
  );

  app.get('/passkeys', { preHandler: accessGuard(opts.jwtSecret) }, async (req) => {
    const list = await opts.sessions.listPasskeys(getAuth(req).userId);
    return list.map((k) => ({
      id: k.id,
      deviceName: k.deviceName,
      createdAt: k.createdAt,
      lastUsedAt: k.lastUsedAt,
    }));
  });

  app.delete(
    '/passkeys/:id',
    { preHandler: accessGuard(opts.jwtSecret), schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      await opts.sessions.deletePasskey(req.params.id, getAuth(req).userId);
      return reply.code(204).send();
    },
  );

  // ---- Appareils mémorisés (US-PROF-006 « Appareils connectés »)
  app.get('/devices', { preHandler: accessGuard(opts.jwtSecret) }, async (req) => {
    const current = await readRemembered(req, opts.sessions);
    const list = await opts.sessions.listRemembered(getAuth(req).userId);
    return list.map((d) => ({
      id: d.id,
      deviceName: d.deviceName,
      lastUsedAt: d.lastUsedAt,
      current: d.id === current?.id,
    }));
  });
  app.delete(
    '/devices/:id',
    { preHandler: accessGuard(opts.jwtSecret), schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const list = await opts.sessions.listRemembered(getAuth(req).userId);
      if (list.some((d) => d.id === req.params.id))
        await opts.sessions.revokeRemembered(req.params.id, new Date());
      return reply.code(204).send();
    },
  );
};
