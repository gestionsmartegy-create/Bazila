import { maskPhone, STAFF_ROLE_LABEL, type Role } from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  expectedDocs,
  kycRisk,
  pendingFirstApproval,
  type KycRiskLevel,
} from '../admin/kyc-risk.js';
import type { AdminRepo, AuditEntry } from '../admin/repo.js';
import type { SettingsService } from '../admin/settings.js';
import { getStaff, staffGuard } from '../auth/staff-guard.js';
import type { SessionStore } from '../auth/session-store.js';
import { normalize } from '../catalog/repo.js';
import type { DisputesRepo } from '../disputes/repo.js';
import type { Notifier } from '../notifications/repo.js';
import type { OrdersRepo } from '../orders/repo.js';
import type { SmsProvider } from '../sms/provider.js';
import type { UserRecord, UsersRepo } from '../users/repo.js';
import type { WithdrawalsRepo } from '../revenue/repo.js';
import type { KioskNetworkRepo } from '../network/repo.js';
import type { SupportRepo } from '../support/repo.js';

export interface AdminWebRoutesOptions {
  admin: AdminRepo;
  users: UsersRepo;
  sessions: SessionStore;
  orders: OrdersRepo;
  disputes: DisputesRepo;
  settings: SettingsService;
  notify: Notifier;
  withdrawals: WithdrawalsRepo;
  network: KioskNetworkRepo;
  support: SupportRepo;
  /** SMS de demande de complément KYC (US-WEB-004). */
  sms?: SmsProvider;
  jwtSecret: string;
}

const DAY = 86_400_000;
const URGENT_FCFA = 100_000;
const name = (u: UserRecord) => [u.firstName, u.lastName].filter(Boolean).join(' ') || u.phone;
/** Référence lisible d'un dossier KYC, stable : dérivée de l'identifiant du compte. */
const kycRef = (u: UserRecord) =>
  `KYC-${u.id
    .replace(/[^0-9a-f]/gi, '')
    .slice(-4)
    .toUpperCase()}`;
const PROFILE_ROLES: Role[] = ['producteur', 'acheteur', 'franchise'];
const profileOf = (u: UserRecord) =>
  u.roles.includes('franchise')
    ? 'franchise'
    : u.roles.includes('producteur')
      ? 'producteur'
      : 'acheteur';
const stateOf = (u: UserRecord) =>
  u.isSuspended ? 'suspendu' : u.kycStatus === 'pending' ? 'a_verifier' : 'actif';

/** Libellés des actions du journal d'audit, pour « Activité de la plateforme ». */
const ACTIVITY_LABEL: Record<string, string> = {
  kyc_approved: 'KYC validé',
  kyc_first_approval: 'KYC : première validation',
  kyc_rejected: 'KYC refusé',
  kyc_info_requested: 'KYC : complément demandé',
  user_suspended: 'Compte suspendu',
  user_reactivated: 'Compte réactivé',
  franchise_approved: 'Franchise approuvée',
  dispute_mediation: 'Médiation de litige',
  dispute_resolved: 'Litige résolu',
  dispute_info_requested: 'Litige : complément demandé',
  settings_updated: 'Paramètres modifiés',
  market_price_set: 'Prix du marché mis à jour',
  label_granted: 'Label BAZILA accordé',
  staff_login: 'Connexion à la console',
};

/**
 * Routes de l'administration web (apps/admin, M10) : profil de l'équipe, compteurs du menu,
 * vue d'ensemble, recherche, utilisateurs paginés, file KYC avec risque, historique des paramètres.
 * Chaque route exige une permission de la matrice `packages/shared/src/staff.ts`.
 */
export const adminWebRoutes: FastifyPluginAsyncZod<AdminWebRoutesOptions> = async (app, opts) => {
  const g = (p?: Parameters<typeof staffGuard>[2]) => staffGuard(opts.jwtSecret, opts.users, p);
  const log = (adminId: string, action: string, targetUserId: string | null, details?: unknown) =>
    opts.admin.log({
      adminId,
      action,
      targetUserId,
      details: details === undefined ? null : JSON.stringify(details),
    });

  /** Commandes qui comptent (confirmées et au-delà, hors annulées). */
  const countedOrders = async () =>
    (await opts.orders.listAll({ unlimited: true })).filter(
      (o) => o.status !== 'cancelled' && o.status !== 'pending_payment',
    );
  /** Retraits qui attendent une décision de l'équipe, et ceux qui exigent une attention particulière. */
  const payoutQueue = async () => {
    const threshold = (await opts.settings.get()).payoutDualApprovalThresholdFcfa;
    const all = await opts.withdrawals.listAll();
    const review = all.filter((w) => w.status === 'pending_review' || w.status === 'second_review');
    const unusual = review.filter(
      (w) =>
        w.amountFcfa > threshold ||
        !all.some(
          (x) => x.id !== w.id && x.status === 'done' && x.destinationPhone === w.destinationPhone,
        ),
    );
    return { review: review.length, unusual: unusual.length };
  };
  const riskOf = async (u: UserRecord) =>
    kycRisk(u, await opts.users.listKycDocuments(u.id), await opts.admin.listAudit(u.id));

  // ---- API-WEB-002 · Qui suis-je dans l'équipe : rôle et permissions (l'interface masque, l'API refuse)
  app.get('/me', { preHandler: g() }, async (req) => {
    const s = getStaff(req);
    return {
      userId: s.user.id,
      firstName: s.user.firstName,
      lastName: s.user.lastName,
      name: name(s.user),
      role: s.role,
      roleLabel: STAFF_ROLE_LABEL[s.role],
      permissions: s.permissions,
    };
  });

  // ---- API-WEB-015 · Compteurs du menu et alertes prioritaires
  app.get('/inbox', { preHandler: g() }, async () => {
    const all = await opts.users.listAll();
    const pendingKyc = all.filter((u) => u.kycStatus === 'pending');
    let highRisk = 0;
    for (const u of pendingKyc) if ((await riskOf(u)).level === 'eleve') highRisk++;
    const disputes = (await opts.disputes.list()).filter((d) => d.status !== 'resolved');
    const franchise = await opts.sessions.listFranchiseRequests('pending');
    const payouts = await payoutQueue();
    const orderActions = (await opts.orders.listAll()).filter(
      (o) => (o.cancelRequestedAt && o.status !== 'cancelled') || o.refundStatus === 'to_refund',
    );
    const alerts = [
      ...(orderActions.length
        ? [
            {
              kind: 'orders',
              label: `${orderActions.length} commande${orderActions.length > 1 ? 's' : ''} : annulation ou remboursement à traiter`,
              to: '/commandes',
            },
          ]
        : []),
      ...(payouts.unusual
        ? [
            {
              kind: 'payouts',
              label: `${payouts.unusual} paiement${payouts.unusual > 1 ? 's' : ''} demande${payouts.unusual > 1 ? 'nt' : ''} un contrôle`,
              to: '/paiements',
            },
          ]
        : []),
      ...(highRisk
        ? [
            {
              kind: 'kyc',
              label: `${highRisk} dossier${highRisk > 1 ? 's' : ''} KYC à risque élevé`,
              to: '/kyc?onglet=risque',
            },
          ]
        : []),
      ...(franchise.length
        ? [
            {
              kind: 'franchise',
              label: `${franchise.length} demande${franchise.length > 1 ? 's' : ''} « Devenir franchisé »`,
              to: '/utilisateurs?role=franchise',
            },
          ]
        : []),
      ...(disputes.length
        ? [
            {
              kind: 'disputes',
              label: `${disputes.length} litige${disputes.length > 1 ? 's' : ''} ouvert${disputes.length > 1 ? 's' : ''}`,
              to: '/litiges',
            },
          ]
        : []),
    ];
    return {
      counts: {
        kyc: pendingKyc.length,
        payouts: payouts.review,
        disputes: disputes.length,
        kiosks: (await opts.network.list()).filter(
          (k) => k.networkStatus === 'a_valider' || k.networkStatus === 'en_audit',
        ).length,
        support: (await opts.support.listTickets()).filter((t) => t.status !== 'resolu').length,
        security: (await opts.support.listRecoveries()).filter((r) => r.status === 'en_attente')
          .length,
        // Demandes d'annulation à trancher et remboursements à faire
        orders: orderActions.length,
      },
      alerts,
    };
  });

  // ---- API-WEB-004 · Vue d'ensemble (A01), cache serveur 5 min
  let overviewCache: { at: number; value: unknown } | null = null;
  app.get(
    '/overview',
    {
      preHandler: g('dashboard.view'),
      schema: { querystring: z.object({ refresh: z.enum(['1']).optional() }) },
    },
    async (req) => {
      if (!req.query.refresh && overviewCache && Date.now() - overviewCache.at < 5 * 60_000)
        return overviewCache.value;
      const now = Date.now();
      const all = await opts.users.listAll();
      const orders = await countedOrders();
      const month = orders.filter((o) => o.createdAt.getTime() > now - 30 * DAY);
      const prev = orders.filter(
        (o) => o.createdAt.getTime() <= now - 30 * DAY && o.createdAt.getTime() > now - 60 * DAY,
      );
      const gmv = (l: typeof orders) => l.reduce((n, o) => n + o.totalFcfa, 0);
      const delivered30 = orders.filter(
        (o) =>
          (o.status === 'delivered' || o.status === 'picked_up') &&
          (o.deliveredAt ?? o.updatedAt).getTime() > now - 30 * DAY,
      ).length;
      const pendingKyc = all.filter((u) => u.kycStatus === 'pending');
      const risks = new Map<string, { level: KycRiskLevel; reasons: string[] }>();
      for (const u of pendingKyc) risks.set(u.id, await riskOf(u));
      const highRisk = [...risks.values()].filter((r) => r.level === 'eleve').length;
      const openDisputes = (await opts.disputes.list()).filter((d) => d.status !== 'resolved');
      let urgentDisputes = 0;
      for (const d of openDisputes) {
        const o = await opts.orders.findById(d.orderId);
        if ((o?.totalFcfa ?? 0) > URGENT_FCFA || now - d.createdAt.getTime() > 2 * DAY)
          urgentDisputes++;
      }
      const franchise = await opts.sessions.listFranchiseRequests('pending');
      const payoutsQ = await payoutQueue();
      // Série 12 mois (mois calendaires, le dernier = le mois en cours)
      const series = [];
      const d0 = new Date();
      for (let i = 11; i >= 0; i--) {
        const start = new Date(d0.getFullYear(), d0.getMonth() - i, 1);
        const end = new Date(d0.getFullYear(), d0.getMonth() - i + 1, 1);
        series.push({
          label: start.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', ''),
          gmvFcfa: gmv(orders.filter((o) => o.createdAt >= start && o.createdAt < end)),
        });
      }
      const producers = all.filter((u) => u.roles.includes('producteur'));
      const activity = (await opts.admin.listRecentAudit(40))
        .filter((a) => ACTIVITY_LABEL[a.action])
        .slice(0, 6);
      const byId = new Map(all.map((u) => [u.id, u]));
      const value = {
        computedAt: new Date().toISOString(),
        kpis: {
          gmvMonthFcfa: gmv(month),
          gmvChangePct: gmv(prev)
            ? Math.round(((gmv(month) - gmv(prev)) / gmv(prev)) * 1000) / 10
            : null,
          activeProducers: producers.length,
          producersNewMonth: producers.filter((u) => u.createdAt.getTime() > now - 30 * DAY).length,
          deliveredOrders30d: delivered30,
          casesToHandle:
            pendingKyc.length + openDisputes.length + franchise.length + payoutsQ.review,
          urgentCases: highRisk + urgentDisputes,
        },
        series,
        watch: {
          unusualPayments: payoutsQ.unusual as number | null,
          highRiskKyc: highRisk,
          kiosksUnderStock: null as number | null, // arrive avec API-WEB-009
        },
        latestKyc: pendingKyc
          .sort(
            (a, b) =>
              (b.kycSubmittedAt ?? b.createdAt).getTime() -
              (a.kycSubmittedAt ?? a.createdAt).getTime(),
          )
          .slice(0, 3)
          .map((u) => ({
            userId: u.id,
            name: name(u),
            profile: profileOf(u),
            place: u.commune ?? u.region,
            risk: risks.get(u.id)!.level,
          })),
        activity: activity.map((a: AuditEntry) => {
          const target = a.targetUserId ? byId.get(a.targetUserId) : null;
          return {
            at: a.createdAt.toISOString(),
            label: ACTIVITY_LABEL[a.action]!,
            detail: target ? name(target) : byId.get(a.adminId) ? name(byId.get(a.adminId)!) : null,
          };
        }),
      };
      overviewCache = { at: Date.now(), value };
      return value;
    },
  );

  // ---- API-WEB-003 · Recherche globale (⌘K)
  app.get(
    '/search',
    {
      preHandler: g('users.view'),
      schema: { querystring: z.object({ q: z.string().trim().min(2).max(60) }) },
    },
    async (req) => {
      const s = getStaff(req);
      const q = normalize(req.query.q);
      const digits = req.query.q.replace(/\D/g, '');
      const all = await opts.users.listAll();
      const match = (u: UserRecord) =>
        normalize(name(u)).includes(q) ||
        (digits.length >= 4 && u.phone.replace(/\D/g, '').includes(digits));
      const users = all.filter(match).slice(0, 5);
      const phone = (p: string) => (s.role === 'support' ? maskPhone(p) : p);
      const canKyc = s.permissions.includes('kyc.view');
      const canDisputes = s.permissions.includes('disputes.manage');
      const ref = req.query.q.toUpperCase().replace(/\s+/g, '');
      const orders = (await opts.orders.listAll({ unlimited: true }))
        .filter((o) => o.reference.toUpperCase().includes(ref.replace(/^#/, '')))
        .slice(0, 5);
      const disputes = canDisputes
        ? (await opts.disputes.list())
            .filter(
              (d) =>
                `LIT-${String(d.number).padStart(3, '0')}`.includes(ref) ||
                orders.some((o) => o.id === d.orderId),
            )
            .slice(0, 5)
        : [];
      return {
        users: users.map((u) => ({
          id: u.id,
          name: name(u),
          phone: phone(u.phone),
          roles: u.roles,
        })),
        orders: orders.map((o) => ({
          id: o.id,
          reference: o.reference,
          totalFcfa: o.totalFcfa,
          status: o.status,
        })),
        kyc: canKyc
          ? all
              .filter((u) => u.kycStatus === 'pending' && (match(u) || kycRef(u).includes(ref)))
              .slice(0, 5)
              .map((u) => ({ userId: u.id, reference: kycRef(u), name: name(u) }))
          : [],
        disputes: disputes.map((d) => ({
          id: d.id,
          reference: `LIT-${String(d.number).padStart(3, '0')}`,
        })),
      };
    },
  );

  // ---- API-WEB-004 · Utilisateurs paginés (A02)
  app.get(
    '/users/page',
    {
      preHandler: g('users.view'),
      schema: {
        querystring: z.object({
          q: z.string().trim().max(60).optional(),
          role: z.enum(['producteur', 'acheteur', 'franchise', 'agent', 'staff']).optional(),
          state: z.enum(['actif', 'a_verifier', 'suspendu']).optional(),
          page: z.coerce.number().int().min(1).default(1),
          pageSize: z.coerce.number().int().min(5).max(100).default(20),
        }),
      },
    },
    async (req) => {
      const s = getStaff(req);
      const { q, role, state, page, pageSize } = req.query;
      const now = Date.now();
      const all = await opts.users.listAll();
      const orders = await opts.orders.listAll({ unlimited: true });
      const lastOrder = new Map<string, number>();
      for (const o of orders)
        lastOrder.set(o.buyerId, Math.max(lastOrder.get(o.buyerId) ?? 0, o.createdAt.getTime()));
      const lastActivity = (u: UserRecord) =>
        Math.max(u.createdAt.getTime(), u.kycSubmittedAt?.getTime() ?? 0, lastOrder.get(u.id) ?? 0);
      const nq = q ? normalize(q) : '';
      const digits = q?.replace(/\D/g, '') ?? '';
      const filtered = all
        .filter(
          (u) =>
            !q ||
            normalize(name(u)).includes(nq) ||
            u.id.startsWith(q) ||
            (digits.length >= 4 && u.phone.replace(/\D/g, '').includes(digits)),
        )
        .filter((u) =>
          !role
            ? true
            : role === 'staff'
              ? u.roles.some((r) => r === 'admin' || r === 'super_admin' || r === 'support')
              : u.roles.includes(role),
        )
        .filter((u) => !state || stateOf(u) === state)
        .sort((a, b) => lastActivity(b) - lastActivity(a));
      const active = (since: number, until = now) =>
        all.filter((u) => !u.isSuspended && lastActivity(u) > since && lastActivity(u) <= until)
          .length;
      const activeNow = active(now - 30 * DAY);
      const activePrev = active(now - 60 * DAY, now - 30 * DAY);
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      return {
        items: filtered.slice((page - 1) * pageSize, page * pageSize).map((u) => ({
          id: u.id,
          uid: u.id
            .replace(/[^0-9a-f]/gi, '')
            .slice(0, 6)
            .toUpperCase(),
          name: name(u),
          phone: s.role === 'support' ? maskPhone(u.phone) : u.phone,
          roles: u.roles.filter((r) => PROFILE_ROLES.includes(r) || r === 'agent'),
          staffRole:
            u.roles.find((r) => r === 'super_admin' || r === 'admin' || r === 'support') ?? null,
          zone: u.commune ?? u.region,
          state: stateOf(u),
          kycStatus: u.kycStatus,
          lastActivityAt: new Date(lastActivity(u)).toISOString(),
          avatarUrl: u.avatarKey ? `/v1/avatars/${u.id}` : null,
        })),
        total: filtered.length,
        page,
        pageSize,
        counts: {
          active: activeNow,
          activeChangePct: activePrev
            ? Math.round(((activeNow - activePrev) / activePrev) * 1000) / 10
            : null,
          newWeek: all.filter((u) => u.createdAt.getTime() > now - 7 * DAY).length,
          newToday: all.filter((u) => u.createdAt >= startOfDay).length,
          toReview: all.filter((u) => u.kycStatus === 'pending').length,
        },
      };
    },
  );

  // ---- API-WEB-005 · File KYC avec risque, onglets et compteurs par profil (A03)
  app.get(
    '/kyc-queue',
    {
      preHandler: g('kyc.view'),
      schema: {
        querystring: z.object({
          tab: z.enum(['tous', 'a_verifier', 'risque', 'valides']).default('a_verifier'),
          profile: z.enum(['producteur', 'acheteur', 'franchise']).optional(),
          q: z.string().trim().max(60).optional(),
        }),
      },
    },
    async (req) => {
      const { tab, profile, q } = req.query;
      const all = (await opts.users.listAll()).filter((u) => u.kycStatus !== 'none');
      const dual = (await opts.settings.get()).kycDualControlHighRisk;
      const rows = [];
      for (const u of all) {
        const docs = await opts.users.listKycDocuments(u.id);
        const history = await opts.admin.listAudit(u.id);
        const risk = kycRisk(u, docs, history);
        const first = u.kycStatus === 'pending' ? pendingFirstApproval(u, history) : null;
        rows.push({
          userId: u.id,
          reference: kycRef(u),
          name: name(u),
          place: u.commune ?? u.region,
          profile: profileOf(u),
          submittedAt: (u.kycSubmittedAt ?? u.createdAt).toISOString(),
          docsReceived: expectedDocs(u).filter((t) => docs.some((d) => d.type === t)).length,
          docsExpected: expectedDocs(u).length,
          risk: risk.level,
          riskReasons: risk.reasons,
          status:
            u.kycStatus === 'pending'
              ? first
                ? 'second_controle'
                : 'a_verifier'
              : u.kycStatus === 'approved'
                ? 'valide'
                : u.kycRejectionReason?.startsWith('Complément')
                  ? 'a_completer'
                  : 'refuse',
        });
      }
      const pending = rows.filter(
        (r) => r.status === 'a_verifier' || r.status === 'second_controle',
      );
      const nq = q ? normalize(q) : '';
      const items = rows
        .filter((r) =>
          tab === 'tous'
            ? true
            : tab === 'valides'
              ? r.status === 'valide'
              : tab === 'risque'
                ? r.risk === 'eleve' && pending.includes(r)
                : pending.includes(r),
        )
        .filter((r) => !profile || r.profile === profile)
        .filter(
          (r) => !q || normalize(r.name).includes(nq) || r.reference.includes(q.toUpperCase()),
        )
        .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
      return {
        items,
        dualControl: dual,
        counts: {
          all: pending.length,
          producteur: pending.filter((r) => r.profile === 'producteur').length,
          acheteur: pending.filter((r) => r.profile === 'acheteur').length,
          franchise: pending.filter((r) => r.profile === 'franchise').length,
          highRisk: pending.filter((r) => r.risk === 'eleve').length,
          validated: rows.filter((r) => r.status === 'valide').length,
        },
      };
    },
  );

  // Détail de revue d'un dossier : risque expliqué, pièces attendues, première validation éventuelle (A04)
  app.get(
    '/kyc/:userId/review',
    { preHandler: g('kyc.view'), schema: { params: z.object({ userId: z.string() }) } },
    async (req, reply) => {
      const u = await opts.users.findById(req.params.userId);
      if (!u) return reply.code(404).send({ error: 'not_found' });
      const history = await opts.admin.listAudit(u.id);
      const risk = kycRisk(u, await opts.users.listKycDocuments(u.id), history);
      const first = u.kycStatus === 'pending' ? pendingFirstApproval(u, history) : null;
      const firstBy = first ? await opts.users.findById(first.adminId) : null;
      return {
        reference: kycRef(u),
        profile: profileOf(u),
        risk,
        expectedDocs: expectedDocs(u),
        dualControl: (await opts.settings.get()).kycDualControlHighRisk && risk.level === 'eleve',
        firstApproval: first
          ? {
              adminId: first.adminId,
              name: firstBy ? name(firstBy) : '—',
              at: first.createdAt.toISOString(),
            }
          : null,
      };
    },
  );

  // ---- API-WEB-005 · Demander un complément : le dossier repasse à l'utilisateur avec la pièce attendue
  app.post(
    '/kyc/:userId/request-info',
    {
      preHandler: g('kyc.decide'),
      schema: {
        params: z.object({ userId: z.string() }),
        body: z.object({
          document: z.enum(['cni_front', 'cni_back', 'selfie', 'farm', 'display', 'autre']),
          message: z.string().trim().min(5).max(300),
        }),
      },
    },
    async (req, reply) => {
      const u = await opts.users.findById(req.params.userId);
      if (!u) return reply.code(404).send({ error: 'not_found' });
      if (u.kycStatus !== 'pending') return reply.code(409).send({ error: 'not_pending' });
      const label = {
        cni_front: 'CNI recto',
        cni_back: 'CNI verso',
        selfie: 'selfie',
        farm: "photo de l'exploitation",
        display: "photo de l'étalage",
        autre: 'pièce complémentaire',
      }[req.body.document];
      const reason = `Complément demandé (${label}) — ${req.body.message}`;
      await opts.users.update(u.id, { kycStatus: 'rejected', kycRejectionReason: reason });
      await log(getStaff(req).user.id, 'kyc_info_requested', u.id, req.body);
      await opts.notify({
        userId: u.id,
        type: 'kyc',
        title: 'Complément demandé pour votre dossier',
        body: `${req.body.message} Pièce attendue : ${label}.`,
        link: '/profile/kyc',
      });
      await opts.sms?.send(
        u.phone,
        `BAZILA : votre dossier d'identité est incomplet. Pièce attendue : ${label}. Ouvrez l'application, rubrique Profil > Vérification.`,
      );
      return { userId: u.id, status: 'a_completer' as const };
    },
  );

  // ---- API-WEB-014 · Historique des paramètres
  app.get(
    '/settings/history',
    {
      preHandler: g('settings.view'),
      schema: {
        querystring: z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) }),
      },
    },
    async (req) => {
      const rows = await opts.admin.listSettingsHistory(req.query.limit);
      const authors = new Map<string, string>();
      for (const r of rows)
        if (r.changedBy && !authors.has(r.changedBy)) {
          const u = await opts.users.findById(r.changedBy);
          authors.set(r.changedBy, u ? name(u) : '—');
        }
      return {
        items: rows.map((r) => ({
          key: r.key,
          oldValue: r.oldValue,
          newValue: r.newValue,
          changedBy: r.changedBy ? (authors.get(r.changedBy) ?? '—') : null,
          changedAt: r.changedAt.toISOString(),
        })),
      };
    },
  );
};
