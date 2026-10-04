import { PlatformSettings, ProductCategory } from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { adminGuard } from '../auth/admin-guard.js';
import { getAuth } from '../auth/guards.js';
import type { SessionStore } from '../auth/session-store.js';
import { normalize } from '../catalog/repo.js';
import type { AdminRepo } from '../admin/repo.js';
import type { SettingsService } from '../admin/settings.js';
import type { Notifier } from '../notifications/repo.js';
import type { OffersRepo } from '../offers/repo.js';
import type { ProducerRepo } from '../producer/repo.js';
import type { ObjectStorage } from '../storage/s3.js';
import type { KycDocument, UserRecord, UsersRepo } from '../users/repo.js';

export interface AdminRoutesOptions {
  admin: AdminRepo;
  franchise: import('../franchise/repo.js').FranchiseRepo;
  users: UsersRepo;
  sessions: SessionStore;
  producer: ProducerRepo;
  offers: OffersRepo;
  settings: SettingsService;
  storage: ObjectStorage | null;
  notify: Notifier;
  jwtSecret: string;
}

export const KYC_REJECT_REASONS = [
  'illisible',
  'non_conforme',
  'selfie_mismatch',
  'expire',
  'incomplet',
  'autre',
] as const;
const REASON_LABEL: Record<(typeof KYC_REJECT_REASONS)[number], string> = {
  illisible: 'Photo illisible ou floue',
  non_conforme: 'Pièce non conforme',
  selfie_mismatch: 'Le selfie ne correspond pas à la pièce',
  expire: 'Pièce expirée',
  incomplet: 'Dossier incomplet',
  autre: 'Autre motif',
};

const userSummary = (u: UserRecord) => ({
  id: u.id,
  name: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.phone,
  firstName: u.firstName,
  lastName: u.lastName,
  phone: u.phone,
  roles: u.roles,
  region: u.region,
  commune: u.commune,
  kycStatus: u.kycStatus,
  kycRejectionReason: u.kycRejectionReason,
  kycSubmittedAt: u.kycSubmittedAt?.toISOString() ?? null,
  isSuspended: u.isSuspended,
  isCertified: u.isCertified,
  avatarUrl: u.avatarKey ? `/v1/avatars/${u.id}` : null,
  memberSince: u.createdAt.toISOString(),
});
/** Prioritaire : franchisé, ou producteur (ses retraits sont bloqués sans KYC). */
const isPriority = (u: UserRecord) =>
  u.roles.includes('franchise') || u.roles.includes('producteur');

export const adminRoutes: FastifyPluginAsyncZod<AdminRoutesOptions> = async (app, opts) => {
  const guard = adminGuard(opts.jwtSecret, opts.users);
  const log = (
    req: Parameters<typeof getAuth>[0],
    action: string,
    targetUserId: string | null,
    details?: unknown,
  ) =>
    opts.admin.log({
      adminId: getAuth(req).userId,
      action,
      targetUserId,
      details: details === undefined ? null : JSON.stringify(details),
    });
  const auditDto = (a: Awaited<ReturnType<AdminRepo['listAudit']>>[number]) => ({
    ...a,
    details: a.details ? (JSON.parse(a.details) as unknown) : null,
    createdAt: a.createdAt.toISOString(),
  });
  const kycDocDto = (d: KycDocument) => ({
    id: d.id,
    type: d.type,
    url: `/v1/admin/kyc/${d.userId}/documents/${d.id}`,
    createdAt: d.createdAt.toISOString(),
  });

  // ---- US-ADM-001 · Tableau de bord (volumes financiers branchés avec les commandes)
  app.get('/dashboard', { preHandler: guard }, async () => {
    const all = await opts.users.listAll();
    const pendingKyc = all.filter((u) => u.kycStatus === 'pending');
    const pendingFranchise = await opts.sessions.listFranchiseRequests('pending');
    const pendingVisits = await opts.franchise.listPendingVisitRequests();
    const monthAgo = Date.now() - 30 * 86_400_000;
    const nameOf = (id: string) => all.find((u) => u.id === id);
    return {
      computedAt: new Date().toISOString(),
      gmvMonthFcfa: 0,
      commissionMonthFcfa: 0,
      counts: {
        producers: all.filter((u) => u.roles.includes('producteur')).length,
        producersNewMonth: all.filter(
          (u) => u.roles.includes('producteur') && u.createdAt.getTime() > monthAgo,
        ).length,
        buyers: all.filter((u) => u.roles.includes('acheteur')).length,
        transactions: 0,
        kiosks: await opts.admin.countKiosks(),
        disputes: 0,
        pendingKyc: pendingKyc.length,
        pendingFranchise: pendingFranchise.length,
        pendingVisits: pendingVisits.length,
      },
      pendingValidations: [
        ...pendingKyc.map((u) => ({
          kind: 'kyc' as const,
          id: u.id,
          user: userSummary(u),
          at: (u.kycSubmittedAt ?? u.createdAt).toISOString(),
          priority: isPriority(u),
        })),
        ...pendingFranchise.map((f) => {
          const u = nameOf(f.userId);
          return {
            kind: 'franchise' as const,
            id: f.id,
            user: u ? userSummary(u) : null,
            at: f.createdAt.toISOString(),
            priority: true,
          };
        }),
        ...pendingVisits.map((v) => {
          const u = nameOf(v.userId);
          return {
            kind: 'visit' as const,
            id: v.id,
            user: u ? userSummary(u) : null,
            at: v.createdAt.toISOString(),
            priority: false,
          };
        }),
      ]
        .sort((a, b) => Number(b.priority) - Number(a.priority) || a.at.localeCompare(b.at))
        .slice(0, 5),
    };
  });

  // ---- US-ADM-003 · Validation KYC
  app.get(
    '/kyc',
    {
      preHandler: guard,
      schema: {
        querystring: z.object({
          status: z.enum(['pending', 'approved', 'rejected']).default('pending'),
        }),
      },
    },
    async (req) => {
      const all = await opts.users.listAll();
      const items = [];
      for (const u of all.filter((x) => x.kycStatus === req.query.status)) {
        const docs = await opts.users.listKycDocuments(u.id);
        items.push({
          user: userSummary(u),
          docTypes: docs.map((d) => d.type),
          submittedAt: (u.kycSubmittedAt ?? u.createdAt).toISOString(),
          priority: isPriority(u),
        });
      }
      items.sort(
        (a, b) =>
          Number(b.priority) - Number(a.priority) || a.submittedAt.localeCompare(b.submittedAt),
      );
      return {
        items,
        counts: {
          pending: all.filter((x) => x.kycStatus === 'pending').length,
          approved: all.filter((x) => x.kycStatus === 'approved').length,
          rejected: all.filter((x) => x.kycStatus === 'rejected').length,
        },
      };
    },
  );
  app.get(
    '/kyc/:userId',
    { preHandler: guard, schema: { params: z.object({ userId: z.string() }) } },
    async (req, reply) => {
      const u = await opts.users.findById(req.params.userId);
      if (!u) return reply.code(404).send({ error: 'not_found' });
      const [docs, history] = await Promise.all([
        opts.users.listKycDocuments(u.id),
        opts.admin.listAudit(u.id),
      ]);
      return {
        user: userSummary(u),
        documents: docs.map(kycDocDto),
        history: history.filter((h) => h.action.startsWith('kyc_')).map(auditDto),
        reasons: KYC_REJECT_REASONS.map((r) => ({ code: r, label: REASON_LABEL[r] })),
      };
    },
  );
  app.get(
    '/kyc/:userId/documents/:docId',
    { preHandler: guard, schema: { params: z.object({ userId: z.string(), docId: z.string() }) } },
    async (req, reply) => {
      if (!opts.storage) return reply.code(404).send();
      const doc = (await opts.users.listKycDocuments(req.params.userId)).find(
        (d) => d.id === req.params.docId,
      );
      if (!doc) return reply.code(404).send();
      const obj = await opts.storage.get(doc.objectKey);
      if (!obj) return reply.code(404).send();
      reply.header('Content-Type', obj.contentType).header('Cache-Control', 'private, no-store');
      return reply.send(obj.body);
    },
  );
  app.post(
    '/kyc/:userId/approve',
    { preHandler: guard, schema: { params: z.object({ userId: z.string() }) } },
    async (req, reply) => {
      const u = await opts.users.findById(req.params.userId);
      if (!u) return reply.code(404).send({ error: 'not_found' });
      if (u.kycStatus !== 'pending' && u.kycStatus !== 'rejected')
        return reply.code(409).send({ error: 'not_pending' });
      const updated = await opts.users.update(u.id, {
        kycStatus: 'approved',
        kycRejectionReason: null,
      });
      await log(req, 'kyc_approved', u.id);
      await opts.notify({
        userId: u.id,
        type: 'kyc',
        title: 'Identité vérifiée ✓',
        body: 'Votre dossier a été approuvé. Votre profil affiche désormais « Vérifié » et vos retraits sont débloqués.',
        link: '/profile/kyc',
      });
      return userSummary(updated!);
    },
  );
  app.post(
    '/kyc/:userId/reject',
    {
      preHandler: guard,
      schema: {
        params: z.object({ userId: z.string() }),
        body: z.object({
          reason: z.enum(KYC_REJECT_REASONS),
          details: z.string().trim().max(300).optional(),
        }),
      },
    },
    async (req, reply) => {
      const u = await opts.users.findById(req.params.userId);
      if (!u) return reply.code(404).send({ error: 'not_found' });
      if (u.kycStatus !== 'pending') return reply.code(409).send({ error: 'not_pending' });
      const reason = req.body.details
        ? `${REASON_LABEL[req.body.reason]} — ${req.body.details}`
        : REASON_LABEL[req.body.reason];
      const updated = await opts.users.update(u.id, {
        kycStatus: 'rejected',
        kycRejectionReason: reason,
      });
      await log(req, 'kyc_rejected', u.id, {
        reason: req.body.reason,
        details: req.body.details ?? null,
      });
      await opts.notify({
        userId: u.id,
        type: 'kyc',
        title: 'Dossier à reprendre',
        body: `Votre dossier d'identité a été refusé : ${reason}. Reprenez les photos concernées.`,
        link: '/profile/kyc',
      });
      return userSummary(updated!);
    },
  );

  // ---- US-ADM-005 · Utilisateurs
  app.get(
    '/users',
    {
      preHandler: guard,
      schema: {
        querystring: z.object({
          q: z.string().trim().max(60).default(''),
          role: z.string().optional(),
        }),
      },
    },
    async (req) => {
      const all = await opts.users.listAll();
      const q = normalize(req.query.q);
      const digits = req.query.q.replace(/\D/g, '');
      const items = all
        .filter(
          (u) => !req.query.role || u.roles.includes(req.query.role as UserRecord['roles'][number]),
        )
        .filter(
          (u) =>
            !q ||
            normalize([u.firstName, u.lastName].join(' ')).includes(q) ||
            (digits.length >= 4 && u.phone.replace(/\D/g, '').includes(digits)),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, 50)
        .map(userSummary);
      return { items, total: all.length };
    },
  );
  app.get(
    '/users/:id',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const u = await opts.users.findById(req.params.id);
      if (!u) return reply.code(404).send({ error: 'not_found' });
      const visits = await opts.franchise.listVisitRequests(u.id);
      const [devices, franchiseRequest, history, docs, products] = await Promise.all([
        opts.sessions.listRemembered(u.id),
        opts.sessions.findFranchiseRequest(u.id),
        opts.admin.listAudit(u.id),
        opts.users.listKycDocuments(u.id),
        opts.producer.listByProducer(u.id),
      ]);
      const offers = u.roles.includes('producteur')
        ? await opts.offers.listForProducer(u.id)
        : await opts.offers.listForBuyer(u.id);
      return {
        user: {
          ...userSummary(u),
          email: u.email,
          language: u.language,
          bio: u.bio,
          department: u.department,
        },
        devices: devices.map((d) => ({
          id: d.id,
          deviceName: d.deviceName,
          lastUsedAt: d.lastUsedAt.toISOString(),
        })),
        franchiseRequest: franchiseRequest
          ? { ...franchiseRequest, createdAt: franchiseRequest.createdAt.toISOString() }
          : null,
        kycDocCount: docs.length,
        visitRequests: visits.map((v) => ({
          id: v.id,
          slot: v.slot,
          status: v.status,
          createdAt: v.createdAt.toISOString(),
        })),
        productsCount: products.length,
        offersCount: offers.length,
        history: history.map(auditDto),
      };
    },
  );
  const act = async (
    req: Parameters<typeof getAuth>[0],
    reply: { code: (n: number) => { send: (b: unknown) => unknown } },
    id: string,
    fn: (u: UserRecord) => Promise<unknown>,
  ) => {
    const u = await opts.users.findById(id);
    if (!u) return reply.code(404).send({ error: 'not_found' });
    if (u.id === getAuth(req).userId) return reply.code(409).send({ error: 'self' });
    await fn(u);
    return userSummary((await opts.users.findById(id))!);
  };
  app.post(
    '/users/:id/suspend',
    {
      preHandler: guard,
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({ reason: z.string().trim().max(300).optional() }).optional(),
      },
    },
    async (req, reply) =>
      act(req, reply, req.params.id, async (u) => {
        await opts.users.setSuspended(u.id, true);
        for (const d of await opts.sessions.listRemembered(u.id))
          await opts.sessions.revokeRemembered(d.id, new Date());
        await log(req, 'user_suspended', u.id, { reason: req.body?.reason ?? null });
      }),
  );
  app.post(
    '/users/:id/reactivate',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) =>
      act(req, reply, req.params.id, async (u) => {
        await opts.users.setSuspended(u.id, false);
        await log(req, 'user_reactivated', u.id);
        await opts.notify({
          userId: u.id,
          type: 'system',
          title: 'Compte réactivé',
          body: 'Votre compte BAZILA a été réactivé. Vous pouvez vous reconnecter.',
          link: null,
        });
      }),
  );
  app.post(
    '/users/:id/logout-all',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) =>
      act(req, reply, req.params.id, async (u) => {
        const devices = await opts.sessions.listRemembered(u.id);
        for (const d of devices) await opts.sessions.revokeRemembered(d.id, new Date());
        await log(req, 'user_logout_all', u.id, { devices: devices.length });
      }),
  );
  app.post(
    '/users/:id/roles',
    {
      preHandler: guard,
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({
          role: z.enum(['agent', 'franchise', 'producteur', 'acheteur']),
          action: z.enum(['add', 'remove']),
        }),
      },
    },
    async (req, reply) =>
      act(req, reply, req.params.id, async (u) => {
        if (req.body.action === 'add') await opts.users.addRole(u.id, req.body.role);
        else await opts.users.removeRole(u.id, req.body.role);
        await log(req, req.body.action === 'add' ? 'role_added' : 'role_removed', u.id, {
          role: req.body.role,
        });
      }),
  );

  app.post(
    '/users/:id/certify',
    {
      preHandler: guard,
      schema: { params: z.object({ id: z.string() }), body: z.object({ certified: z.boolean() }) },
    },
    async (req, reply) =>
      act(req, reply, req.params.id, async (u) => {
        await opts.users.setCertified(u.id, req.body.certified);
        await log(req, req.body.certified ? 'label_granted' : 'label_revoked', u.id);
        if (req.body.certified)
          await opts.notify({
            userId: u.id,
            type: 'label',
            title: 'Label BAZILA obtenu 🏅',
            body: 'Félicitations ! Votre certification BAZILA est validée : le badge « Certifié » est affiché sur votre profil.',
            link: u.roles.includes('franchise') ? '/franchise/label' : '/producer/label',
          });
      }),
  );
  app.post(
    '/visit-requests/:id/done',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const v = await opts.franchise.setVisitStatus(req.params.id, 'done');
      if (!v) return reply.code(404).send({ error: 'not_found' });
      await log(req, 'visit_done', v.userId, { requestId: v.id, slot: v.slot });
      await opts.notify({
        userId: v.userId,
        type: 'label',
        title: 'Visite effectuée ✓',
        body: "La visite de l'agent BAZILA est validée. Dernière étape : la validation finale par l'équipe.",
        link: '/franchise/label',
      });
      return { id: v.id, status: v.status };
    },
  );

  // Demandes « Devenir Franchisé » (US-AUTH-006)
  app.get(
    '/franchise-requests',
    {
      preHandler: guard,
      schema: {
        querystring: z.object({
          status: z.enum(['pending', 'approved', 'rejected']).default('pending'),
        }),
      },
    },
    async (req) => {
      const list = await opts.sessions.listFranchiseRequests(req.query.status);
      const items = [];
      for (const f of list) {
        const u = await opts.users.findById(f.userId);
        if (u)
          items.push({
            id: f.id,
            status: f.status,
            message: f.message,
            createdAt: f.createdAt.toISOString(),
            decidedAt: f.decidedAt?.toISOString() ?? null,
            user: userSummary(u),
          });
      }
      return { items };
    },
  );
  const decideFranchise = async (
    req: Parameters<typeof getAuth>[0],
    reply: { code: (n: number) => { send: (b: unknown) => unknown } },
    id: string,
    status: 'approved' | 'rejected',
  ) => {
    const f = await opts.sessions.findFranchiseRequestById(id);
    if (!f) return reply.code(404).send({ error: 'not_found' });
    if (f.status !== 'pending') return reply.code(409).send({ error: 'not_pending' });
    await opts.sessions.decideFranchiseRequest(f.id, status, new Date());
    if (status === 'approved') await opts.users.addRole(f.userId, 'franchise');
    await log(req, status === 'approved' ? 'franchise_approved' : 'franchise_rejected', f.userId, {
      requestId: f.id,
    });
    await opts.notify({
      userId: f.userId,
      type: 'system',
      title:
        status === 'approved' ? 'Bienvenue chez les franchisés 🏪' : 'Demande de franchise refusée',
      body:
        status === 'approved'
          ? 'Votre demande « Devenir Franchisé » est approuvée. Basculez vers le profil Franchisé pour piloter votre kiosque.'
          : 'Votre demande « Devenir Franchisé » n’a pas été retenue pour le moment. Vous pouvez redemander plus tard.',
      link: '/role',
    });
    return { id: f.id, status };
  };
  app.post(
    '/franchise-requests/:id/approve',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => decideFranchise(req, reply, req.params.id, 'approved'),
  );
  app.post(
    '/franchise-requests/:id/reject',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => decideFranchise(req, reply, req.params.id, 'rejected'),
  );

  // ---- US-ADM-006 · Paramètres et prix du marché
  app.get('/settings', { preHandler: guard }, async () => ({
    current: await opts.settings.get(),
    overrides: await opts.admin.getSettings(),
  }));
  app.put(
    '/settings',
    { preHandler: guard, schema: { body: PlatformSettings.partial() } },
    async (req) => {
      const patch = Object.fromEntries(
        Object.entries(req.body).filter(([, v]) => v !== undefined),
      ) as Partial<PlatformSettings>;
      const current = await opts.settings.set(patch, getAuth(req).userId);
      await log(req, 'settings_updated', null, req.body);
      return { current };
    },
  );
  app.get('/market-prices', { preHandler: guard }, async () => ({
    items: (await opts.producer.listMarketPrices()).map((m) => ({
      ...m,
      updatedAt: m.updatedAt.toISOString(),
    })),
  }));
  app.put(
    '/market-prices',
    {
      preHandler: guard,
      schema: {
        body: z.object({
          productName: z.string().trim().min(2).max(60),
          category: ProductCategory,
          pricePerKg: z.number().int().positive().max(1_000_000),
          source: z.string().trim().min(2).max(80).default('Marché Sandaga, Dakar'),
        }),
      },
    },
    async (req) => {
      const row = await opts.admin.upsertMarketPrice(
        { ...req.body, searchName: normalize(req.body.productName) },
        getAuth(req).userId,
      );
      await log(req, 'market_price_set', null, {
        searchName: row.searchName,
        pricePerKg: row.pricePerKg,
      });
      return { ...row, updatedAt: row.updatedAt.toISOString() };
    },
  );
};
