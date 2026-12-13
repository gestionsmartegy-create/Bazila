import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AdminRepo } from '../admin/repo.js';
import type { SettingsService } from '../admin/settings.js';
import { getStaff, staffGuard } from '../auth/staff-guard.js';
import { normalize } from '../catalog/repo.js';
import type { DisputesRepo } from '../disputes/repo.js';
import type { Notifier } from '../notifications/repo.js';
import type { OrdersRepo, OrderRecord, PaymentRecord } from '../orders/repo.js';
import { executePayout } from '../payments/execute-payout.js';
import type { PayoutProvider } from '../payments/payout.js';
import { prepaidOrders, producerSales } from '../revenue/cash.js';
import { RELEASED, type WithdrawalRecord, type WithdrawalsRepo } from '../revenue/repo.js';
import type { CartRepo } from '../cart/repo.js';
import { buildReceipt, receiptFileName, paymentState } from '../orders/receipt.js';
import type { EmailProvider, SmsProvider } from '../sms/provider.js';
import type { UserRecord, UsersRepo } from '../users/repo.js';

export interface AdminTreasuryRoutesOptions {
  admin: AdminRepo;
  users: UsersRepo;
  orders: OrdersRepo;
  disputes: DisputesRepo;
  withdrawals: WithdrawalsRepo;
  settings: SettingsService;
  payout: PayoutProvider;
  notify: Notifier;
  sms: SmsProvider;
  email: EmailProvider;
  cart: Pick<CartRepo, 'findKiosk'>;
  /** Destinataire par défaut des reçus envoyés au contrôle. */
  controlEmail: string | null;
  jwtSecret: string;
  /** Commissions espèces réglées par les producteurs (paiement à la livraison). */
  commissions?: import('../orders/commission-repo.js').CashCommissionsRepo;
}

const DAY = 86_400_000;
const SOLD = ['delivered', 'picked_up'];
const name = (u: UserRecord | null | undefined) =>
  u ? [u.firstName, u.lastName].filter(Boolean).join(' ') || u.phone : '—';
/** « •• 48 29 » : seuls les quatre derniers chiffres du numéro de destination. */
const tail = (phone: string) => `•• ${phone.slice(-4, -2)} ${phone.slice(-2)}`;
const payRef = (w: WithdrawalRecord) =>
  `PAY-${w.createdAt.getFullYear()}-${String(w.number ?? 0).padStart(4, '0')}`;

/**
 * Trésorerie de l'administration web (M11) : validation des retraits avec double approbation
 * au-delà du seuil (API-WEB-007, décision du propriétaire du 2026-10-07) et journal unifié des
 * transactions (API-WEB-006).
 */
export const adminTreasuryRoutes: FastifyPluginAsyncZod<AdminTreasuryRoutesOptions> = async (
  app,
  opts,
) => {
  const g = (p: Parameters<typeof staffGuard>[2]) => staffGuard(opts.jwtSecret, opts.users, p);
  const log = (adminId: string, action: string, targetUserId: string | null, details: unknown) =>
    opts.admin.log({ adminId, action, targetUserId, details: JSON.stringify(details) });

  /** Solde du producteur hors ce retrait : ventes livrées nettes − retraits réservés − remboursements. */
  const fundsFor = async (userId: string, exclude: string) => {
    const [items, orders, withdrawals, disputes] = await Promise.all([
      opts.orders.listItemsForProducer(userId),
      opts.orders.listForProducer(userId),
      opts.withdrawals.list(userId),
      opts.disputes.listForProducer(userId),
    ]);
    const byOrder = new Map(orders.map((o) => [o.id, o]));
    const earned = producerSales(
      userId,
      items,
      byOrder,
      await prepaidOrders(opts.commissions, userId),
    ).credited;
    const reserved = withdrawals
      .filter((w) => w.id !== exclude && !RELEASED.includes(w.status))
      .reduce((n, w) => n + w.amountFcfa + w.feeFcfa, 0);
    const refunded = disputes
      .filter((d) => d.status === 'resolved')
      .reduce((n, d) => n + d.refundFcfa, 0);
    return { available: earned - reserved - refunded, history: withdrawals };
  };

  const payoutDto = async (w: WithdrawalRecord, threshold: number) => {
    const u = await opts.users.findById(w.userId);
    const { available, history } = await fundsFor(w.userId, w.id);
    const before = history.filter((x) => x.id !== w.id && x.createdAt < w.createdAt);
    const paidBefore = before.filter((x) => x.status === 'done');
    const checks = {
      balanceOk: available >= w.amountFcfa,
      newBeneficiary: !paidBefore.some((x) => x.destinationPhone === w.destinationPhone),
      highAmount: w.amountFcfa > threshold,
      historyOk: !before.some((x) => x.status === 'failed' || x.status === 'rejected'),
    };
    const first = w.firstApprovedBy ? await opts.users.findById(w.firstApprovedBy) : null;
    const approver = w.approvedBy ? await opts.users.findById(w.approvedBy) : null;
    return {
      id: w.id,
      reference: payRef(w),
      createdAt: w.createdAt.toISOString(),
      beneficiary: { id: w.userId, name: name(u), kycStatus: u?.kycStatus ?? 'none' },
      channel: w.destinationKind,
      destination: tail(w.destinationPhone),
      amountFcfa: w.amountFcfa,
      status: w.status,
      checks,
      control: !checks.balanceOk
        ? 'Solde insuffisant'
        : checks.highAmount
          ? 'Montant élevé'
          : checks.newBeneficiary
            ? 'Nouveau bénéficiaire'
            : 'Contrôles OK',
      dualApproval: checks.highAmount,
      firstApproval: first
        ? { id: first.id, name: name(first), at: w.firstApprovedAt?.toISOString() ?? null }
        : null,
      approvedBy: approver ? name(approver) : null,
      approvedAt: w.approvedAt?.toISOString() ?? null,
      rejectedReason: w.rejectedReason,
      settledAt: w.settledAt?.toISOString() ?? null,
    };
  };

  // ---- API-WEB-007 · File des retraits (A07)
  app.get(
    '/payouts',
    {
      preHandler: g('payouts.view'),
      schema: {
        querystring: z.object({
          tab: z.enum(['a_traiter', 'approuves', 'historique']).default('a_traiter'),
        }),
      },
    },
    async (req) => {
      const threshold = (await opts.settings.get()).payoutDualApprovalThresholdFcfa;
      const all = await opts.withdrawals.listAll();
      const review = all.filter(
        (w) => w.status === 'pending_review' || w.status === 'second_review',
      );
      const rows =
        req.query.tab === 'a_traiter'
          ? review
          : req.query.tab === 'approuves'
            ? all.filter((w) => w.status === 'pending' || w.status === 'done')
            : all;
      const items = [];
      for (const w of rows.slice(0, 200)) items.push(await payoutDto(w, threshold));
      const reviewDtos =
        req.query.tab === 'a_traiter'
          ? items
          : await Promise.all(review.map((w) => payoutDto(w, threshold)));
      const recent = all.filter(
        (w) => w.approvedAt && w.approvedAt.getTime() > Date.now() - 30 * DAY,
      );
      return {
        items,
        threshold,
        totals: {
          toReviewFcfa: review.reduce((n, w) => n + w.amountFcfa, 0),
          toReviewCount: review.length,
          attention: reviewDtos.filter((d) => d.control !== 'Contrôles OK').length,
          secondReview: review.filter((w) => w.status === 'second_review').length,
          slaMinutes: recent.length
            ? Math.round(
                recent.reduce((n, w) => n + (w.approvedAt!.getTime() - w.createdAt.getTime()), 0) /
                  recent.length /
                  60_000,
              )
            : null,
        },
      };
    },
  );

  app.post(
    '/payouts/:id/approve',
    { preHandler: g('payouts.approve'), schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const me = getStaff(req).user;
      const w = await opts.withdrawals.findById(req.params.id);
      if (!w) return reply.code(404).send({ error: 'not_found' });
      if (w.status !== 'pending_review' && w.status !== 'second_review')
        return reply.code(409).send({ error: 'not_in_review' });
      if (w.userId === me.id) return reply.code(409).send({ error: 'own_withdrawal' });
      // Statut lu une fois : c'est lui que l'écriture conditionnelle exige encore au moment d'écrire.
      const status = w.status;
      const threshold = (await opts.settings.get()).payoutDualApprovalThresholdFcfa;
      const dto = await payoutDto(w, threshold);
      if (!dto.checks.balanceOk) return reply.code(409).send({ error: 'insufficient_balance' });
      // Séparation des tâches : au-delà du seuil, deux approbateurs distincts.
      if (status === 'pending_review' && w.amountFcfa > threshold) {
        const updated = await opts.withdrawals.transition(w.id, ['pending_review'], {
          status: 'second_review',
          firstApprovedBy: me.id,
          firstApprovedAt: new Date(),
        });
        if (!updated) return reply.code(409).send({ error: 'not_in_review' });
        await log(me.id, 'payout_first_approval', w.userId, {
          payout: payRef(w),
          amountFcfa: w.amountFcfa,
        });
        return reply.code(202).send(await payoutDto(updated, threshold));
      }
      if (status === 'second_review' && w.firstApprovedBy === me.id)
        return reply.code(409).send({ error: 'same_approver' });
      // Écriture conditionnelle : si un autre membre a déjà validé ou refusé, on s'arrête ici.
      const approved = await opts.withdrawals.transition(w.id, [status], {
        status: 'pending',
        approvedBy: me.id,
        approvedAt: new Date(),
      });
      if (!approved) return reply.code(409).send({ error: 'not_in_review' });
      await log(me.id, 'payout_approved', w.userId, {
        payout: payRef(w),
        amountFcfa: w.amountFcfa,
        firstApprover: w.firstApprovedBy,
      });
      const producer = await opts.users.findById(w.userId);
      const settled = await executePayout(approved, {
        withdrawals: opts.withdrawals,
        payout: opts.payout,
        notify: opts.notify,
        sms: opts.sms,
        producerPhone: producer?.phone ?? w.destinationPhone,
      });
      return payoutDto(settled, threshold);
    },
  );

  app.post(
    '/payouts/:id/reject',
    {
      preHandler: g('payouts.approve'),
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({ reason: z.string().trim().min(5).max(300) }),
      },
    },
    async (req, reply) => {
      const me = getStaff(req).user;
      const w = await opts.withdrawals.findById(req.params.id);
      if (!w) return reply.code(404).send({ error: 'not_found' });
      if (w.status !== 'pending_review' && w.status !== 'second_review')
        return reply.code(409).send({ error: 'not_in_review' });
      const updated = await opts.withdrawals.transition(w.id, ['pending_review', 'second_review'], {
        status: 'rejected',
        rejectedBy: me.id,
        rejectedReason: req.body.reason,
        settledAt: new Date(),
      });
      if (!updated) return reply.code(409).send({ error: 'not_in_review' });
      await log(me.id, 'payout_rejected', w.userId, { payout: payRef(w), reason: req.body.reason });
      const amount = w.amountFcfa.toLocaleString('fr-FR');
      await opts.notify({
        userId: w.userId,
        type: 'payment',
        title: 'Retrait refusé',
        body: `Votre demande de ${amount} FCFA a été refusée : ${req.body.reason} Le montant est revenu sur votre solde.`,
        link: '/producer/revenue',
      });
      const producer = await opts.users.findById(w.userId);
      if (producer)
        await opts.sms.send(
          producer.phone,
          `BAZILA : votre retrait de ${amount} FCFA a été refusé. Motif dans l'application.`,
        );
      return payoutDto(updated, (await opts.settings.get()).payoutDualApprovalThresholdFcfa);
    },
  );

  // ---- API-WEB-006 · Journal unifié des transactions (A05 / A06)
  type Flux = 'encaissement' | 'commission' | 'remboursement' | 'exception';
  type State = 'reussie' | 'a_verifier' | 'echec' | 'remboursee';
  interface Tx {
    id: string;
    reference: string;
    orderRef: string | null;
    flux: Flux;
    label: string;
    from: string;
    to: string;
    amountFcfa: number;
    channel: string;
    state: State;
    at: Date;
    orderId: string | null;
    paymentId: string | null;
  }
  const CHANNEL: Record<string, string> = {
    wave: 'Wave',
    mock: 'Wave (simulé)',
    cash: 'Espèces',
    orange_money: 'Orange Money',
    free_money: 'Free Money',
  };

  const buildTransactions = async (): Promise<Tx[]> => {
    const orders = await opts.orders.listAll({ unlimited: true });
    const users = new Map<string, UserRecord | null>();
    const who = async (id: string | null) => {
      if (!id) return '—';
      if (!users.has(id)) users.set(id, await opts.users.findById(id));
      return name(users.get(id));
    };
    const out: Tx[] = [];
    const now = Date.now();
    for (const o of orders) {
      const payments: PaymentRecord[] = await opts.orders.listPayments(o.id);
      const buyer = await who(o.buyerId);
      const items =
        SOLD.includes(o.status) || o.commissionFcfa ? await opts.orders.listItems(o.id) : [];
      const producer = items[0] ? await who(items[0].producerId) : '—';
      for (const p of payments) {
        const late =
          p.status === 'pending' &&
          p.provider !== 'cash' &&
          now - p.createdAt.getTime() > 30 * 60_000;
        const cashAwaiting =
          p.provider === 'cash' && p.status === 'pending' && SOLD.includes(o.status);
        if (p.status === 'succeeded')
          out.push({
            id: `pay:${p.id}`,
            reference: `#${o.reference}`,
            orderRef: o.reference,
            flux: 'encaissement',
            label: 'Commande payée',
            from: buyer,
            to: producer,
            amountFcfa: p.amountFcfa,
            channel: CHANNEL[p.provider] ?? p.provider,
            state: 'reussie',
            at: p.updatedAt,
            orderId: o.id,
            paymentId: p.id,
          });
        else if (p.status === 'failed' || late || cashAwaiting)
          out.push({
            id: `pay:${p.id}`,
            reference: `#${o.reference}`,
            orderRef: o.reference,
            flux: 'exception',
            label:
              p.status === 'failed'
                ? 'Paiement rejeté'
                : cashAwaiting
                  ? 'Espèces non confirmées'
                  : 'Encaissement en attente',
            from: buyer,
            to: producer,
            amountFcfa: p.amountFcfa,
            channel: CHANNEL[p.provider] ?? p.provider,
            state: p.status === 'failed' ? 'echec' : 'a_verifier',
            at: p.updatedAt,
            orderId: o.id,
            paymentId: p.id,
          });
      }
      if (SOLD.includes(o.status) && o.commissionFcfa > 0)
        out.push({
          id: `com:${o.id}`,
          reference: `#${o.reference}`,
          orderRef: o.reference,
          flux: 'commission',
          label: 'Commission BAZILA',
          from: producer,
          to: 'BAZILA MARKET',
          amountFcfa: o.commissionFcfa,
          channel: 'Solde BAZILA',
          state: 'reussie',
          at: o.deliveredAt ?? o.updatedAt,
          orderId: o.id,
          paymentId: null,
        });
    }
    for (const d of await opts.disputes.list('resolved'))
      if (d.refundFcfa > 0) {
        const o: OrderRecord | null = await opts.orders.findById(d.orderId);
        out.push({
          id: `ref:${d.id}`,
          reference: `#${o?.reference ?? 'LIT'}`,
          orderRef: o?.reference ?? null,
          flux: 'remboursement',
          label: 'Remboursement client',
          from: await who(d.producerId),
          to: await who(d.openedBy),
          amountFcfa: d.refundFcfa,
          channel: 'Solde producteur',
          state: 'remboursee',
          at: d.resolvedAt ?? d.createdAt,
          orderId: d.orderId,
          paymentId: null,
        });
      }
    return out.sort((a, b) => b.at.getTime() - a.at.getTime());
  };
  const reviewed = async () =>
    new Set(
      (await opts.admin.listRecentAudit(1000))
        .filter((a) => a.action === 'transaction_review')
        .map((a) => (JSON.parse(a.details ?? '{}') as { id?: string }).id),
    );
  const txDto = (t: Tx, sent: Set<string | undefined>) => ({
    id: t.id,
    reference: t.reference,
    orderRef: t.orderRef,
    flux: t.flux,
    label: t.label,
    from: t.from,
    to: t.to,
    amountFcfa: t.amountFcfa,
    channel: t.channel,
    state: t.state,
    sentToControl: sent.has(t.id),
    at: t.at.toISOString(),
    orderId: t.orderId,
  });

  app.get(
    '/transactions',
    {
      preHandler: g('transactions.view'),
      schema: {
        querystring: z.object({
          state: z.enum(['tous', 'a_verifier', 'reussie', 'echec']).default('tous'),
          flux: z.enum(['encaissement', 'commission', 'remboursement', 'exception']).optional(),
          period: z.enum(['jour', '7j', '30j', 'tout']).default('30j'),
          q: z.string().trim().max(60).optional(),
        }),
      },
    },
    async (req) => {
      const { state, flux, period, q } = req.query;
      const all = await buildTransactions();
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
      const inPeriod = all.filter((t) => t.at.getTime() >= since);
      const nq = q ? normalize(q) : '';
      const digits = q?.replace(/\D/g, '') ?? '';
      const items = inPeriod
        .filter((t) => !flux || t.flux === flux)
        .filter(
          (t) =>
            state === 'tous' ||
            t.state === state ||
            (state === 'reussie' && t.state === 'remboursee'),
        )
        .filter(
          (t) =>
            !q ||
            normalize(`${t.reference} ${t.from} ${t.to}`).includes(nq) ||
            (digits.length >= 3 && String(t.amountFcfa).includes(digits)),
        );
      const today = all.filter((t) => t.at >= startOfDay);
      const pays = inPeriod.filter(
        (t) => t.flux === 'encaissement' || (t.flux === 'exception' && t.state === 'echec'),
      );
      const by = (f: Flux) => inPeriod.filter((t) => t.flux === f);
      const sent = await reviewed();
      return {
        items: items.slice(0, 300).map((t) => txDto(t, sent)),
        total: items.length,
        kpis: {
          collectedTodayFcfa: today
            .filter((t) => t.flux === 'encaissement')
            .reduce((n, t) => n + t.amountFcfa, 0),
          commissionTodayFcfa: today
            .filter((t) => t.flux === 'commission')
            .reduce((n, t) => n + t.amountFcfa, 0),
          successRatePct: pays.length
            ? Math.round(
                (pays.filter((t) => t.flux === 'encaissement').length / pays.length) * 1000,
              ) / 10
            : null,
        },
        byFlux: {
          tous: {
            count: inPeriod.length,
            amountFcfa: inPeriod.reduce((n, t) => n + t.amountFcfa, 0),
          },
          ...Object.fromEntries(
            (['encaissement', 'commission', 'remboursement', 'exception'] as const).map((f) => [
              f,
              { count: by(f).length, amountFcfa: by(f).reduce((n, t) => n + t.amountFcfa, 0) },
            ]),
          ),
        },
      };
    },
  );

  app.get(
    '/transactions/:id',
    { preHandler: g('transactions.view'), schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const t = (await buildTransactions()).find((x) => x.id === req.params.id);
      if (!t) return reply.code(404).send({ error: 'not_found' });
      const events: { at: string; label: string }[] = [];
      if (t.orderId) {
        const o = await opts.orders.findById(t.orderId);
        if (o) events.push({ at: o.createdAt.toISOString(), label: 'Commande créée' });
        for (const e of await opts.orders.listEvents(t.orderId))
          events.push({ at: e.createdAt.toISOString(), label: e.note ?? `Statut : ${e.status}` });
      }
      if (t.paymentId) {
        const p = await opts.orders.findPayment(t.paymentId);
        if (p) {
          events.push({
            at: p.createdAt.toISOString(),
            label: `Instruction envoyée via ${CHANNEL[p.provider] ?? p.provider}`,
          });
          if (p.status !== 'pending')
            events.push({
              at: p.updatedAt.toISOString(),
              label: p.status === 'succeeded' ? 'Paiement confirmé' : 'Paiement rejeté',
            });
        }
      }
      const sent = await reviewed();
      const o = t.orderId ? await opts.orders.findById(t.orderId) : null;
      let cash = null;
      if (o?.paymentMethod === 'cash_on_delivery') {
        const ids = [...new Set((await opts.orders.listItems(o.id)).map((i) => i.producerId))];
        cash = {
          buyerConfirmedAt: o.buyerConfirmedAt?.toISOString() ?? null,
          producers: await Promise.all(
            ids.map(async (id) => ({
              id,
              name: name(await opts.users.findById(id)),
              confirmedAt: o.cashConfirmations[id] ?? null,
            })),
          ),
          settled: paymentState(o, await opts.orders.listPayments(o.id), ids).settled,
        };
      }
      return {
        ...txDto(t, sent),
        cash,
        proofs: {
          uniqueReference: true,
          amountMatches: t.flux !== 'encaissement' || !o || o.totalFcfa === t.amountFcfa,
          providerRef: t.paymentId
            ? ((await opts.orders.findPayment(t.paymentId))?.providerRef ?? null)
            : null,
        },
        events: events.sort((a, b) => a.at.localeCompare(b.at)),
      };
    },
  );

  app.post(
    '/transactions/:id/review',
    {
      preHandler: g('transactions.view'),
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({ note: z.string().trim().max(300).optional() }),
      },
    },
    async (req, reply) => {
      const t = (await buildTransactions()).find((x) => x.id === req.params.id);
      if (!t) return reply.code(404).send({ error: 'not_found' });
      if (t.state !== 'a_verifier') return reply.code(409).send({ error: 'not_to_verify' });
      await log(getStaff(req).user.id, 'transaction_review', null, {
        id: t.id,
        reference: t.reference,
        note: req.body.note ?? null,
      });
      return { id: t.id, sentToControl: true };
    },
  );

  // ---- Reçus PDF : téléchargement et envoi à l'équipe de contrôle
  const receiptOrder = async (id: string) => {
    const o = await opts.orders.findById(id);
    return o && o.status !== 'pending_payment' ? o : null;
  };
  app.get(
    '/orders/:id/receipt.pdf',
    { preHandler: g('transactions.view'), schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const o = await receiptOrder(req.params.id);
      if (!o) return reply.code(404).send({ error: 'not_found' });
      const pdf = await buildReceipt(opts, o, { kind: 'admin' });
      await log(getStaff(req).user.id, 'receipt_downloaded', o.buyerId, {
        orderId: o.id,
        reference: o.reference,
      });
      return reply
        .header('content-type', 'application/pdf')
        .header('content-disposition', `attachment; filename="${receiptFileName(o)}"`)
        .header('cache-control', 'no-store')
        .send(pdf);
    },
  );
  app.post(
    '/orders/:id/receipt/send',
    {
      preHandler: g('transactions.view'),
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({
          email: z.string().trim().email().max(200).optional(),
          note: z.string().trim().max(300).optional(),
        }),
      },
    },
    async (req, reply) => {
      const o = await receiptOrder(req.params.id);
      if (!o) return reply.code(404).send({ error: 'not_found' });
      const to = req.body.email ?? opts.controlEmail;
      if (!to) return reply.code(400).send({ error: 'email_required' });
      const staff = getStaff(req).user;
      const pdf = await buildReceipt(opts, o, { kind: 'admin' });
      const from = name(staff);
      const body = [
        `Reçu de la commande ${o.reference}, envoyé depuis la Control Room par ${from}.`,
        req.body.note ? `Note : ${req.body.note}` : null,
      ]
        .filter(Boolean)
        .join('\n\n');
      try {
        await opts.email.send(to, `BAZILA · Reçu ${o.reference} pour contrôle`, body, undefined, [
          { filename: receiptFileName(o), content: pdf, contentType: 'application/pdf' },
        ]);
      } catch {
        return reply.code(502).send({ error: 'email_failed' });
      }
      await log(staff.id, 'receipt_sent_to_control', o.buyerId, {
        orderId: o.id,
        reference: o.reference,
        to,
        note: req.body.note ?? null,
      });
      return { sent: true, to };
    },
  );
};
