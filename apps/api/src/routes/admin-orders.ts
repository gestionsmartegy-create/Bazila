import type { OrderStatus } from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getStaff, staffGuard } from '../auth/staff-guard.js';
import type { CartRepo } from '../cart/repo.js';
import { normalize } from '../catalog/repo.js';
import type { CashCommissionRecord, CashCommissionsRepo } from '../orders/commission-repo.js';
import type { OrderItemRecord, OrderRecord, OrdersRepo } from '../orders/repo.js';
import { paidAfterCancel, type OrderService } from '../orders/service.js';
import type { UserRecord, UsersRepo } from '../users/repo.js';

export interface AdminOrdersRoutesOptions {
  orders: OrdersRepo;
  commissions: CashCommissionsRepo;
  users: UsersRepo;
  cart: CartRepo;
  service: OrderService;
  jwtSecret: string;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Onglets de la liste (A04 · Commandes). */
export const ORDER_TABS = [
  'toutes',
  'a_payer',
  'en_cours',
  'en_retard',
  'terminees',
  'annulees',
  'litiges',
  'annulation_demandee',
  'a_rembourser',
] as const;
type Tab = (typeof ORDER_TABS)[number];

const IN_PROGRESS: OrderStatus[] = ['confirmed', 'preparing', 'in_transit', 'ready_for_pickup'];

/**
 * Retard d'une commande, ou null. Seuils : paiement non abouti après 30 min, préparation non
 * commencée après 24 h, livraison au-delà de 48 h après confirmation (promesse « 24–48h »),
 * colis non retiré 48 h après son arrivée au kiosque.
 */
export function lateReason(o: OrderRecord, readyAt: Date | null, now = Date.now()): string | null {
  const since = (d: Date | null) => (d ? now - d.getTime() : 0);
  if (o.status === 'pending_payment' && since(o.createdAt) > 30 * 60_000)
    return 'Paiement non abouti';
  if (o.status === 'confirmed' && since(o.confirmedAt) > DAY) return 'Préparation non commencée';
  if (
    (o.status === 'confirmed' || o.status === 'preparing' || o.status === 'in_transit') &&
    since(o.confirmedAt) > 2 * DAY
  )
    return o.mode === 'delivery' ? 'Livraison en retard' : 'Arrivée au kiosque en retard';
  if (o.status === 'ready_for_pickup' && since(readyAt) > 2 * DAY) return 'Non retirée au kiosque';
  return null;
}

const nameOf = (u: UserRecord | null | undefined) =>
  u ? [u.firstName, u.lastName].filter(Boolean).join(' ') || u.phone : '—';

/**
 * Commandes pour l'équipe (A04) : liste filtrable avec retards, avancement de chaque producteur,
 * et fiche détaillée (lignes, paiements, historique). Lecture seule.
 */
export const adminOrdersRoutes: FastifyPluginAsyncZod<AdminOrdersRoutesOptions> = async (
  app,
  opts,
) => {
  const g = staffGuard(opts.jwtSecret, opts.users, 'orders.view');
  const gManage = staffGuard(opts.jwtSecret, opts.users, 'orders.manage');

  const readyAtOf = async (o: OrderRecord) =>
    o.status === 'ready_for_pickup'
      ? ((await opts.orders.listEvents(o.id)).find((e) => e.status === 'ready_for_pickup')
          ?.createdAt ?? null)
      : null;

  const parts = (items: OrderItemRecord[], users: Map<string, UserRecord | null>) =>
    [...new Set(items.map((i) => i.producerId))].map((pid) => {
      const mine = items.filter((i) => i.producerId === pid);
      const u = users.get(pid);
      return {
        producerId: pid,
        name: nameOf(u),
        phone: u?.phone ?? null,
        status: mine[0]!.status,
        totalFcfa: mine.reduce((n, i) => n + i.lineTotalFcfa, 0),
      };
    });

  const loadUsers = async (ids: string[]) => {
    const unique = [...new Set(ids)];
    const found = await Promise.all(unique.map((id) => opts.users.findById(id)));
    return new Map(unique.map((id, i) => [id, found[i] ?? null]));
  };

  app.get(
    '/orders',
    {
      preHandler: g,
      schema: {
        querystring: z.object({
          tab: z.enum(ORDER_TABS).default('toutes'),
          mode: z.enum(['delivery', 'pickup']).optional(),
          period: z.enum(['jour', '7j', '30j', 'tout']).default('30j'),
          q: z.string().trim().max(60).optional(),
        }),
      },
    },
    async (req) => {
      const { tab, mode, period, q } = req.query;
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const since =
        period === 'jour'
          ? startOfDay.getTime()
          : period === '7j'
            ? Date.now() - 7 * DAY
            : period === '30j'
              ? Date.now() - 30 * DAY
              : 0;
      const all = (await opts.orders.listAll()).filter(
        (o) => o.createdAt.getTime() >= since && (!mode || o.mode === mode),
      );
      const items = await opts.orders.listItemsForOrders(all.map((o) => o.id));
      const itemsOf = new Map<string, OrderItemRecord[]>();
      for (const i of items) itemsOf.set(i.orderId, [...(itemsOf.get(i.orderId) ?? []), i]);
      const users = await loadUsers([
        ...all.map((o) => o.buyerId),
        ...items.map((i) => i.producerId),
      ]);
      const late = new Map<string, string | null>();
      for (const o of all) late.set(o.id, lateReason(o, await readyAtOf(o)));

      const inTab = (o: OrderRecord, t: Tab) => {
        switch (t) {
          case 'toutes':
            return true;
          case 'a_payer':
            return o.status === 'pending_payment';
          case 'en_cours':
            return IN_PROGRESS.includes(o.status);
          case 'en_retard':
            return late.get(o.id) !== null;
          case 'terminees':
            return o.status === 'delivered' || o.status === 'picked_up';
          case 'annulees':
            return o.status === 'cancelled';
          case 'litiges':
            return o.status === 'disputed';
          case 'annulation_demandee':
            return o.cancelRequestedAt !== null && o.status !== 'cancelled';
          case 'a_rembourser':
            return o.refundStatus === 'to_refund';
        }
      };
      const nq = q ? normalize(q) : '';
      const digits = q?.replace(/\D/g, '') ?? '';
      const matches = (o: OrderRecord) => {
        if (!q) return true;
        const buyer = users.get(o.buyerId);
        const producers = (itemsOf.get(o.id) ?? []).map((i) => nameOf(users.get(i.producerId)));
        return (
          normalize(`${o.reference} ${nameOf(buyer)} ${producers.join(' ')}`).includes(nq) ||
          (digits.length >= 4 && (buyer?.phone ?? '').replace(/\D/g, '').includes(digits))
        );
      };
      const list = all.filter((o) => inTab(o, tab) && matches(o));
      const today = all.filter((o) => o.createdAt >= startOfDay);
      const paid = (o: OrderRecord) => o.status !== 'pending_payment' && o.status !== 'cancelled';
      return {
        items: list.slice(0, 300).map((o) => {
          const its = itemsOf.get(o.id) ?? [];
          return {
            id: o.id,
            reference: o.reference,
            status: o.status,
            mode: o.mode,
            paymentMethod: o.paymentMethod,
            totalFcfa: o.totalFcfa,
            itemCount: o.itemCount,
            buyer: { id: o.buyerId, name: nameOf(users.get(o.buyerId)) },
            producers: parts(its, users),
            late: late.get(o.id) ?? null,
            cancelRequested: o.cancelRequestedAt !== null && o.status !== 'cancelled',
            refundStatus: o.refundStatus,
            createdAt: o.createdAt.toISOString(),
            confirmedAt: o.confirmedAt?.toISOString() ?? null,
          };
        }),
        total: list.length,
        counts: Object.fromEntries(
          ORDER_TABS.map((t) => [t, all.filter((o) => inTab(o, t) && matches(o)).length]),
        ) as Record<Tab, number>,
        kpis: {
          ordersToday: today.filter(paid).length,
          revenueTodayFcfa: today.filter(paid).reduce((n, o) => n + o.totalFcfa, 0),
          inProgress: all.filter((o) => IN_PROGRESS.includes(o.status)).length,
          late: [...late.values()].filter(Boolean).length,
        },
      };
    },
  );

  app.get(
    '/orders/:id',
    { preHandler: g, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const o = await opts.orders.findById(req.params.id);
      if (!o) return reply.code(404).send({ error: 'not_found' });
      const [items, events, payments, kiosk] = await Promise.all([
        opts.orders.listItems(o.id),
        opts.orders.listEvents(o.id),
        opts.orders.listPayments(o.id),
        o.kioskId ? opts.cart.findKiosk(o.kioskId) : null,
      ]);
      const users = await loadUsers([o.buyerId, ...items.map((i) => i.producerId)]);
      const buyer = users.get(o.buyerId);
      const readyAt = events.find((e) => e.status === 'ready_for_pickup')?.createdAt ?? null;
      return {
        id: o.id,
        reference: o.reference,
        status: o.status,
        mode: o.mode,
        paymentMethod: o.paymentMethod,
        subtotalFcfa: o.subtotalFcfa,
        deliveryFeeFcfa: o.deliveryFeeFcfa,
        deliveryZone: o.deliveryZone,
        deliveryFeeToAgree: o.deliveryFeeToAgree,
        totalFcfa: o.totalFcfa,
        commissionFcfa: o.commissionFcfa,
        late: lateReason(o, readyAt),
        /** Annulée avant paiement mais un paiement a abouti : à réactiver. */
        paidAfterCancel: paidAfterCancel(o) && payments.some((p) => p.status === 'succeeded'),
        cancelRequest:
          o.cancelRequestedAt && o.status !== 'cancelled'
            ? { at: o.cancelRequestedAt.toISOString(), reason: o.cancelReason }
            : null,
        refund: {
          status: o.refundStatus,
          at: o.refundedAt?.toISOString() ?? null,
          ref: o.refundRef,
        },
        buyer: { id: o.buyerId, name: nameOf(buyer), phone: buyer?.phone ?? null },
        address: o.addressLine
          ? { line: o.addressLine, landmark: o.addressLandmark, contactPhone: o.contactPhone }
          : null,
        kiosk: kiosk ? { name: kiosk.name, address: kiosk.address } : null,
        agent: o.agentName ? { name: o.agentName, phone: o.agentPhone } : null,
        etaLabel: o.etaLabel,
        producers: parts(items, users),
        items: items.map((i) => ({
          id: i.id,
          producerId: i.producerId,
          productName: i.productName,
          qtyKg: i.qtyKg,
          unitPricePerKg: i.unitPricePerKg,
          lineTotalFcfa: i.lineTotalFcfa,
          status: i.status,
        })),
        payments: payments.map((p) => ({
          id: p.id,
          provider: p.provider,
          status: p.status,
          amountFcfa: p.amountFcfa,
          providerRef: p.providerRef,
          at: p.createdAt.toISOString(),
        })),
        events: events.map((e) => ({
          status: e.status,
          note: e.note,
          at: e.createdAt.toISOString(),
        })),
        createdAt: o.createdAt.toISOString(),
        confirmedAt: o.confirmedAt?.toISOString() ?? null,
        deliveredAt: o.deliveredAt?.toISOString() ?? null,
        cancelledAt: o.cancelledAt?.toISOString() ?? null,
      };
    },
  );

  app.post(
    '/orders/:id/reactivate',
    { preHandler: gManage, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const r = await opts.service.reactivatePaid(req.params.id, getStaff(req).user.id);
      if (r === 'not_found') return reply.code(404).send({ error: r });
      if (r === 'bad_transition') return reply.code(409).send({ error: r });
      return { id: r.id, status: r.status };
    },
  );

  app.post(
    '/orders/:id/cancel-decision',
    {
      preHandler: gManage,
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({
          approve: z.boolean(),
          note: z.string().trim().max(300).optional(),
        }),
      },
    },
    async (req, reply) => {
      const r = await opts.service.decideCancel(
        req.params.id,
        getStaff(req).user.id,
        req.body.approve,
        req.body.note || null,
      );
      if (r === 'not_found') return reply.code(404).send({ error: r });
      if (typeof r === 'string') return reply.code(409).send({ error: r });
      return { id: r.id, status: r.status, refundStatus: r.refundStatus };
    },
  );
  app.post(
    '/orders/:id/refunded',
    {
      preHandler: gManage,
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({ ref: z.string().trim().min(3).max(80) }),
      },
    },
    async (req, reply) => {
      const r = await opts.service.markRefunded(req.params.id, req.body.ref);
      if (r === 'not_found') return reply.code(404).send({ error: r });
      if (r === 'bad_transition') return reply.code(409).send({ error: r });
      return { id: r.id, refundStatus: r.refundStatus };
    },
  );

  // ---- Paiement à la livraison : commissions réglées par les producteurs, réclamations, remboursements
  const commissionDto = async (c: CashCommissionRecord) => {
    const [o, p] = await Promise.all([
      opts.orders.findById(c.orderId),
      opts.users.findById(c.producerId),
    ]);
    return {
      id: c.id,
      orderId: c.orderId,
      reference: o?.reference ?? '—',
      orderStatus: o?.status ?? null,
      buyerConfirmedAt: o?.buyerConfirmedAt?.toISOString() ?? null,
      producer: { id: c.producerId, name: nameOf(p), phone: p?.phone ?? null },
      amountFcfa: c.amountFcfa,
      status: c.status,
      dueBy: c.dueBy.toISOString(),
      paidAt: c.paidAt?.toISOString() ?? null,
      paidVia: c.paidVia,
      claimReason: c.claimReason,
      claimedAt: c.claimedAt?.toISOString() ?? null,
      decisionNote: c.decisionNote,
      refundRef: c.refundRef,
      refundedAt: c.refundedAt?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
    };
  };
  const COMMISSION_TABS = {
    reclamations: ['claimed'],
    a_rembourser: ['to_refund'],
    en_attente: ['due'],
    reglees: ['paid'],
    toutes: undefined,
  } as const;
  app.get(
    '/cash-commissions',
    {
      preHandler: g,
      schema: {
        querystring: z.object({
          tab: z
            .enum(Object.keys(COMMISSION_TABS) as [keyof typeof COMMISSION_TABS])
            .default('reclamations'),
        }),
      },
    },
    async (req) => {
      const all = await opts.commissions.listAll();
      const statuses: readonly string[] | undefined = COMMISSION_TABS[req.query.tab];
      const list = statuses ? all.filter((c) => statuses.includes(c.status)) : all;
      const sum = (s: string) =>
        all.filter((c) => c.status === s).reduce((n, c) => n + c.amountFcfa, 0);
      return {
        items: await Promise.all(list.slice(0, 200).map(commissionDto)),
        counts: Object.fromEntries(
          Object.entries(COMMISSION_TABS).map(([k, v]) => [
            k,
            v ? all.filter((c) => (v as readonly string[]).includes(c.status)).length : all.length,
          ]),
        ),
        totals: { paidFcfa: sum('paid'), toRefundFcfa: sum('to_refund') },
      };
    },
  );
  app.post(
    '/cash-commissions/:id/decision',
    {
      preHandler: gManage,
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({ approve: z.boolean(), note: z.string().trim().max(300).optional() }),
      },
    },
    async (req, reply) => {
      const r = await opts.service.decideCommissionClaim(
        req.params.id,
        getStaff(req).user.id,
        req.body.approve,
        req.body.note || null,
      );
      if (r === 'not_found') return reply.code(404).send({ error: r });
      if (r === 'bad_transition') return reply.code(409).send({ error: r });
      return commissionDto(r);
    },
  );
  app.post(
    '/cash-commissions/:id/refunded',
    {
      preHandler: gManage,
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({ ref: z.string().trim().min(3).max(80) }),
      },
    },
    async (req, reply) => {
      const r = await opts.service.markCommissionRefunded(req.params.id, req.body.ref);
      if (r === 'not_found') return reply.code(404).send({ error: r });
      if (r === 'bad_transition') return reply.code(409).send({ error: r });
      return commissionDto(r);
    },
  );
};
