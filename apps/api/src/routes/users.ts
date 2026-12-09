import {
  DEFAULT_SETTINGS,
  MVP_PAYMENT_METHODS,
  Language,
  NotificationPrefs,
  OnboardingRole,
  Region,
  defaultNotificationPrefs,
  normalizePrefs,
} from '@bazila/shared';
import { rejectionOf } from '../kyc/reasons.js';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { accessGuard, getAuth, getOnboarding, onboardingGuard } from '../auth/guards.js';
import type { SessionStore } from '../auth/session-store.js';
import { signAccessToken } from '../auth/tokens.js';
import type { ObjectStorage } from '../storage/s3.js';
import { DELETION_GRACE_MS } from '../users/deletion.js';
import type { KycDocument, ProfilePatch, UserRecord, UsersRepo } from '../users/repo.js';

export interface UsersRoutesOptions {
  users: UsersRepo;
  storage: ObjectStorage | null;
  sessions: SessionStore;
  jwtSecret: string;
  settings?: import('../admin/settings.js').SettingsService;
  paymentProvider?: 'mock' | 'wave' | 'orange_money';
  /** Moyens de paiement sélectionnables à l'écran de paiement (US-ACH-013). */
  paymentMethods?: readonly import('@bazila/shared').PaymentMethod[];
}

const Name = z.string().trim().min(2).max(60);
const UserDto = z.object({
  id: z.string(),
  phone: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  email: z.string().nullable(),
  bio: z.string().nullable(),
  language: Language,
  roles: z.array(z.string()),
  kycStatus: z.string(),
  kycRejectionReason: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  region: z.string().nullable(),
  department: z.string().nullable(),
  commune: z.string().nullable(),
  /** Surface en hectares (décimal). */
  surfaceHa: z.number().nullable(),
  profileVisibility: z.enum(['all', 'verified']),
  locationSharing: z.enum(['region', 'none']),
  deletionRequestedAt: z.string().nullable(),
  memberSince: z.string(),
});

const toDto = (u: UserRecord) => ({
  id: u.id,
  phone: u.phone,
  firstName: u.firstName,
  lastName: u.lastName,
  email: u.email,
  bio: u.bio,
  language: u.language,
  roles: u.roles,
  kycStatus: u.kycStatus,
  kycRejectionReason: u.kycRejectionReason,
  avatarUrl: u.avatarKey ? `/v1/avatars/${u.id}` : null,
  region: u.region,
  department: u.department,
  commune: u.commune,
  surfaceHa: u.surfaceDha === null ? null : u.surfaceDha / 10,
  profileVisibility: u.profileVisibility,
  locationSharing: u.locationSharing,
  deletionRequestedAt: u.deletionRequestedAt ? u.deletionRequestedAt.toISOString() : null,
  memberSince: u.createdAt.toISOString(),
});

const KYC_TYPES = ['cni_front', 'cni_back', 'selfie', 'farm'] as const;
const kycDocDto = (d: KycDocument) => ({
  id: d.id,
  type: d.type,
  url: `/v1/me/kyc/documents/${d.id}`,
  createdAt: d.createdAt.toISOString(),
});

/** Pièces exigées selon le rôle : la photo d'exploitation ne concerne que les producteurs. */
const requiredKyc = (u: UserRecord) =>
  u.roles.includes('producteur') ? KYC_TYPES : KYC_TYPES.filter((t) => t !== 'farm');

export const usersRoutes: FastifyPluginAsyncZod<UsersRoutesOptions> = async (app, opts) => {
  const me = async (req: Parameters<typeof getAuth>[0]) => opts.users.findById(getAuth(req).userId);

  // ---- US-ONB-005 · Création du profil minimal (jeton d'onboarding requis)
  app.post(
    '/register',
    {
      preHandler: onboardingGuard(opts.jwtSecret),
      schema: {
        body: z.object({
          firstName: Name,
          lastName: Name,
          language: Language,
          role: OnboardingRole,
        }),
        response: {
          201: z.object({ user: UserDto, accessToken: z.string() }),
          409: z.object({ error: z.literal('already_registered') }),
        },
      },
    },
    async (req, reply) => {
      const { phone } = getOnboarding(req);
      if (await opts.users.findByPhone(phone))
        return reply.code(409).send({ error: 'already_registered' });
      const user = await opts.users.create({ phone, ...req.body, roles: [req.body.role] });
      const accessToken = await signAccessToken(
        { userId: user.id, roles: user.roles },
        opts.jwtSecret,
      );
      return reply.code(201).send({ user: toDto(user), accessToken });
    },
  );

  // ---- Profil courant + compteurs (US-PROF-001)
  app.get(
    '/me',
    {
      preHandler: accessGuard(opts.jwtSecret),
      schema: { response: { 200: UserDto, 404: z.object({ error: z.string() }) } },
    },
    async (req, reply) => {
      const u = await me(req);
      if (!u) return reply.code(404).send({ error: 'not_found' });
      return toDto(u);
    },
  );

  /** Compteurs de l'en-tête profil. Ventes/achats et note arriveront avec les commandes ; 0 et null d'ici là. */
  app.get('/me/stats', { preHandler: accessGuard(opts.jwtSecret) }, async (req, reply) => {
    const u = await me(req);
    if (!u) return reply.code(404).send({ error: 'not_found' });
    return {
      sales: 0,
      purchases: 0,
      rating: null as number | null,
      reviews: 0,
      memberSince: u.createdAt.toISOString(),
    };
  });

  // ---- US-PROF-002 · Modifier mon profil ; US-PROF-004 · Mon exploitation ; US-PROF-006 · confidentialité
  app.patch(
    '/me',
    {
      preHandler: accessGuard(opts.jwtSecret),
      schema: {
        body: z
          .object({
            firstName: Name,
            lastName: Name,
            email: z.string().trim().email().max(120).nullable(),
            bio: z.string().trim().max(200).nullable(),
            language: Language,
            region: Region.nullable(),
            department: z.string().trim().max(60).nullable(),
            commune: z.string().trim().max(80).nullable(),
            surfaceHa: z.number().min(0).max(10000).nullable(),
            profileVisibility: z.enum(['all', 'verified']),
            locationSharing: z.enum(['region', 'none']),
          })
          .partial(),
        response: { 200: UserDto, 404: z.object({ error: z.string() }) },
      },
    },
    async (req, reply) => {
      const { surfaceHa, ...rest } = req.body;
      // exactOptionalPropertyTypes : on retire les clés absentes avant de patcher
      const patch = Object.fromEntries(
        Object.entries(rest).filter(([, v]) => v !== undefined),
      ) as ProfilePatch;
      if (surfaceHa !== undefined)
        patch.surfaceDha = surfaceHa === null ? null : Math.round(surfaceHa * 10);
      const u = await opts.users.update(getAuth(req).userId, patch);
      if (!u) return reply.code(404).send({ error: 'not_found' });
      return toDto(u);
    },
  );

  // ---- US-PROF-005 · Préférences de notifications
  app.get('/me/notifications', { preHandler: accessGuard(opts.jwtSecret) }, async (req, reply) => {
    const u = await me(req);
    if (!u) return reply.code(404).send({ error: 'not_found' });
    const parsed = u.notificationPrefs
      ? NotificationPrefs.safeParse(JSON.parse(u.notificationPrefs))
      : null;
    return normalizePrefs(parsed?.success ? parsed.data : defaultNotificationPrefs());
  });
  app.put(
    '/me/notifications',
    { preHandler: accessGuard(opts.jwtSecret), schema: { body: NotificationPrefs } },
    async (req) => {
      const prefs = normalizePrefs(req.body);
      await opts.users.update(getAuth(req).userId, { notificationPrefs: JSON.stringify(prefs) });
      return prefs;
    },
  );

  // ---- US-PROF-003 · KYC
  app.get('/me/kyc', { preHandler: accessGuard(opts.jwtSecret) }, async (req, reply) => {
    const u = await me(req);
    if (!u) return reply.code(404).send({ error: 'not_found' });
    const docs = await opts.users.listKycDocuments(u.id);
    const settings = opts.settings ? await opts.settings.get() : DEFAULT_SETTINGS;
    const rejection = u.kycStatus === 'rejected' ? rejectionOf(u.kycRejectionReason) : null;
    return {
      status: u.kycStatus,
      rejectionReason: u.kycRejectionReason,
      rejectionCode: rejection?.code ?? null,
      retake: rejection?.retake ?? [],
      withdrawalCapFcfa: settings.withdrawalCapWithoutKycFcfa,
      submittedAt: u.kycSubmittedAt?.toISOString() ?? null,
      required: requiredKyc(u),
      documents: docs.map(kycDocDto),
    };
  });

  app.post('/me/kyc/documents', { preHandler: accessGuard(opts.jwtSecret) }, async (req, reply) => {
    if (!opts.storage) return reply.code(503).send({ error: 'storage_unavailable' });
    const u = await me(req);
    if (!u) return reply.code(404).send({ error: 'not_found' });
    if (u.kycStatus === 'pending' || u.kycStatus === 'approved')
      return reply.code(409).send({ error: 'kyc_locked' });
    const file = await req.file({ limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
    if (!file) return reply.code(400).send({ error: 'file_required' });
    const typeField = file.fields['type'] as { value?: string } | undefined;
    const type = KYC_TYPES.find((t) => t === typeField?.value);
    if (!type) return reply.code(400).send({ error: 'type_required' });
    if (!/^image\/(jpeg|png|webp)$/.test(file.mimetype))
      return reply.code(415).send({ error: 'unsupported_type' });
    const buf = await file.toBuffer();
    const key = `kyc/${u.id}/${type}`;
    await opts.storage.put(key, buf, file.mimetype);
    const doc = await opts.users.addKycDocument({
      userId: u.id,
      type,
      objectKey: key,
      contentType: file.mimetype,
    });
    // Après un refus, le motif reste affiché jusqu'au nouvel envoi (effacé par /me/kyc/submit).
    return reply.code(201).send(kycDocDto(doc));
  });

  app.get(
    '/me/kyc/documents/:id',
    { preHandler: accessGuard(opts.jwtSecret), schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      if (!opts.storage) return reply.code(404).send();
      const doc = (await opts.users.listKycDocuments(getAuth(req).userId)).find(
        (d) => d.id === req.params.id,
      );
      if (!doc) return reply.code(404).send();
      const obj = await opts.storage.get(doc.objectKey);
      if (!obj) return reply.code(404).send();
      reply.header('Content-Type', obj.contentType).header('Cache-Control', 'private, no-store');
      return reply.send(obj.body);
    },
  );

  app.delete(
    '/me/kyc/documents/:id',
    { preHandler: accessGuard(opts.jwtSecret), schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const u = await me(req);
      if (!u) return reply.code(404).send({ error: 'not_found' });
      if (u.kycStatus === 'pending' || u.kycStatus === 'approved')
        return reply.code(409).send({ error: 'kyc_locked' });
      await opts.users.deleteKycDocument(req.params.id, u.id);
      return reply.code(204).send();
    },
  );

  app.post('/me/kyc/submit', { preHandler: accessGuard(opts.jwtSecret) }, async (req, reply) => {
    const u = await me(req);
    if (!u) return reply.code(404).send({ error: 'not_found' });
    if (u.kycStatus === 'pending' || u.kycStatus === 'approved')
      return reply.code(409).send({ error: 'kyc_locked' });
    const have = new Set((await opts.users.listKycDocuments(u.id)).map((d) => d.type));
    const missing = requiredKyc(u).filter((t) => !have.has(t));
    if (missing.length) return reply.code(400).send({ error: 'missing_documents', missing });
    await opts.users.update(u.id, {
      kycStatus: 'pending',
      kycSubmittedAt: new Date(),
      kycRejectionReason: null,
    });
    return { status: 'pending' };
  });

  // ---- Avatar
  app.post('/me/avatar', { preHandler: accessGuard(opts.jwtSecret) }, async (req, reply) => {
    if (!opts.storage) return reply.code(503).send({ error: 'storage_unavailable' });
    const file = await req.file({ limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
    if (!file) return reply.code(400).send({ error: 'file_required' });
    if (!/^image\/(jpeg|png|webp)$/.test(file.mimetype))
      return reply.code(415).send({ error: 'unsupported_type' });
    const buf = await file.toBuffer();
    const { userId } = getAuth(req);
    const key = `avatars/${userId}`;
    await opts.storage.put(key, buf, file.mimetype);
    await opts.users.setAvatarKey(userId, key);
    return reply.code(201).send({ avatarUrl: `/v1/avatars/${userId}` });
  });

  app.get(
    '/avatars/:userId',
    { schema: { params: z.object({ userId: z.string() }) } },
    async (req, reply) => {
      if (!opts.storage) return reply.code(404).send();
      const obj = await opts.storage.get(`avatars/${req.params.userId}`);
      if (!obj) return reply.code(404).send();
      reply
        .header('Content-Type', obj.contentType)
        .header('Cache-Control', 'private, max-age=3600')
        // Image publique : affichée aussi par l'app native, servie depuis localhost (ADR 003).
        .header('Cross-Origin-Resource-Policy', 'cross-origin');
      if (obj.etag) reply.header('ETag', obj.etag);
      return reply.send(obj.body);
    },
  );

  // ---- US-AUTH-006 · Rôles et demande de franchise
  app.post(
    '/me/roles',
    {
      preHandler: accessGuard(opts.jwtSecret),
      schema: {
        body: z.object({ role: z.enum(['producteur', 'acheteur']) }),
        response: { 200: UserDto, 401: z.object({ error: z.string() }) },
      },
    },
    async (req, reply) => {
      const { userId } = getAuth(req);
      const u = await opts.users.findById(userId);
      if (!u) return reply.code(401).send({ error: 'unauthorized' });
      if (!u.roles.includes(req.body.role)) await opts.users.addRole(userId, req.body.role);
      return toDto((await opts.users.findById(userId))!);
    },
  );
  app.get('/me/franchise-request', { preHandler: accessGuard(opts.jwtSecret) }, async (req) => {
    return (await opts.sessions.findFranchiseRequest(getAuth(req).userId)) ?? null;
  });
  app.post(
    '/me/franchise-request',
    {
      preHandler: accessGuard(opts.jwtSecret),
      schema: { body: z.object({ message: z.string().max(300).optional() }).optional() },
    },
    async (req, reply) => {
      const { userId } = getAuth(req);
      const existing = await opts.sessions.findFranchiseRequest(userId);
      if (existing?.status === 'pending')
        return reply.code(409).send({ error: 'already_pending', request: existing });
      return reply
        .code(201)
        .send(await opts.sessions.createFranchiseRequest(userId, req.body?.message ?? null));
    },
  );

  // ---- US-PROF-006 · Mes données : export et suppression (délai de rétractation 30 jours)
  app.get('/me/export', { preHandler: accessGuard(opts.jwtSecret) }, async (req, reply) => {
    const u = await me(req);
    if (!u) return reply.code(404).send({ error: 'not_found' });
    const payload = {
      exportedAt: new Date().toISOString(),
      profile: toDto(u),
      kycDocuments: (await opts.users.listKycDocuments(u.id)).map((d) => ({
        type: d.type,
        createdAt: d.createdAt,
      })),
      devices: (await opts.sessions.listRemembered(u.id)).map((d) => ({
        deviceName: d.deviceName,
        lastUsedAt: d.lastUsedAt,
      })),
      passkeys: (await opts.sessions.listPasskeys(u.id)).map((k) => ({
        deviceName: k.deviceName,
        createdAt: k.createdAt,
      })),
      notifications: u.notificationPrefs ? JSON.parse(u.notificationPrefs) : null,
    };
    reply
      .header('Content-Type', 'application/json; charset=utf-8')
      .header('Content-Disposition', 'attachment; filename="bazila-mes-donnees.json"');
    return reply.send(JSON.stringify(payload, null, 2));
  });

  app.post('/me/delete', { preHandler: accessGuard(opts.jwtSecret) }, async (req, reply) => {
    const u = await opts.users.update(getAuth(req).userId, { deletionRequestedAt: new Date() });
    if (!u) return reply.code(404).send({ error: 'not_found' });
    // Toutes les sessions mémorisées sont révoquées ; le compte est effacé après DELETION_GRACE_MS (users/deletion.ts)
    for (const d of await opts.sessions.listRemembered(u.id))
      await opts.sessions.revokeRemembered(d.id, new Date());
    return {
      deletionRequestedAt: u.deletionRequestedAt!.toISOString(),
      effectiveAt: new Date(u.deletionRequestedAt!.getTime() + DELETION_GRACE_MS).toISOString(),
    };
  });
  app.post('/me/delete/cancel', { preHandler: accessGuard(opts.jwtSecret) }, async (req, reply) => {
    const u = await opts.users.update(getAuth(req).userId, { deletionRequestedAt: null });
    if (!u) return reply.code(404).send({ error: 'not_found' });
    return toDto(u);
  });

  // ---- Paramètres publics
  app.get('/settings/public', async () => {
    const s = opts.settings ? await opts.settings.get() : DEFAULT_SETTINGS;
    return {
      supportPhone: s.supportPhone,
      negotiationMinKg: s.negotiationMinKg,
      deliveryFeeFcfa: s.deliveryFeeFcfa,
      withdrawalCapWithoutKycFcfa: s.withdrawalCapWithoutKycFcfa,
      cashOnDeliveryCapFcfa: s.cashOnDeliveryCapFcfa,
      paymentProvider: opts.paymentProvider ?? 'mock',
      paymentMethods: opts.paymentMethods ?? MVP_PAYMENT_METHODS,
    };
  });
};
