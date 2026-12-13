import { SenegalMobile } from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { SettingsService } from '../admin/settings.js';
import { accessGuard, getAuth } from '../auth/guards.js';
import { verifyPin } from '../auth/pin.js';
import type { Notifier } from '../notifications/repo.js';
import type { OrdersRepo } from '../orders/repo.js';
import type { PayoutProvider } from '../payments/payout.js';
import { prepaidOrders, producerSales } from '../revenue/cash.js';
import { RELEASED, type WithdrawalsRepo } from '../revenue/repo.js';
import type { SmsProvider } from '../sms/provider.js';
import type { UsersRepo } from '../users/repo.js';

export interface RevenueRoutesOptions {
  orders: OrdersRepo;
  withdrawals: WithdrawalsRepo;
  users: UsersRepo;
  settings: SettingsService;
  payout: PayoutProvider;
  notify: Notifier;
  sms: SmsProvider;
  jwtSecret: string;
  disputes?: import('../disputes/repo.js').DisputesRepo;
  /** Commissions espèces réglées par les producteurs (paiement à la livraison). */
  commissions?: import('../orders/commission-repo.js').CashCommissionsRepo;
}

const PENDING = ['confirmed', 'preparing', 'in_transit', 'ready_for_pickup'];
export const WITHDRAW_RULES = { step: 5_000, min: 5_000 } as const;

/** US-PROD-009 / 010 / 011 · Revenus nets de commission, séries mensuelles, transactions et retraits. */
export const revenueRoutes: FastifyPluginAsyncZod<RevenueRoutesOptions> = async (app, opts) => {
  const guard = accessGuard(opts.jwtSecret);
  const requireProducer = async (req: Parameters<typeof getAuth>[0]) => {
    const u = await opts.users.findById(getAuth(req).userId);
    return u?.roles.includes('producteur') ? u : null;
  };
  const buyerName = async (id: string) => {
    const u = await opts.users.findById(id);
    return [u?.firstName, u?.lastName].filter(Boolean).join(' ') || 'Acheteur';
  };

  const ledger = async (userId: string) => {
    const [items, orders, withdrawals] = await Promise.all([
      opts.orders.listItemsForProducer(userId),
      opts.orders.listForProducer(userId),
      opts.withdrawals.list(userId),
    ]);
    const byOrder = new Map(orders.map((o) => [o.id, o]));
    const net = (i: (typeof items)[number]) => i.lineTotalFcfa - i.commissionFcfa;
    const sales = producerSales(
      userId,
      items,
      byOrder,
      await prepaidOrders(opts.commissions, userId),
    );
    const sold = sales.sold;
    const pending = [
      // Chaque producteur est payé sur SA part : son avancement compte, pas celui de la commande
      ...items.filter((i) => PENDING.includes(i.status)),
      ...sales.cashAwaiting,
    ];
    const earned = sales.earned;
    const owed = sales.cashCollected;
    // Commission espèces déjà réglée par Wave / Orange Money : pas reprise sur le solde
    const prepaid = sales.commissionPrepaid;
    const withdrawn = withdrawals
      .filter((w) => !RELEASED.includes(w.status))
      .reduce((n, w) => n + w.amountFcfa + w.feeFcfa, 0);
    // US-ADM-004 : les remboursements décidés par l'Admin débitent le solde du producteur
    const refunded = opts.disputes
      ? (await opts.disputes.listForProducer(userId))
          .filter((d) => d.status === 'resolved')
          .reduce((n, d) => n + d.refundFcfa, 0)
      : 0;
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const dateOf = (i: (typeof items)[number]) =>
      i.fulfilledAt ??
      byOrder.get(i.orderId)?.deliveredAt ??
      byOrder.get(i.orderId)?.createdAt ??
      now;
    return {
      items,
      byOrder,
      withdrawals,
      net,
      sold,
      balance: Math.max(0, earned - owed + prepaid - withdrawn - refunded),
      cashCollected: owed,
      pending: pending.reduce((n, i) => n + net(i), 0),
      earned,
      month: sold.filter((i) => dateOf(i) >= monthStart).reduce((n, i) => n + net(i), 0),
      dateOf,
    };
  };

  // ---- Vue d'ensemble : hero, série 12 mois, dernières transactions
  app.get('/me/producer/revenue', { preHandler: guard }, async (req, reply) => {
    const u = await requireProducer(req);
    if (!u) return reply.code(403).send({ error: 'producer_only' });
    const L = await ledger(u.id);
    const now = new Date();
    const year = now.getFullYear();
    const months = Array.from({ length: 12 }, (_, m) => ({ month: m + 1, netFcfa: 0, count: 0 }));
    const last6 = Array.from({ length: 6 }, (_, k) => {
      const d = new Date(year, now.getMonth() - 5 + k, 1);
      return { year: d.getFullYear(), month: d.getMonth() + 1, netFcfa: 0, count: 0 };
    });
    let yearTotal = 0;
    let prevYearTotal = 0;
    for (const i of L.sold) {
      const d = L.dateOf(i);
      const n = L.net(i);
      if (d.getFullYear() === year) {
        yearTotal += n;
        months[d.getMonth()]!.netFcfa += n;
        months[d.getMonth()]!.count += 1;
      } else if (d.getFullYear() === year - 1) prevYearTotal += n;
      const slot = last6.find((s) => s.year === d.getFullYear() && s.month === d.getMonth() + 1);
      if (slot) {
        slot.netFcfa += n;
        slot.count += 1;
      }
    }
    const recent = [...L.sold]
      .sort((a, b) => L.dateOf(b).getTime() - L.dateOf(a).getTime())
      .slice(0, 10);
    const tx = [];
    for (const i of recent) {
      const o = L.byOrder.get(i.orderId)!;
      tx.push({
        id: i.id,
        orderId: o.id,
        reference: o.reference,
        productName: i.productName,
        category: i.category,
        qtyKg: i.qtyKg,
        buyer: await buyerName(o.buyerId),
        kiosk: o.mode === 'pickup',
        netFcfa: L.net(i),
        grossFcfa: i.lineTotalFcfa,
        at: L.dateOf(i).toISOString(),
      });
    }
    const s = await opts.settings.get();
    return {
      year,
      yearTotalFcfa: yearTotal,
      yearChangePct:
        prevYearTotal > 0 ? Math.round(((yearTotal - prevYearTotal) / prevYearTotal) * 100) : null,
      earnedTotalFcfa: L.earned,
      balanceFcfa: L.balance,
      cashCollectedFcfa: L.cashCollected,
      pendingFcfa: L.pending,
      monthFcfa: L.month,
      months,
      last6,
      recent: tx,
      commissionPercent: s.producerCommissionPercent,
      withdrawals: L.withdrawals.slice(0, 10).map((w) => ({
        id: w.id,
        amountFcfa: w.amountFcfa,
        feeFcfa: w.feeFcfa,
        destinationKind: w.destinationKind,
        destinationPhone: w.destinationPhone.replace(/(\+221\d{2})\d{5}(\d{2})/, '$1 ••• •• $2'),
        status: w.status,
        createdAt: w.createdAt.toISOString(),
        settledAt: w.settledAt?.toISOString() ?? null,
      })),
    };
  });

  // ---- Transactions filtrables (US-PROD-009)
  app.get(
    '/me/producer/revenue/transactions',
    {
      preHandler: guard,
      schema: {
        querystring: z.object({
          product: z.string().optional(),
          buyer: z.string().optional(),
          from: z.string().optional(),
          to: z.string().optional(),
          month: z.coerce.number().int().min(1).max(12).optional(),
        }),
      },
    },
    async (req, reply) => {
      const u = await requireProducer(req);
      if (!u) return reply.code(403).send({ error: 'producer_only' });
      const L = await ledger(u.id);
      const q = req.query;
      const from = q.from ? new Date(q.from) : null;
      const to = q.to ? new Date(q.to) : null;
      const out = [];
      for (const i of [...L.sold].sort((a, b) => L.dateOf(b).getTime() - L.dateOf(a).getTime())) {
        const o = L.byOrder.get(i.orderId)!;
        const d = L.dateOf(i);
        if (q.product && !i.productName.toLowerCase().includes(q.product.toLowerCase())) continue;
        if (q.month && d.getMonth() + 1 !== q.month) continue;
        if (from && d < from) continue;
        if (to && d > to) continue;
        const buyer = await buyerName(o.buyerId);
        if (q.buyer && !buyer.toLowerCase().includes(q.buyer.toLowerCase())) continue;
        out.push({
          id: i.id,
          orderId: o.id,
          reference: o.reference,
          productName: i.productName,
          category: i.category,
          qtyKg: i.qtyKg,
          buyer,
          kiosk: o.mode === 'pickup',
          netFcfa: L.net(i),
          grossFcfa: i.lineTotalFcfa,
          at: d.toISOString(),
        });
      }
      return { items: out, totalNetFcfa: out.reduce((n, t) => n + t.netFcfa, 0) };
    },
  );

  // ---- Retrait (US-PROD-011) : PIN obligatoire, plafond mensuel sans KYC, Wave au MVP
  app.get('/me/producer/withdrawals/options', { preHandler: guard }, async (req, reply) => {
    const u = await requireProducer(req);
    if (!u) return reply.code(403).send({ error: 'producer_only' });
    const L = await ledger(u.id);
    const s = await opts.settings.get();
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const withdrawnMonth = L.withdrawals
      .filter((w) => !RELEASED.includes(w.status) && w.createdAt >= monthStart)
      .reduce((n, w) => n + w.amountFcfa, 0);
    const kycApproved = u.kycStatus === 'approved';
    const capLeft = kycApproved
      ? null
      : Math.max(0, s.withdrawalCapWithoutKycFcfa - withdrawnMonth);
    return {
      balanceFcfa: L.balance,
      pendingFcfa: L.pending,
      monthFcfa: L.month,
      maxFcfa: capLeft === null ? L.balance : Math.min(L.balance, capLeft),
      step: WITHDRAW_RULES.step,
      feeLabel: 'Gratuit',
      feeFcfa: 0,
      kycApproved,
      capWithoutKycFcfa: s.withdrawalCapWithoutKycFcfa,
      destinations: [
        {
          kind: 'wave',
          phone: u.phone,
          masked: u.phone.replace(/(\+221\d{2})\d{5}(\d{2})/, '$1 ••• •• $2'),
          available: true,
        },
        { kind: 'orange_money', available: false },
        { kind: 'bank', available: false },
      ],
      hasPin: Boolean(u.pinHash),
    };
  });
  app.post(
    '/me/producer/withdrawals',
    {
      preHandler: guard,
      schema: {
        body: z.object({
          amountFcfa: z.number().int().positive(),
          pin: z.string().regex(/^\d{6}$/),
          destinationPhone: SenegalMobile.optional(),
        }),
      },
    },
    async (req, reply) => {
      const u = await requireProducer(req);
      if (!u) return reply.code(403).send({ error: 'producer_only' });
      if (!u.pinHash || !(await verifyPin(u.pinHash, req.body.pin)))
        return reply.code(403).send({ error: 'wrong_pin' });
      const L = await ledger(u.id);
      const s = await opts.settings.get();
      const amount = req.body.amountFcfa;
      if (amount < WITHDRAW_RULES.min || amount % WITHDRAW_RULES.step !== 0)
        return reply.code(400).send({ error: 'invalid_amount', step: WITHDRAW_RULES.step });
      if (amount > L.balance)
        return reply.code(400).send({ error: 'insufficient_balance', balanceFcfa: L.balance });
      if (u.kycStatus !== 'approved') {
        const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
        const withdrawnMonth = L.withdrawals
          .filter((w) => !RELEASED.includes(w.status) && w.createdAt >= monthStart)
          .reduce((n, w) => n + w.amountFcfa, 0);
        if (withdrawnMonth + amount > s.withdrawalCapWithoutKycFcfa)
          return reply.code(400).send({
            error: 'kyc_cap',
            capFcfa: s.withdrawalCapWithoutKycFcfa,
            leftFcfa: Math.max(0, s.withdrawalCapWithoutKycFcfa - withdrawnMonth),
          });
      }
      const phone = req.body.destinationPhone ?? u.phone;
      // API-WEB-007 : la demande attend la validation de l'équipe BAZILA ; rien ne part avant.
      const w = await opts.withdrawals.create({
        userId: u.id,
        amountFcfa: amount,
        feeFcfa: 0,
        destinationKind: 'wave',
        destinationPhone: phone,
        status: 'pending_review',
        providerRef: null,
      });
      await opts.notify({
        userId: u.id,
        type: 'payment',
        title: 'Demande de retrait reçue',
        body: `${amount.toLocaleString('fr-FR')} FCFA vers Wave ${phone.slice(-2).padStart(4, '•')}. L'équipe BAZILA la vérifie avant l'envoi.`,
        link: '/producer/revenue',
      });
      await opts.sms.send(
        u.phone,
        `BAZILA : demande de retrait de ${amount.toLocaleString('fr-FR')} FCFA reçue. Vous serez prévenu dès l'envoi.`,
      );
      const settled = w;
      return reply.code(201).send({
        id: settled.id,
        amountFcfa: settled.amountFcfa,
        status: settled.status,
        destinationPhone: phone.replace(/(\+221\d{2})\d{5}(\d{2})/, '$1 ••• •• $2'),
        balanceFcfa: Math.max(0, L.balance - amount),
      });
    },
  );
};
