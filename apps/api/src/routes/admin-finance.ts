import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AdminRepo } from '../admin/repo.js';
import type { SettingsService } from '../admin/settings.js';
import { getStaff, staffGuard } from '../auth/staff-guard.js';
import type { DisputesRepo } from '../disputes/repo.js';
import type { OrderItemRecord, OrderRecord, OrdersRepo, PaymentRecord } from '../orders/repo.js';
import { RELEASED, type WithdrawalsRepo } from '../revenue/repo.js';
import type { UserRecord, UsersRepo } from '../users/repo.js';

export interface AdminFinanceRoutesOptions {
  admin: AdminRepo;
  users: UsersRepo;
  orders: OrdersRepo;
  disputes: DisputesRepo;
  withdrawals: WithdrawalsRepo;
  settings: SettingsService;
  jwtSecret: string;
}

const DAY = 86_400_000;
const SOLD = ['delivered', 'picked_up'];
const CHANNELS = ['wave', 'orange_money', 'cash'] as const;
type Channel = (typeof CHANNELS)[number];
const LABEL: Record<Channel, string> = {
  wave: 'Wave',
  orange_money: 'Orange Money',
  cash: 'Espèces (agents et kiosques)',
};
const channelOf = (provider: string | undefined): Channel =>
  provider === 'orange_money' ? 'orange_money' : provider === 'cash' ? 'cash' : 'wave';
const PERIODS = { '7j': 7, '30j': 30, '90j': 90, '12m': 365 } as const;
const STATEMENT = 'finance_statement';
const name = (u: UserRecord | null | undefined) =>
  u ? [u.firstName, u.lastName].filter(Boolean).join(' ') || u.phone : '—';
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((n, x) => n + f(x), 0);

interface Snapshot {
  orders: OrderRecord[];
  items: Map<string, OrderItemRecord[]>;
  payments: Map<string, PaymentRecord[]>;
}

/**
 * Finance (formation et pilotage) : où est l'argent, combien BAZILA gagne, et est-ce que les
 * comptes Wave / Orange Money correspondent à ce que la plateforme a enregistré.
 *
 * Identité de trésorerie, vérifiée à chaque calcul :
 *   fonds détenus = encaissé − versé − remboursé
 *                 = dû aux producteurs + commissions BAZILA + frais de livraison + payé non livré.
 * Un relevé déclaré (solde lu sur le compte Wave ou Orange Money) est comparé au solde attendu :
 * la différence est l'écart à expliquer. Les relevés sont inscrits au registre d'audit (non modifiable).
 */
export const adminFinanceRoutes: FastifyPluginAsyncZod<AdminFinanceRoutesOptions> = async (
  app,
  opts,
) => {
  const g = (p: Parameters<typeof staffGuard>[2]) => staffGuard(opts.jwtSecret, opts.users, p);
  let cache: { at: number; snap: Snapshot } | null = null;

  const snapshot = async (fresh: boolean): Promise<Snapshot> => {
    if (!fresh && cache && Date.now() - cache.at < 60_000) return cache.snap;
    const all = await opts.orders.listEverything();
    const orders = all.orders;
    const items = new Map<string, OrderItemRecord[]>();
    const payments = new Map<string, PaymentRecord[]>();
    for (const i of all.items) items.set(i.orderId, [...(items.get(i.orderId) ?? []), i]);
    for (const p of all.payments) payments.set(p.orderId, [...(payments.get(p.orderId) ?? []), p]);
    const snap = { orders, items, payments };
    cache = { at: Date.now(), snap };
    return snap;
  };

  const statements = async () => {
    const audit = await opts.admin.listRecentAudit(5000);
    const out = [];
    for (const e of audit.filter((a) => a.action === STATEMENT)) {
      const d = JSON.parse(e.details ?? '{}') as {
        provider?: Channel;
        balanceFcfa?: number;
        asOf?: string;
        note?: string | null;
      };
      if (!d.provider || typeof d.balanceFcfa !== 'number') continue;
      out.push({
        id: e.id,
        provider: d.provider,
        label: LABEL[d.provider] ?? d.provider,
        balanceFcfa: d.balanceFcfa,
        asOf: d.asOf ?? e.createdAt.toISOString().slice(0, 10),
        note: d.note ?? null,
        by: name(await opts.users.findById(e.adminId)),
        at: e.createdAt.toISOString(),
      });
    }
    return out; // les plus récents d'abord (ordre du registre)
  };

  app.get(
    '/finance',
    {
      preHandler: g('reports.view'),
      schema: {
        querystring: z.object({
          period: z.enum(['7j', '30j', '90j', '12m']).default('30j'),
          refresh: z.literal('1').optional(),
        }),
      },
    },
    async (req) => {
      const { period } = req.query;
      const { orders, items, payments } = await snapshot(req.query.refresh === '1');
      const settings = await opts.settings.get();
      const now = Date.now();
      const days = PERIODS[period];
      const from = now - days * DAY;
      const prevFrom = from - days * DAY;
      const soldAt = (o: OrderRecord) => (o.deliveredAt ?? o.updatedAt).getTime();
      const sold = orders.filter((o) => SOLD.includes(o.status));
      const inPeriod = sold.filter((o) => soldAt(o) >= from);
      const inPrev = sold.filter((o) => soldAt(o) >= prevFrom && soldAt(o) < from);
      const payChannel = (o: OrderRecord) => {
        const ps = payments.get(o.id) ?? [];
        return channelOf((ps.find((p) => p.status === 'succeeded') ?? ps.at(-1))?.provider);
      };
      const collectedOn = (o: OrderRecord) =>
        sum(
          (payments.get(o.id) ?? []).filter(
            (p) => p.status === 'succeeded' || (p.provider === 'cash' && SOLD.includes(o.status)),
          ),
          (p) => p.amountFcfa,
        );

      // ---- Comptes : encaissé − versé − remboursé, par canal
      const withdrawals = await opts.withdrawals.listAll({ unlimited: true });
      const out = withdrawals.filter((w) => w.status === 'pending' || w.status === 'done');
      const disputes = await opts.disputes.list('resolved');
      const byOrder = new Map(orders.map((o) => [o.id, o]));
      const refundsBy = (c: Channel) =>
        sum(
          disputes.filter((d) => {
            const o = byOrder.get(d.orderId);
            return d.refundFcfa > 0 && o && payChannel(o) === c;
          }),
          (d) => d.refundFcfa,
        );
      const all = await statements();
      const accounts = CHANNELS.map((c) => {
        const collected = sum(
          orders.filter((o) => payChannel(o) === c),
          collectedOn,
        );
        const paidOut =
          c === 'cash'
            ? 0
            : sum(
                out.filter((w) => channelOf(w.destinationKind) === c),
                (w) => w.amountFcfa + w.feeFcfa,
              );
        const refunded = refundsBy(c);
        const expected = collected - paidOut - refunded;
        const st = all.find((s) => s.provider === c) ?? null;
        return {
          channel: c,
          label: LABEL[c],
          collectedFcfa: collected,
          paidOutFcfa: paidOut,
          refundedFcfa: refunded,
          expectedFcfa: expected,
          statement: st,
          gapFcfa: st ? st.balanceFcfa - expected : null,
        };
      });

      // ---- Ce que représentent les fonds détenus
      const earned = sum(sold, (o) =>
        sum(items.get(o.id) ?? [], (i) => i.lineTotalFcfa - i.commissionFcfa),
      );
      const commissionAll = sum(sold, (o) => o.commissionFcfa);
      const deliveryAll = sum(sold, (o) => o.deliveryFeeFcfa);
      const paidNotDelivered = sum(
        orders.filter((o) => !SOLD.includes(o.status) && o.status !== 'cancelled'),
        collectedOn,
      );
      const paidCancelled = sum(
        orders.filter((o) => o.status === 'cancelled'),
        collectedOn,
      );
      const paidOutAll = sum(out, (w) => w.amountFcfa + w.feeFcfa);
      const refundedAll = sum(disputes, (d) => d.refundFcfa);
      const held = sum(accounts, (a) => a.expectedFcfa);
      const dueToProducers = earned - paidOutAll - refundedAll;
      const awaiting = withdrawals.filter(
        (w) => !RELEASED.includes(w.status) && w.status !== 'done' && w.status !== 'pending',
      );

      // ---- Commission BAZILA sur la période
      const gmv = sum(inPeriod, (o) => o.subtotalFcfa);
      const commission = sum(inPeriod, (o) => o.commissionFcfa);
      const byChannel = CHANNELS.map((c) => {
        const os = inPeriod.filter((o) => payChannel(o) === c);
        return {
          channel: c,
          label: LABEL[c],
          orders: os.length,
          gmvFcfa: sum(os, (o) => o.subtotalFcfa),
          commissionFcfa: sum(os, (o) => o.commissionFcfa),
        };
      });
      const cat = new Map<string, { gmv: number; commission: number; kg: number }>();
      const prod = new Map<string, { gmv: number; commission: number; orders: Set<string> }>();
      for (const o of inPeriod)
        for (const i of items.get(o.id) ?? []) {
          const c = cat.get(i.category) ?? { gmv: 0, commission: 0, kg: 0 };
          c.gmv += i.lineTotalFcfa;
          c.commission += i.commissionFcfa;
          c.kg += i.qtyKg;
          cat.set(i.category, c);
          const p = prod.get(i.producerId) ?? { gmv: 0, commission: 0, orders: new Set() };
          p.gmv += i.lineTotalFcfa;
          p.commission += i.commissionFcfa;
          p.orders.add(o.id);
          prod.set(i.producerId, p);
        }
      const topProducers = await Promise.all(
        [...prod.entries()]
          .sort((a, b) => b[1].gmv - a[1].gmv)
          .slice(0, 8)
          .map(async ([id, p]) => ({
            id,
            name: name(await opts.users.findById(id)),
            orders: p.orders.size,
            gmvFcfa: p.gmv,
            commissionFcfa: p.commission,
          })),
      );

      // ---- 12 derniers mois
      const months: { month: string; gmvFcfa: number; commissionFcfa: number; orders: number }[] =
        [];
      const d0 = new Date(now);
      for (let k = 11; k >= 0; k--) {
        const m = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() - k, 1));
        const key = m.toISOString().slice(0, 7);
        const os = sold.filter((o) => new Date(soldAt(o)).toISOString().slice(0, 7) === key);
        months.push({
          month: key,
          gmvFcfa: sum(os, (o) => o.subtotalFcfa),
          commissionFcfa: sum(os, (o) => o.commissionFcfa),
          orders: os.length,
        });
      }

      // ---- Performance
      const created = orders.filter((o) => o.createdAt.getTime() >= from);
      const tries = created
        .flatMap((o) => payments.get(o.id) ?? [])
        .filter((p) => p.provider !== 'cash');
      const ok = tries.filter((p) => p.status === 'succeeded').length;
      const failed = tries.filter((p) => p.status === 'failed').length;
      const buyers = new Map<string, number>();
      for (const o of inPeriod) buyers.set(o.buyerId, (buyers.get(o.buyerId) ?? 0) + 1);
      const gmvPrev = sum(inPrev, (o) => o.subtotalFcfa);
      const deliveryHours = inPeriod
        .filter((o) => o.deliveredAt)
        .map((o) => (o.deliveredAt!.getTime() - o.createdAt.getTime()) / 3_600_000);

      return {
        period,
        asOf: new Date(now).toISOString(),
        commissionPercent: settings.producerCommissionPercent,
        accounts,
        holdings: {
          heldFcfa: held,
          dueToProducersFcfa: dueToProducers,
          commissionFcfa: commissionAll,
          deliveryFeesFcfa: deliveryAll,
          paidNotDeliveredFcfa: paidNotDelivered,
          paidCancelledFcfa: paidCancelled,
          unexplainedFcfa:
            held -
            (dueToProducers + commissionAll + deliveryAll + paidNotDelivered + paidCancelled),
          withdrawalsAwaitingFcfa: sum(awaiting, (w) => w.amountFcfa),
          withdrawalsAwaiting: awaiting.length,
        },
        commission: {
          orders: inPeriod.length,
          gmvFcfa: gmv,
          commissionFcfa: commission,
          effectivePercent: pct(commission, gmv),
          deliveryFeesFcfa: sum(inPeriod, (o) => o.deliveryFeeFcfa),
          byChannel,
          byCategory: [...cat.entries()]
            .map(([category, c]) => ({
              category,
              kg: c.kg,
              gmvFcfa: c.gmv,
              commissionFcfa: c.commission,
            }))
            .sort((a, b) => b.gmvFcfa - a.gmvFcfa),
          topProducers,
        },
        monthly: months,
        performance: {
          orders: inPeriod.length,
          averageBasketFcfa: inPeriod.length ? Math.round(gmv / inPeriod.length) : 0,
          gmvPreviousFcfa: gmvPrev,
          growthPercent: gmvPrev ? pct(gmv - gmvPrev, gmvPrev) : null,
          paymentSuccessPercent: pct(ok, ok + failed),
          failedPayments: failed,
          activeSellers: prod.size,
          buyers: buyers.size,
          repeatBuyersPercent: pct([...buyers.values()].filter((n) => n > 1).length, buyers.size),
          averageDeliveryHours: deliveryHours.length
            ? Math.round(sum(deliveryHours, (h) => h) / deliveryHours.length)
            : null,
        },
        statements: all.slice(0, 20),
      };
    },
  );

  /** Relevé déclaré : le solde lu sur le compte Wave / Orange Money à une date, pour le rapprochement. */
  app.post(
    '/finance/statements',
    {
      preHandler: g('payouts.approve'),
      schema: {
        body: z.object({
          provider: z.enum(['wave', 'orange_money', 'cash']),
          balanceFcfa: z.number().int().min(0).max(10_000_000_000),
          asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          note: z.string().trim().max(300).optional(),
        }),
      },
    },
    async (req, reply) => {
      const staff = getStaff(req);
      await opts.admin.log({
        adminId: staff.user.id,
        action: STATEMENT,
        targetUserId: null,
        details: JSON.stringify(req.body),
      });
      return reply.code(201).send({ ok: true });
    },
  );
};
