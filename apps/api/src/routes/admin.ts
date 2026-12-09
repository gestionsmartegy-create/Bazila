import {
  PlatformSettingsPatch,
  ProductCategory,
  maskPhone,
  staffRoleOf,
  type PlatformSettings,
} from '@bazila/shared';
import { KYC_REASON_LABEL, KYC_REJECT_REASONS } from '../kyc/reasons.js';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAuth } from '../auth/guards.js';
import { getStaff, staffGuard } from '../auth/staff-guard.js';
import type { SessionStore } from '../auth/session-store.js';
import { normalize } from '../catalog/repo.js';
import type { AdminRepo } from '../admin/repo.js';
import { kycRisk, pendingFirstApproval } from '../admin/kyc-risk.js';
import type { SettingsService } from '../admin/settings.js';
import type { Notifier } from '../notifications/repo.js';
import type { OffersRepo } from '../offers/repo.js';
import type { ProducerRepo } from '../producer/repo.js';
import { RELEASED } from '../revenue/repo.js';
import type { ObjectStorage } from '../storage/s3.js';
import type { KycDocument, UserRecord, UsersRepo } from '../users/repo.js';

export interface AdminRoutesOptions {
  admin: AdminRepo;
  franchise: import('../franchise/repo.js').FranchiseRepo;
  users: UsersRepo;
  sessions: SessionStore;
  producer: ProducerRepo;
  offers: OffersRepo;
  orders: import('../orders/repo.js').OrdersRepo;
  disputes: import('../disputes/repo.js').DisputesRepo;
  withdrawals?: import('../revenue/repo.js').WithdrawalsRepo;
  /** Adresses de livraison (fiche confidentielle, Super Admin). */
  cart?: import('../cart/repo.js').CartRepo;
  settings: SettingsService;
  storage: ObjectStorage | null;
  notify: Notifier;
  jwtSecret: string;
}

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
  // Chaque route exige la permission précise de la matrice (API-WEB-002), relue en base.
  const g = (p: Parameters<typeof staffGuard>[2]) => staffGuard(opts.jwtSecret, opts.users, p);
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
  app.get('/dashboard', { preHandler: g('dashboard.view') }, async () => {
    const all = await opts.users.listAll();
    const pendingKyc = all.filter((u) => u.kycStatus === 'pending');
    const pendingFranchise = await opts.sessions.listFranchiseRequests('pending');
    const pendingVisits = await opts.franchise.listPendingVisitRequests();
    const monthAgo = Date.now() - 30 * 86_400_000;
    const nameOf = (id: string) => all.find((u) => u.id === id);
    // Volumes (US-ADM-001) : commandes confirmées et au-delà, hors annulées / en attente de paiement
    const orders = (await opts.orders.listAll({ unlimited: true })).filter(
      (o) => o.status !== 'cancelled' && o.status !== 'pending_payment',
    );
    const now = Date.now();
    const thisMonth = orders.filter((o) => o.createdAt.getTime() > monthAgo);
    const prevMonth = orders.filter(
      (o) => o.createdAt.getTime() <= monthAgo && o.createdAt.getTime() > now - 60 * 86_400_000,
    );
    const openDisputes = (await opts.disputes.list()).filter((d) => d.status !== 'resolved');
    const resolvedMonth = (await opts.disputes.list('resolved')).filter(
      (d) => (d.resolvedAt?.getTime() ?? 0) > monthAgo,
    ).length;
    return {
      computedAt: new Date().toISOString(),
      gmvMonthFcfa: thisMonth.reduce((n, o) => n + o.totalFcfa, 0),
      commissionMonthFcfa: thisMonth.reduce((n, o) => n + o.commissionFcfa, 0),
      transactionsChangePct: prevMonth.length
        ? Math.round(((thisMonth.length - prevMonth.length) / prevMonth.length) * 100)
        : null,
      disputesResolvedMonth: resolvedMonth,
      counts: {
        producers: all.filter((u) => u.roles.includes('producteur')).length,
        producersNewMonth: all.filter(
          (u) => u.roles.includes('producteur') && u.createdAt.getTime() > monthAgo,
        ).length,
        buyers: all.filter((u) => u.roles.includes('acheteur')).length,
        transactions: thisMonth.length,
        kiosks: await opts.admin.countKiosks(),
        disputes: openDisputes.length,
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

  // ---- US-ADM-002 · Analyses par période et région
  app.get(
    '/analytics',
    {
      preHandler: g('dashboard.view'),
      schema: { querystring: z.object({ period: z.enum(['7d', '30d', '1y']).default('30d') }) },
    },
    async (req) => {
      const days = req.query.period === '7d' ? 7 : req.query.period === '30d' ? 30 : 365;
      const now = new Date();
      const from = new Date(now.getTime() - days * 86_400_000);
      const prevFrom = new Date(from.getTime() - days * 86_400_000);
      const valid = (await opts.orders.listAll({ unlimited: true })).filter(
        (o) => o.status !== 'cancelled' && o.status !== 'pending_payment',
      );
      const inPeriod = valid.filter((o) => o.createdAt >= from);
      const inPrev = valid.filter((o) => o.createdAt >= prevFrom && o.createdAt < from);
      const gmv = (list: typeof valid) => list.reduce((n, o) => n + o.totalFcfa, 0);
      const pct = (cur: number, prev: number) =>
        prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null;
      const buckets: { label: string; gmvFcfa: number; orders: number }[] = [];
      if (days === 365) {
        for (let m = 11; m >= 0; m--) {
          const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
          const end = new Date(d.getFullYear(), d.getMonth() + 1, 1);
          const list = inPeriod.filter((o) => o.createdAt >= d && o.createdAt < end);
          buckets.push({
            label: d.toLocaleDateString('fr-FR', { month: 'short' }),
            gmvFcfa: gmv(list),
            orders: list.length,
          });
        }
      } else {
        for (let i = days - 1; i >= 0; i--) {
          const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
          const end = new Date(d.getTime() + 86_400_000);
          const list = inPeriod.filter((o) => o.createdAt >= d && o.createdAt < end);
          buckets.push({
            label: d.toLocaleDateString('fr-FR', {
              day: 'numeric',
              month: days === 7 ? 'short' : 'numeric',
            }),
            gmvFcfa: gmv(list),
            orders: list.length,
          });
        }
      }
      const all = await opts.users.listAll();
      const items: { orderId: string; producerId: string; lineTotalFcfa: number }[] = [];
      for (const o of inPeriod)
        for (const it of await opts.orders.listItems(o.id))
          items.push({ orderId: o.id, producerId: it.producerId, lineTotalFcfa: it.lineTotalFcfa });
      const prevItems: { producerId: string }[] = [];
      for (const o of inPrev)
        for (const it of await opts.orders.listItems(o.id))
          prevItems.push({ producerId: it.producerId });
      const activeProducers = new Set(items.map((i) => i.producerId)).size;
      const activeBuyers = new Set(inPeriod.map((o) => o.buyerId)).size;
      const disputesAll = await opts.disputes.list();
      const disputesPeriod = disputesAll.filter((d) => d.createdAt >= from).length;
      const disputesPrev = disputesAll.filter(
        (d) => d.createdAt >= prevFrom && d.createdAt < from,
      ).length;
      const rate = (n: number, total: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);
      const regionOf = (producerId: string) =>
        all.find((u) => u.id === producerId)?.region ?? 'autre';
      const regions = new Map<string, number>();
      for (const i of items)
        regions.set(
          regionOf(i.producerId),
          (regions.get(regionOf(i.producerId)) ?? 0) + i.lineTotalFcfa,
        );
      return {
        period: req.query.period,
        from: from.toISOString(),
        gmv: {
          totalFcfa: gmv(inPeriod),
          changePct: pct(gmv(inPeriod), gmv(inPrev)),
          series: buckets,
        },
        indicators: {
          activeProducers: {
            value: activeProducers,
            changePct: pct(activeProducers, new Set(prevItems.map((i) => i.producerId)).size),
          },
          activeBuyers: {
            value: activeBuyers,
            changePct: pct(activeBuyers, new Set(inPrev.map((o) => o.buyerId)).size),
          },
          kiosks: { value: await opts.admin.countKiosks(), changePct: null as number | null },
          disputeRatePct: {
            value: rate(disputesPeriod, inPeriod.length),
            changePct: pct(
              rate(disputesPeriod, inPeriod.length),
              rate(disputesPrev, inPrev.length),
            ),
          },
        },
        orders: inPeriod.length,
        topRegions: [...regions.entries()]
          .map(([region, amountFcfa]) => ({ region, amountFcfa }))
          .sort((a, b) => b.amountFcfa - a.amountFcfa)
          .slice(0, 6),
      };
    },
  );

  // ---- US-ADM-003 · Validation KYC
  app.get(
    '/kyc',
    {
      preHandler: g('kyc.view'),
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
    { preHandler: g('kyc.view'), schema: { params: z.object({ userId: z.string() }) } },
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
        reasons: KYC_REJECT_REASONS.map((r) => ({ code: r, label: KYC_REASON_LABEL[r] })),
      };
    },
  );
  app.get(
    '/kyc/:userId/documents/:docId',
    {
      preHandler: g('kyc.view'),
      schema: { params: z.object({ userId: z.string(), docId: z.string() }) },
    },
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
    { preHandler: g('kyc.decide'), schema: { params: z.object({ userId: z.string() }) } },
    async (req, reply) => {
      const u = await opts.users.findById(req.params.userId);
      if (!u) return reply.code(404).send({ error: 'not_found' });
      // Un dossier refusé ou « à compléter » repasse en attente seulement quand l'utilisateur renvoie
      // ses pièces : on ne valide jamais un dossier sans nouvelle soumission.
      if (u.kycStatus !== 'pending') return reply.code(409).send({ error: 'not_pending' });
      // API-WEB-005 · Second contrôle des dossiers à risque élevé, si activé (A16) : la première
      // validation est notée, un autre membre de l'équipe confirme. Appliqué ici pour que ni la
      // PWA ni l'administration web ne puissent le contourner.
      const history = await opts.admin.listAudit(u.id);
      const risk = kycRisk(u, await opts.users.listKycDocuments(u.id), history);
      const first = pendingFirstApproval(u, history);
      if ((await opts.settings.get()).kycDualControlHighRisk && risk.level === 'eleve') {
        if (!first) {
          await log(req, 'kyc_first_approval', u.id, { risk: risk.reasons });
          return reply.code(202).send({ ...userSummary(u), secondReview: true as const });
        }
        if (first.adminId === getAuth(req).userId)
          return reply.code(409).send({ error: 'same_approver' });
      }
      const updated = await opts.users.update(u.id, {
        kycStatus: 'approved',
        kycRejectionReason: null,
      });
      await log(req, 'kyc_approved', u.id, first ? { firstApprover: first.adminId } : undefined);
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
      preHandler: g('kyc.decide'),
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
        ? `${KYC_REASON_LABEL[req.body.reason]} — ${req.body.details}`
        : KYC_REASON_LABEL[req.body.reason];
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
      preHandler: g('users.view'),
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
    { preHandler: g('users.view'), schema: { params: z.object({ id: z.string() }) } },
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
      const viewer = getStaff(req).role;
      // Le support ne voit ni le numéro complet ni l'email ; le Super Admin voit la fiche complète.
      const summary = userSummary(u);
      if (viewer === 'super_admin') await log(req, 'user_confidential_viewed', u.id);
      return {
        viewerRole: viewer,
        confidential: viewer === 'super_admin' ? await confidentialOf(u, docs) : null,
        user: {
          ...summary,
          phone: viewer === 'support' ? maskPhone(u.phone) : u.phone,
          email: viewer === 'support' ? null : u.email,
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
        ...(await activityOf(u, products)),
        history: history.map(auditDto),
      };
    },
  );
  /**
   * Fiche confidentielle (Super Admin seulement) : coordonnées complètes, adresses, numéros de
   * versement, commandes récentes, litiges, pièces KYC et kiosque exploité. Chaque consultation
   * est tracée dans le journal d'audit.
   */
  const confidentialOf = async (u: UserRecord, docs: KycDocument[]) => {
    const isProducer = u.roles.includes('producteur');
    const [addresses, buyerOrders, sellerOrders, withdrawals, disputesAsProducer, kiosk] =
      await Promise.all([
        opts.cart ? opts.cart.listAddresses(u.id) : Promise.resolve([]),
        opts.orders.listForBuyer(u.id),
        isProducer ? opts.orders.listForProducer(u.id) : Promise.resolve([]),
        opts.withdrawals ? opts.withdrawals.list(u.id) : Promise.resolve([]),
        isProducer ? opts.disputes.listForProducer(u.id) : Promise.resolve([]),
        u.roles.includes('franchise') ? opts.franchise.kioskOf(u.id) : Promise.resolve(null),
      ]);
    const destinations = new Map<
      string,
      { kind: string; phone: string; count: number; lastAt: string }
    >();
    for (const w of withdrawals) {
      const k = `${w.destinationKind}:${w.destinationPhone}`;
      const d = destinations.get(k);
      if (d) d.count += 1;
      else
        destinations.set(k, {
          kind: w.destinationKind,
          phone: w.destinationPhone,
          count: 1,
          lastAt: w.createdAt.toISOString(),
        });
    }
    const orderRow = (o: (typeof buyerOrders)[number], side: 'achat' | 'vente') => ({
      id: o.id,
      reference: o.reference,
      side,
      totalFcfa: o.totalFcfa,
      status: o.status,
      createdAt: o.createdAt.toISOString(),
    });
    return {
      phone: u.phone,
      email: u.email,
      department: u.department,
      surfaceHa: u.surfaceDha === null ? null : u.surfaceDha / 10,
      profileVisibility: u.profileVisibility,
      locationSharing: u.locationSharing,
      deletionRequestedAt: u.deletionRequestedAt?.toISOString() ?? null,
      hasPin: Boolean(u.pinHash),
      addresses: addresses.map((a) => ({
        id: a.id,
        label: a.label,
        line: a.line,
        landmark: a.landmark,
        contactPhone: a.contactPhone,
        isDefault: a.isDefault,
      })),
      payoutDestinations: [...destinations.values()],
      recentOrders: [
        ...buyerOrders.map((o) => orderRow(o, 'achat')),
        ...sellerOrders.map((o) => orderRow(o, 'vente')),
      ]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 12),
      disputes: disputesAsProducer.slice(0, 10).map((d) => ({
        id: d.id,
        reference: `LIT-${String(d.number).padStart(3, '0')}`,
        type: d.type,
        status: d.status,
        refundFcfa: d.refundFcfa,
        createdAt: d.createdAt.toISOString(),
      })),
      kycDocuments: docs.map(kycDocDto),
      kiosk: kiosk ? { id: kiosk.id, name: kiosk.name, address: kiosk.address } : null,
    };
  };
  /** Fiche utilisateur : ce qu'il vend (prix, stock), ses ventes, son solde et ses retraits ; ses achats. */
  const SOLD = ['delivered', 'picked_up'];
  const activityOf = async (
    u: UserRecord,
    products: Awaited<ReturnType<ProducerRepo['listByProducer']>>,
  ) => {
    const isProducer = u.roles.includes('producteur');
    const [items, sellerOrders, buyerOrders, withdrawals, disputes] = await Promise.all([
      isProducer ? opts.orders.listItemsForProducer(u.id) : Promise.resolve([]),
      isProducer ? opts.orders.listForProducer(u.id) : Promise.resolve([]),
      opts.orders.listForBuyer(u.id),
      isProducer && opts.withdrawals ? opts.withdrawals.list(u.id) : Promise.resolve([]),
      isProducer ? opts.disputes.listForProducer(u.id) : Promise.resolve([]),
    ]);
    const byOrder = new Map(sellerOrders.map((o) => [o.id, o]));
    const sold = items.filter((i) => SOLD.includes(byOrder.get(i.orderId)?.status ?? ''));
    const byProduct = new Map<string, { kg: number; fcfa: number }>();
    for (const i of sold) {
      if (!i.productId) continue;
      const p = byProduct.get(i.productId) ?? { kg: 0, fcfa: 0 };
      p.kg += i.qtyKg;
      p.fcfa += i.lineTotalFcfa;
      byProduct.set(i.productId, p);
    }
    const earned = sold.reduce((n, i) => n + i.lineTotalFcfa - i.commissionFcfa, 0);
    const withdrawn = withdrawals
      .filter((w) => !RELEASED.includes(w.status))
      .reduce((n, w) => n + w.amountFcfa + w.feeFcfa, 0);
    const refunded = disputes
      .filter((d) => d.status === 'resolved')
      .reduce((n, d) => n + d.refundFcfa, 0);
    const soldOrders = new Set(sold.map((i) => i.orderId));
    const lastSale = [...soldOrders]
      .map((id) => byOrder.get(id)!)
      .map((o) => (o.deliveredAt ?? o.updatedAt).getTime())
      .sort((a, b) => b - a)[0];
    const bought = buyerOrders.filter((o) => SOLD.includes(o.status));
    return {
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        pricePerKg: p.pricePerKg,
        quantityKg: p.quantityKg,
        status: p.status,
        soldKg: Math.round(byProduct.get(p.id)?.kg ?? 0),
        soldFcfa: byProduct.get(p.id)?.fcfa ?? 0,
      })),
      activeProductsCount: products.filter((p) => p.status === 'active').length,
      sales: isProducer
        ? {
            orders: soldOrders.size,
            kg: Math.round(sold.reduce((n, i) => n + i.qtyKg, 0)),
            grossFcfa: sold.reduce((n, i) => n + i.lineTotalFcfa, 0),
            commissionFcfa: sold.reduce((n, i) => n + i.commissionFcfa, 0),
            netFcfa: earned,
            balanceFcfa: Math.max(0, earned - withdrawn - refunded),
            refundedFcfa: refunded,
            lastSaleAt: lastSale ? new Date(lastSale).toISOString() : null,
          }
        : null,
      withdrawals: withdrawals.slice(0, 10).map((w) => ({
        id: w.id,
        amountFcfa: w.amountFcfa,
        destinationKind: w.destinationKind,
        status: w.status,
        createdAt: w.createdAt.toISOString(),
      })),
      purchases: {
        orders: bought.length,
        totalFcfa: bought.reduce((n, o) => n + o.totalFcfa, 0),
        lastAt: bought[0] ? bought[0].createdAt.toISOString() : null,
      },
    };
  };
  const act = async (
    req: Parameters<typeof getAuth>[0],
    reply: { code: (n: number) => { send: (b: unknown) => unknown } },
    id: string,
    fn: (u: UserRecord) => Promise<unknown>,
  ) => {
    const u = await opts.users.findById(id);
    if (!u) return reply.code(404).send({ error: 'not_found' });
    if (u.id === getAuth(req).userId) return reply.code(409).send({ error: 'self' });
    // Un membre de l'équipe n'agit pas sur un compte plus élevé que le sien (ex. admin → Super Admin).
    const rank = { support: 1, admin: 2, super_admin: 3 } as const;
    const target = staffRoleOf(u.roles);
    if (target && rank[target] > rank[getStaff(req).role])
      return reply.code(403).send({ error: 'higher_role' });
    await fn(u);
    return userSummary((await opts.users.findById(id))!);
  };
  app.post(
    '/users/:id/suspend',
    {
      preHandler: g('users.manage'),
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
    { preHandler: g('users.manage'), schema: { params: z.object({ id: z.string() }) } },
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
  // Demande de suppression reçue hors de l'application (site bazila.sn, téléphone) : après vérification
  // d'identité, l'équipe ouvre le même délai de grâce que le parcours « Supprimer mon compte ».
  app.post(
    '/users/:id/request-deletion',
    {
      preHandler: g('users.manage'),
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({ ticket: z.string().trim().max(20).optional() }).optional(),
      },
    },
    async (req, reply) =>
      act(req, reply, req.params.id, async (u) => {
        await opts.users.update(u.id, { deletionRequestedAt: new Date() });
        for (const d of await opts.sessions.listRemembered(u.id))
          await opts.sessions.revokeRemembered(d.id, new Date());
        await log(req, 'user_deletion_requested', u.id, { ticket: req.body?.ticket ?? null });
      }),
  );
  app.post(
    '/users/:id/logout-all',
    { preHandler: g('users.manage'), schema: { params: z.object({ id: z.string() }) } },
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
      preHandler: g('users.manage'),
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
      preHandler: g('users.manage'),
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
    { preHandler: g('users.manage'), schema: { params: z.object({ id: z.string() }) } },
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
      preHandler: g('users.view'),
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
    { preHandler: g('users.manage'), schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => decideFranchise(req, reply, req.params.id, 'approved'),
  );
  app.post(
    '/franchise-requests/:id/reject',
    { preHandler: g('users.manage'), schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => decideFranchise(req, reply, req.params.id, 'rejected'),
  );

  // ---- US-ADM-006 · Paramètres et prix du marché
  app.get('/settings', { preHandler: g('settings.view') }, async () => ({
    current: await opts.settings.get(),
    overrides: await opts.admin.getSettings(),
  }));
  app.put(
    '/settings',
    { preHandler: g('settings.manage'), schema: { body: PlatformSettingsPatch } },
    async (req) => {
      const patch = Object.fromEntries(
        Object.entries(req.body).filter(([, v]) => v !== undefined),
      ) as Partial<PlatformSettings>;
      const current = await opts.settings.set(patch, getAuth(req).userId);
      await log(req, 'settings_updated', null, req.body);
      return { current };
    },
  );
  app.get('/market-prices', { preHandler: g('settings.view') }, async () => ({
    items: (await opts.producer.listMarketPrices()).map((m) => ({
      ...m,
      updatedAt: m.updatedAt.toISOString(),
    })),
  }));
  app.put(
    '/market-prices',
    {
      preHandler: g('settings.manage'),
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
