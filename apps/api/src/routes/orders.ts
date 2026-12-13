import {
  COMMISSION_CREDIT_MAX_TOPUP_FCFA,
  COMMISSION_CREDIT_MIN_TOPUP_FCFA,
  OrderStatus,
  PaymentMethod,
} from '@bazila/shared';
import type { FastifyReply } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { SettingsService } from '../admin/settings.js';
import { accessGuard, getAuth } from '../auth/guards.js';
import { kioskDto } from '../cart/build.js';
import type { CartRepo } from '../cart/repo.js';
import type { FranchiseRepo } from '../franchise/repo.js';
import {
  COMMISSION_PAID,
  type CashCommissionRecord,
  type CashCommissionsRepo,
  type CommissionPaymentRecord,
} from '../orders/commission-repo.js';
import { deliveryCode, readCashConfirmToken } from '../orders/confirm-link.js';
import type { CommissionCreditRepo, CreditTopupRecord } from '../orders/credit-repo.js';
import type { OrderRecord, OrdersRepo } from '../orders/repo.js';
import { buildReceipt, receiptFileName, type ReceiptAudience } from '../orders/receipt.js';
import { ACTIVE_STATUSES, OrderService, type CheckoutError } from '../orders/service.js';
import type { PaymentProvider, PaymentProviders } from '../payments/provider.js';
import type { UsersRepo } from '../users/repo.js';

export interface OrdersRoutesOptions {
  orders: OrdersRepo;
  commissions: CashCommissionsRepo;
  /** Crédit commission prépayé des producteurs. */
  credit: CommissionCreditRepo;
  settings: SettingsService;
  cart: CartRepo;
  users: UsersRepo;
  franchise: FranchiseRepo;
  payments: PaymentProviders;
  service: OrderService;
  jwtSecret: string;
}

const ERR: Record<CheckoutError, number> = {
  cart_empty: 400,
  cart_unavailable: 409,
  address_required: 400,
  address_incomplete: 400,
  delivery_not_served: 409,
  kiosk_required: 400,
  cod_delivery_only: 400,
  cod_over_cap: 400,
  method_unavailable: 400,
  not_found: 404,
  forbidden: 403,
  bad_transition: 409,
  already_paid: 409,
  paid_cancel_request: 409,
  already_requested: 409,
  cancel_pending: 409,
  not_cash: 409,
  commission_due: 409,
  delivery_code_required: 409,
  delivery_code_invalid: 409,
  commission_not_due: 409,
  buyer_confirmed: 409,
  credit_insufficient: 409,
};

export const ordersRoutes: FastifyPluginAsyncZod<OrdersRoutesOptions> = async (app, opts) => {
  const guard = accessGuard(opts.jwtSecret);
  const svc = opts.service;
  const name = (u: Awaited<ReturnType<UsersRepo['findById']>>) =>
    [u?.firstName, u?.lastName].filter(Boolean).join(' ') || '—';

  /**
   * Espèces : qui a confirmé (acheteur : marchandise reçue ; producteurs : argent reçu) et quels
   * producteurs ont validé la commande en réglant leur commission.
   */
  const cashDto = async (o: OrderRecord, items: { producerId: string }[]) => {
    if (o.paymentMethod !== 'cash_on_delivery') return null;
    const producerIds = [...new Set(items.map((i) => i.producerId))];
    const commissions = await opts.commissions.listForOrder(o.id);
    const producers = producerIds.map((id) => {
      const c = commissions.find((x) => x.producerId === id);
      return {
        id,
        confirmedAt: o.cashConfirmations[id] ?? null,
        /** La part est validée (commission réglée, ou aucune commission due). */
        validated: !c || COMMISSION_PAID.includes(c.status),
      };
    });
    return {
      buyerConfirmedAt: o.buyerConfirmedAt?.toISOString() ?? null,
      producers,
      settled: Boolean(o.buyerConfirmedAt) && producers.every((p) => p.confirmedAt),
    };
  };
  /** Vue producteur de sa commission sur une commande payée à la livraison. */
  const commissionDto = (c: CashCommissionRecord | null) =>
    c
      ? {
          id: c.id,
          amountFcfa: c.amountFcfa,
          status: c.status,
          dueBy: c.dueBy.toISOString(),
          paidAt: c.paidAt?.toISOString() ?? null,
          paidVia: c.paidVia,
          claimReason: c.claimReason,
          decisionNote: c.decisionNote,
          refundRef: c.refundRef,
        }
      : null;

  const dto = async (o: OrderRecord, detail = false) => {
    const items = await opts.orders.listItems(o.id);
    const base = {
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
      itemCount: o.itemCount,
      etaLabel: o.etaLabel,
      active: ACTIVE_STATUSES.includes(o.status),
      items: items.map((i) => ({
        id: i.id,
        productId: i.productId,
        producerId: i.producerId,
        productName: i.productName,
        category: i.category,
        qtyKg: i.qtyKg,
        unitPricePerKg: i.unitPricePerKg,
        lineTotalFcfa: i.lineTotalFcfa,
        negotiated: i.negotiated,
        status: i.status,
      })),
      createdAt: o.createdAt.toISOString(),
      confirmedAt: o.confirmedAt?.toISOString() ?? null,
      deliveredAt: o.deliveredAt?.toISOString() ?? null,
      /** Heure annoncée par le producteur à laquelle la commande sera prête. */
      readyBy: o.readyBy?.toISOString() ?? null,
      cancelRequest: o.cancelRequestedAt
        ? { at: o.cancelRequestedAt.toISOString(), reason: o.cancelReason }
        : null,
      refund:
        o.refundStatus === 'none'
          ? null
          : {
              status: o.refundStatus,
              at: o.refundedAt?.toISOString() ?? null,
              ref: o.refundRef,
            },
      cash: await cashDto(o, items),
    };
    if (!detail) return base;
    const [events, kiosk, payments, buyer] = await Promise.all([
      opts.orders.listEvents(o.id),
      o.kioskId ? opts.cart.findKiosk(o.kioskId) : null,
      opts.orders.listPayments(o.id),
      opts.users.findById(o.buyerId),
    ]);
    const producerIds = [...new Set(items.map((i) => i.producerId))];
    const producers = await Promise.all(producerIds.map((id) => opts.users.findById(id)));
    const latest = payments[0] ?? null;
    return {
      ...base,
      /** Payée en ligne : l'annulation passe par une demande à l'équipe. */
      paidOnline: payments.some((p) => p.status === 'succeeded' && p.provider !== 'cash'),
      address: o.addressLine
        ? {
            line: o.addressLine,
            landmark: o.addressLandmark,
            lat: o.addressLat === null ? null : o.addressLat / 1e6,
            lng: o.addressLng === null ? null : o.addressLng / 1e6,
            contactPhone: o.contactPhone,
          }
        : null,
      kiosk: kiosk ? kioskDto(kiosk) : null,
      agent: o.agentName ? { name: o.agentName, phone: o.agentPhone } : null,
      buyer: { id: o.buyerId, name: name(buyer), phone: buyer?.phone ?? null },
      producers: producers.map((p, i) => ({
        id: producerIds[i]!,
        name: name(p),
        phone: p?.phone ?? null,
        /** Étape de la part de ce producteur. */
        status: items.find((it) => it.producerId === producerIds[i])!.status,
      })),
      events: events.map((e) => ({
        status: e.status,
        note: e.note,
        at: e.createdAt.toISOString(),
      })),
      payment: latest
        ? {
            id: latest.id,
            provider: latest.provider,
            status: latest.status,
            launchUrl: latest.launchUrl,
            amountFcfa: latest.amountFcfa,
          }
        : null,
    };
  };
  /**
   * Vue producteur : ses lignes seulement, et l'étape de SA part (sauf annulation ou litige, qui
   * concernent toute la commande). `orderStatus` garde l'étape de la commande entière.
   */
  const asProducer = (d: Awaited<ReturnType<typeof dto>>, producerId: string) => {
    const mine = d.items.filter((i) => i.producerId === producerId);
    const part = mine[0]?.status ?? d.status;
    return {
      ...d,
      orderStatus: d.status,
      status: d.status === 'cancelled' || d.status === 'disputed' ? d.status : part,
      active: ACTIVE_STATUSES.includes(part) && d.status !== 'cancelled',
      items: mine,
    };
  };
  /**
   * Fiche d'une commande pour un producteur. Paiement à la livraison : tant que sa commission n'est
   * pas réglée, l'adresse et le numéro de l'acheteur restent masqués (la commande n'est pas validée).
   */
  const producerView = async (o: OrderRecord, producerId: string) => {
    const d = asProducer(await dto(o, true), producerId);
    const c =
      o.paymentMethod === 'cash_on_delivery' ? await opts.commissions.find(o.id, producerId) : null;
    const locked = c !== null && (c.status === 'due' || c.status === 'void');
    if (!locked || !('address' in d)) return { ...d, commission: commissionDto(c) };
    return {
      ...d,
      commission: commissionDto(c),
      address: null,
      agent: null,
      buyer: { ...d.buyer, phone: null },
    };
  };
  const sendReceipt = async (reply: FastifyReply, o: OrderRecord, audience: ReceiptAudience) => {
    const pdf = await buildReceipt(opts, o, audience);
    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename="${receiptFileName(o)}"`)
      .header('cache-control', 'no-store')
      .send(pdf);
  };
  /** Vue acheteur : le code de livraison n'est montré qu'à lui (jamais au producteur). */
  const buyerDto = async (o: OrderRecord) => ({
    ...(await dto(o, true)),
    deliveryCode:
      o.mode === 'delivery' && o.status !== 'pending_payment' && o.status !== 'cancelled'
        ? deliveryCode(o.id, opts.jwtSecret)
        : null,
  });
  const fail = (
    reply: { code: (n: number) => { send: (b: unknown) => unknown } },
    e: CheckoutError,
  ) => reply.code(ERR[e]).send({ error: e });

  // ---- US-ACH-007 · Commande + paiement
  app.post(
    '/me/orders/checkout',
    { preHandler: guard, schema: { body: z.object({ method: PaymentMethod }) } },
    async (req, reply) => {
      const r = await svc.checkout(getAuth(req).userId, req.body.method);
      if (typeof r === 'string') return fail(reply, r);
      return reply.code(201).send({
        order: await buyerDto(r.order),
        launchUrl: r.payment?.launchUrl ?? null,
        paymentId: r.payment?.id ?? null,
      });
    },
  );
  app.get(
    '/me/orders',
    {
      preHandler: guard,
      schema: {
        querystring: z.object({
          status: z.enum(['all', 'active', 'done', 'cancelled']).default('all'),
        }),
      },
    },
    async (req) => {
      const list = await opts.orders.listForBuyer(getAuth(req).userId);
      const filtered = list.filter((o) => {
        if (req.query.status === 'active') return ACTIVE_STATUSES.includes(o.status);
        if (req.query.status === 'done')
          return o.status === 'delivered' || o.status === 'picked_up';
        if (req.query.status === 'cancelled') return o.status === 'cancelled';
        return true;
      });
      return {
        items: await Promise.all(filtered.map((o) => dto(o))),
        counts: {
          all: list.length,
          active: list.filter((o) => ACTIVE_STATUSES.includes(o.status)).length,
          done: list.filter((o) => o.status === 'delivered' || o.status === 'picked_up').length,
          cancelled: list.filter((o) => o.status === 'cancelled').length,
        },
      };
    },
  );
  app.get(
    '/me/orders/:id',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const o = await opts.orders.findById(req.params.id);
      if (!o || o.buyerId !== getAuth(req).userId)
        return reply.code(404).send({ error: 'not_found' });
      return buyerDto(o);
    },
  );
  app.post(
    '/me/orders/:id/cancel',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const r = await svc.cancelByBuyer(req.params.id, getAuth(req).userId);
      return typeof r === 'string' ? fail(reply, r) : buyerDto(r);
    },
  );
  app.post(
    '/me/orders/:id/cancel-request',
    {
      preHandler: guard,
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({ reason: z.string().trim().min(3).max(500) }),
      },
    },
    async (req, reply) => {
      const r = await svc.requestCancel(req.params.id, getAuth(req).userId, req.body.reason);
      return typeof r === 'string' ? fail(reply, r) : buyerDto(r);
    },
  );
  /** Espèces : l'acheteur confirme avoir reçu la marchandise et payé le livreur / producteur. */
  app.post(
    '/me/orders/:id/confirm-receipt',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const o = await opts.orders.findById(req.params.id);
      if (!o || o.buyerId !== getAuth(req).userId)
        return reply.code(404).send({ error: 'not_found' });
      const r = await svc.confirmCash(o, { role: 'buyer' });
      return typeof r === 'string' ? fail(reply, r) : buyerDto(r);
    },
  );
  app.get(
    '/me/orders/:id/receipt.pdf',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const o = await opts.orders.findById(req.params.id);
      if (!o || o.buyerId !== getAuth(req).userId)
        return reply.code(404).send({ error: 'not_found' });
      if (o.status === 'pending_payment' || o.status === 'cancelled')
        return reply.code(409).send({ error: 'no_receipt' });
      return sendReceipt(reply, o, { kind: 'buyer' });
    },
  );
  /** Nouvelle tentative après abandon/échec : réutilise la session en attente ou en crée une. */
  app.post(
    '/me/orders/:id/pay',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const o = await opts.orders.findById(req.params.id);
      if (!o || o.buyerId !== getAuth(req).userId)
        return reply.code(404).send({ error: 'not_found' });
      if (o.status !== 'pending_payment') return reply.code(409).send({ error: 'already_paid' });
      const p = await svc.startPayment(o);
      return { paymentId: p.id, launchUrl: p.launchUrl };
    },
  );

  // ---- Simulateur de paiement (dev / staging) : l'écran « portefeuille » confirme ou refuse
  /** Simulateur : paiement de commission du producteur connecté. */
  const mockCommission = async (paymentId: string, userId: string) => {
    const payment = await opts.commissions.findPayment(paymentId);
    const c = payment ? await opts.commissions.findById(payment.commissionId) : null;
    const order = c ? await opts.orders.findById(c.orderId) : null;
    if (!payment || !c || !order || c.producerId !== userId) return null;
    return { payment, order };
  };
  /** Simulateur : recharge du crédit commission du producteur connecté. */
  const mockTopup = async (id: string, userId: string) => {
    const t = await opts.credit.findTopup(id);
    return t && t.producerId === userId ? t : null;
  };
  if (Object.values(opts.payments).some((p) => p?.name === 'mock')) {
    app.get(
      '/payments/mock/:paymentId',
      { preHandler: guard, schema: { params: z.object({ paymentId: z.string() }) } },
      async (req, reply) => {
        const p = await opts.orders.findPayment(req.params.paymentId);
        if (!p) {
          const t = await mockTopup(req.params.paymentId, getAuth(req).userId);
          if (t)
            return {
              id: t.id,
              amountFcfa: t.amountFcfa,
              reference: `CREDIT-${t.id.slice(0, 8).toUpperCase()}`,
              status: t.status,
              orderId: '',
              method: t.provider === 'orange_money' ? 'orange_money' : 'wave',
              kind: 'credit' as const,
            };
          const c = await mockCommission(req.params.paymentId, getAuth(req).userId);
          if (!c) return reply.code(404).send({ error: 'not_found' });
          return {
            id: c.payment.id,
            amountFcfa: c.payment.amountFcfa,
            reference: c.order.reference,
            status: c.payment.status,
            orderId: c.order.id,
            method: c.payment.provider === 'orange_money' ? 'orange_money' : 'wave',
            kind: 'commission' as const,
          };
        }
        const o = await opts.orders.findById(p.orderId);
        if (!o || o.buyerId !== getAuth(req).userId)
          return reply.code(404).send({ error: 'not_found' });
        return {
          id: p.id,
          amountFcfa: p.amountFcfa,
          reference: o.reference,
          status: p.status,
          orderId: o.id,
          method: o.paymentMethod,
        };
      },
    );
    app.post(
      '/payments/mock/:paymentId/settle',
      {
        preHandler: guard,
        schema: {
          params: z.object({ paymentId: z.string() }),
          body: z.object({ outcome: z.enum(['succeeded', 'failed', 'cancelled']) }),
        },
      },
      async (req, reply) => {
        const p = await opts.orders.findPayment(req.params.paymentId);
        if (!p) {
          const t = await mockTopup(req.params.paymentId, getAuth(req).userId);
          if (t) {
            const r = await svc.settleTopup(t, req.body.outcome);
            return {
              orderId: '',
              status: r?.status ?? null,
              redirect: `/producer/credit?topup=${req.body.outcome === 'succeeded' ? 'success' : 'error'}`,
            };
          }
          const c = await mockCommission(req.params.paymentId, getAuth(req).userId);
          if (!c) return reply.code(404).send({ error: 'not_found' });
          const r = await svc.settleCommissionPayment(c.payment, req.body.outcome);
          return {
            orderId: c.order.id,
            status: r?.status ?? null,
            redirect: `/producer/orders/${c.order.id}`,
          };
        }
        const o = await opts.orders.findById(p.orderId);
        if (!o || o.buyerId !== getAuth(req).userId)
          return reply.code(404).send({ error: 'not_found' });
        const updated = await svc.settlePayment(p, req.body.outcome);
        return {
          orderId: o.id,
          status: updated?.status ?? o.status,
          redirect: `/orders/${o.id}/payment?result=${req.body.outcome === 'succeeded' ? 'success' : 'error'}`,
        };
      },
    );
  }
  // ---- Webhooks des encaisseurs (publics ; le statut final vient toujours d'ici, jamais de l'URL de retour)
  const findCommissionPayment = async (ev: {
    paymentId?: string;
    providerRef?: string;
  }): Promise<CommissionPaymentRecord | null> =>
    (ev.paymentId ? await opts.commissions.findPayment(ev.paymentId) : null) ??
    (ev.providerRef ? await opts.commissions.findPaymentByRef(ev.providerRef) : null);
  const findTopup = async (ev: {
    paymentId?: string;
    providerRef?: string;
  }): Promise<CreditTopupRecord | null> =>
    (ev.paymentId ? await opts.credit.findTopup(ev.paymentId) : null) ??
    (ev.providerRef ? await opts.credit.findTopupByRef(ev.providerRef) : null);
  const settleFromWebhook = async (
    provider: PaymentProvider,
    req: { headers: unknown; body: unknown; log: { warn: (o: object, m: string) => void } },
  ): Promise<'ok' | 'rejected' | 'retry'> => {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
    let ev;
    try {
      ev = await provider.parseWebhook(
        req.headers as Record<string, string | string[] | undefined>,
        raw,
      );
    } catch (e) {
      req.log.warn({ err: e, provider: provider.name }, 'webhook: vérification impossible');
      return 'retry';
    }
    if (!ev) return 'rejected';
    if (ev.status === 'ignored') return 'ok';
    const p = ev.paymentId
      ? await opts.orders.findPayment(ev.paymentId)
      : ev.providerRef
        ? await opts.orders.findPaymentByRef(ev.providerRef)
        : null;
    if (!p) {
      // Recharge du crédit commission d'un producteur
      const t = await findTopup(ev);
      if (t) {
        if (t.provider !== provider.name) return 'ok';
        if (ev.amountFcfa !== undefined && ev.amountFcfa !== t.amountFcfa) {
          req.log.warn(
            { topupId: t.id, expected: t.amountFcfa, received: ev.amountFcfa },
            'webhook: montant de recharge différent, paiement ignoré',
          );
          return 'ok';
        }
        await svc.settleTopup(t, ev.status);
        return 'ok';
      }
      // Commission réglée par un producteur (paiement à la livraison)
      const cp = await findCommissionPayment(ev);
      if (!cp || cp.provider !== provider.name) return 'ok';
      if (ev.amountFcfa !== undefined && ev.amountFcfa !== cp.amountFcfa) {
        req.log.warn(
          { commissionPaymentId: cp.id, expected: cp.amountFcfa, received: ev.amountFcfa },
          'webhook: montant de commission différent, paiement ignoré',
        );
        return 'ok';
      }
      await svc.settleCommissionPayment(cp, ev.status);
      return 'ok';
    }
    if (p.provider !== provider.name) return 'ok'; // inconnu : rien à faire, pas de nouvel envoi
    if (ev.amountFcfa !== undefined && ev.amountFcfa !== p.amountFcfa) {
      req.log.warn(
        { paymentId: p.id, expected: p.amountFcfa, received: ev.amountFcfa },
        'webhook: montant différent, paiement ignoré',
      );
      return 'ok';
    }
    await svc.settlePayment(p, ev.status);
    return 'ok';
  };
  // Wave signe le corps exact reçu : on le garde brut (une re-sérialisation casserait la signature)
  await app.register(async (raw) => {
    raw.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) =>
      done(null, body),
    );
    raw.post(
      '/payments/wave/webhook',
      { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
      async (req, reply) => {
        const r = await settleFromWebhook(opts.payments.wave, req);
        if (r === 'rejected') return reply.code(401).send({ error: 'invalid_signature' });
        if (r === 'retry') return reply.code(503).send({ error: 'retry_later' });
        return { received: true };
      },
    );
  });
  // Orange Money (US-ACH-013) : 202 vide = reçu ; 4xx = rejet définitif ; 5xx = Sonatel renvoie plus tard
  const om = opts.payments.orange_money;
  if (om && om.name === 'orange_money')
    app.post(
      '/payments/orange-money/webhook',
      { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
      async (req, reply) => {
        const r = await settleFromWebhook(om, req);
        if (r === 'rejected') return reply.code(401).send({ error: 'invalid_notification' });
        if (r === 'retry') return reply.code(503).send({ error: 'retry_later' });
        return reply.code(202).send();
      },
    );

  // ---- US-PROD-009 (socle) · Ventes du producteur et avancement
  const requireRole = async (
    req: Parameters<typeof getAuth>[0],
    role: 'producteur' | 'franchise',
  ) => {
    const u = await opts.users.findById(getAuth(req).userId);
    return u?.roles.includes(role) ? u : null;
  };
  app.get('/me/producer/orders', { preHandler: guard }, async (req, reply) => {
    const u = await requireRole(req, 'producteur');
    if (!u) return reply.code(403).send({ error: 'producer_only' });
    const list = await opts.orders.listForProducer(u.id);
    const items = [];
    for (const o of list) items.push(await producerView(o, u.id));
    return { items };
  });
  app.get(
    '/me/producer/orders/:id',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const u = await requireRole(req, 'producteur');
      if (!u) return reply.code(403).send({ error: 'producer_only' });
      const o = await opts.orders.findById(req.params.id);
      if (!o || !(await opts.orders.listItems(o.id)).some((i) => i.producerId === u.id))
        return reply.code(404).send({ error: 'not_found' });
      return await producerView(o, u.id);
    },
  );
  app.post(
    '/me/producer/orders/:id/status',
    {
      preHandler: guard,
      // Code de livraison à 4 chiffres : peu d'essais par commande pour empêcher de le deviner.
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '15 minutes',
          keyGenerator: (req: { params: unknown; ip: string }) =>
            `order-status:${(req.params as { id?: string }).id ?? req.ip}`,
        },
      },
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({
          status: OrderStatus.extract(['preparing', 'in_transit', 'delivered']),
          agentName: z.string().trim().max(80).optional(),
          agentPhone: z.string().trim().max(20).optional(),
          /** Passage en « livrée » : code à 4 chiffres donné par l'acheteur au livreur. */
          deliveryCode: z
            .string()
            .trim()
            .regex(/^\d{4}$/)
            .optional(),
          etaLabel: z.string().trim().max(40).optional(),
          /** Au passage en préparation : temps annoncé avant que la commande soit prête. */
          prepMinutes: z
            .number()
            .int()
            .min(10)
            .max(3 * 24 * 60)
            .optional(),
        }),
      },
    },
    async (req, reply) => {
      const u = await requireRole(req, 'producteur');
      if (!u) return reply.code(403).send({ error: 'producer_only' });
      const o = await opts.orders.findById(req.params.id);
      if (!o || !(await opts.orders.listItems(o.id)).some((i) => i.producerId === u.id))
        return reply.code(404).send({ error: 'not_found' });
      if (req.body.status === 'delivered' && o.mode !== 'delivery')
        return reply.code(409).send({ error: 'bad_transition' });
      if (req.body.agentName || req.body.etaLabel)
        await opts.orders.update(o.id, {
          ...(req.body.agentName
            ? { agentName: req.body.agentName, agentPhone: req.body.agentPhone ?? null }
            : {}),
          ...(req.body.etaLabel ? { etaLabel: req.body.etaLabel } : {}),
        });
      const fresh = (await opts.orders.findById(o.id))!;
      const r = await svc.advanceProducerPart(fresh, u.id, req.body.status, {
        ...(req.body.prepMinutes ? { prepMinutes: req.body.prepMinutes } : {}),
        ...(req.body.deliveryCode ? { deliveryCode: req.body.deliveryCode } : {}),
      });
      return typeof r === 'string' ? fail(reply, r) : await producerView(r, u.id);
    },
  );

  /** Espèces : le producteur confirme avoir reçu l'argent de sa part de la commande. */
  app.post(
    '/me/producer/orders/:id/confirm-cash',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const u = await requireRole(req, 'producteur');
      if (!u) return reply.code(403).send({ error: 'producer_only' });
      const o = await opts.orders.findById(req.params.id);
      if (!o || !(await opts.orders.listItems(o.id)).some((i) => i.producerId === u.id))
        return reply.code(404).send({ error: 'not_found' });
      const r = await svc.confirmCash(o, { role: 'producer', producerId: u.id });
      return typeof r === 'string' ? fail(reply, r) : dto(r, true);
    },
  );
  /** Paiement à la livraison : le producteur règle la commission de sa part pour la valider. */
  app.post(
    '/me/producer/orders/:id/commission/pay',
    {
      preHandler: guard,
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({ method: z.enum(['wave', 'orange_money']) }),
      },
    },
    async (req, reply) => {
      const u = await requireRole(req, 'producteur');
      if (!u) return reply.code(403).send({ error: 'producer_only' });
      const o = await opts.orders.findById(req.params.id);
      if (!o || !(await opts.orders.listItems(o.id)).some((i) => i.producerId === u.id))
        return reply.code(404).send({ error: 'not_found' });
      const r = await svc.payCommission(o, u.id, req.body.method);
      if (typeof r === 'string') return fail(reply, r);
      return { paymentId: r.id, launchUrl: r.launchUrl };
    },
  );
  /** Paiement à la livraison : le producteur règle la commission de cette commande avec son crédit. */
  app.post(
    '/me/producer/orders/:id/commission/pay-credit',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const u = await requireRole(req, 'producteur');
      if (!u) return reply.code(403).send({ error: 'producer_only' });
      const o = await opts.orders.findById(req.params.id);
      if (!o || !(await opts.orders.listItems(o.id)).some((i) => i.producerId === u.id))
        return reply.code(404).send({ error: 'not_found' });
      const r = await svc.payCommissionWithCredit(o, u.id);
      if (typeof r === 'string') return fail(reply, r);
      return producerView((await opts.orders.findById(o.id)) ?? o, u.id);
    },
  );

  // ---- Crédit commission prépayé (non remboursable)
  app.get('/me/producer/commission-credit', { preHandler: guard }, async (req, reply) => {
    const u = await requireRole(req, 'producteur');
    if (!u) return reply.code(403).send({ error: 'producer_only' });
    const [balance, entries, topups, s, commissions] = await Promise.all([
      opts.credit.balance(u.id),
      opts.credit.listEntries(u.id, 100),
      opts.credit.listTopups(u.id),
      opts.settings.get(),
      opts.commissions.listForProducer(u.id),
    ]);
    const refs = new Map<string, string>();
    for (const c of commissions)
      if (entries.some((e) => e.commissionId === c.id))
        refs.set(c.id, (await opts.orders.findById(c.orderId))?.reference ?? '');
    const orderOf = new Map(commissions.map((c) => [c.id, c.orderId]));
    return {
      balanceFcfa: balance,
      lowThresholdFcfa: s.commissionCreditLowFcfa,
      commissionPercent: s.producerCommissionPercent,
      minTopupFcfa: COMMISSION_CREDIT_MIN_TOPUP_FCFA,
      maxTopupFcfa: COMMISSION_CREDIT_MAX_TOPUP_FCFA,
      /** Commandes payées à la livraison en attente de commission. */
      dueCount: commissions.filter((c) => c.status === 'due').length,
      entries: entries.map((e) => ({
        id: e.id,
        kind: e.kind,
        amountFcfa: e.amountFcfa,
        note: e.note,
        orderId: e.commissionId ? (orderOf.get(e.commissionId) ?? null) : null,
        orderReference: e.commissionId ? (refs.get(e.commissionId) ?? null) : null,
        createdAt: e.createdAt.toISOString(),
      })),
      pendingTopups: topups
        .filter((t) => t.status === 'pending')
        .slice(0, 5)
        .map((t) => ({
          id: t.id,
          amountFcfa: t.amountFcfa,
          provider: t.provider,
          createdAt: t.createdAt.toISOString(),
        })),
    };
  });
  app.post(
    '/me/producer/commission-credit/topup',
    {
      preHandler: guard,
      schema: {
        body: z.object({
          amountFcfa: z
            .number()
            .int()
            .min(COMMISSION_CREDIT_MIN_TOPUP_FCFA)
            .max(COMMISSION_CREDIT_MAX_TOPUP_FCFA),
          method: z.enum(['wave', 'orange_money']),
        }),
      },
    },
    async (req, reply) => {
      const u = await requireRole(req, 'producteur');
      if (!u) return reply.code(403).send({ error: 'producer_only' });
      const r = await svc.startTopup(u.id, req.body.amountFcfa, req.body.method);
      if (typeof r === 'string') return fail(reply, r);
      return { topupId: r.id, launchUrl: r.launchUrl };
    },
  );

  /** Livraison non effectuée : le producteur demande le remboursement de la commission. */
  app.post(
    '/me/producer/orders/:id/commission/claim',
    {
      preHandler: guard,
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({ reason: z.string().trim().min(3).max(500) }),
      },
    },
    async (req, reply) => {
      const u = await requireRole(req, 'producteur');
      if (!u) return reply.code(403).send({ error: 'producer_only' });
      const o = await opts.orders.findById(req.params.id);
      if (!o || !(await opts.orders.listItems(o.id)).some((i) => i.producerId === u.id))
        return reply.code(404).send({ error: 'not_found' });
      const r = await svc.claimCommission(o, u.id, req.body.reason);
      if (typeof r === 'string') return fail(reply, r);
      return producerView(o, u.id);
    },
  );

  // ---- Lien de confirmation envoyé par SMS à l'acheteur (public, protégé par la signature)
  const fromToken = async (token: string) => {
    const id = readCashConfirmToken(token, opts.jwtSecret);
    const o = id ? await opts.orders.findById(id) : null;
    return o && o.paymentMethod === 'cash_on_delivery' ? o : null;
  };
  const publicCash = async (o: OrderRecord) => {
    const items = await opts.orders.listItems(o.id);
    return {
      reference: o.reference,
      status: o.status,
      totalFcfa: o.totalFcfa,
      items: items.map((i) => ({ productName: i.productName, qtyKg: i.qtyKg })),
      buyerConfirmedAt: o.buyerConfirmedAt?.toISOString() ?? null,
      confirmable:
        !o.buyerConfirmedAt && ['in_transit', 'delivered', 'picked_up'].includes(o.status),
    };
  };
  const tokenSchema = { params: z.object({ token: z.string().min(10).max(200) }) };
  app.get(
    '/public/cash-confirm/:token',
    { schema: tokenSchema, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const o = await fromToken(req.params.token);
      if (!o) return reply.code(404).send({ error: 'not_found' });
      return publicCash(o);
    },
  );
  app.post(
    '/public/cash-confirm/:token',
    { schema: tokenSchema, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const o = await fromToken(req.params.token);
      if (!o) return reply.code(404).send({ error: 'not_found' });
      const r = await svc.confirmCash(o, { role: 'buyer' });
      if (typeof r === 'string') return fail(reply, r);
      return publicCash(r);
    },
  );
  app.get(
    '/me/producer/orders/:id/receipt.pdf',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const u = await requireRole(req, 'producteur');
      if (!u) return reply.code(403).send({ error: 'producer_only' });
      const o = await opts.orders.findById(req.params.id);
      if (!o || !(await opts.orders.listItems(o.id)).some((i) => i.producerId === u.id))
        return reply.code(404).send({ error: 'not_found' });
      if (o.status === 'pending_payment' || o.status === 'cancelled')
        return reply.code(409).send({ error: 'no_receipt' });
      return sendReceipt(reply, o, { kind: 'producer', producerId: u.id });
    },
  );

  // ---- US-FRA-002 (socle) · File Click & Collect du kiosque
  app.get('/me/franchise/orders', { preHandler: guard }, async (req, reply) => {
    const u = await requireRole(req, 'franchise');
    if (!u) return reply.code(403).send({ error: 'franchise_only' });
    const k = await opts.franchise.kioskOf(u.id);
    if (!k) return { kiosk: null, items: [] };
    const list = (await opts.orders.listForKiosk(k.id)).filter(
      (o) => o.status !== 'pending_payment' && o.status !== 'cancelled',
    );
    const items = [];
    for (const o of list) {
      const d = await dto(o, true);
      const readyAt =
        (await opts.orders.listEvents(o.id)).find((e) => e.status === 'ready_for_pickup')
          ?.createdAt ?? null;
      items.push({
        ...d,
        readyAt: readyAt?.toISOString() ?? null,
        overdue:
          o.status === 'ready_for_pickup' &&
          readyAt !== null &&
          Date.now() - readyAt.getTime() > 48 * 3600_000,
      });
    }
    return { kiosk: kioskDto(k), items };
  });
  app.post(
    '/me/franchise/orders/:id/ready',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const u = await requireRole(req, 'franchise');
      if (!u) return reply.code(403).send({ error: 'franchise_only' });
      const k = await opts.franchise.kioskOf(u.id);
      const o = await opts.orders.findById(req.params.id);
      if (!k || !o || o.kioskId !== k.id) return reply.code(404).send({ error: 'not_found' });
      const r = await svc.transition(o, 'ready_for_pickup', u.id, 'Reçue au kiosque');
      return typeof r === 'string' ? fail(reply, r) : dto(r, true);
    },
  );
  app.post(
    '/me/franchise/pickup',
    { preHandler: guard, schema: { body: z.object({ code: z.string().trim().min(4).max(20) }) } },
    async (req, reply) => {
      const u = await requireRole(req, 'franchise');
      if (!u) return reply.code(403).send({ error: 'franchise_only' });
      const k = await opts.franchise.kioskOf(u.id);
      if (!k) return reply.code(404).send({ error: 'no_kiosk' });
      const r = await svc.pickupByCode(k.id, req.body.code, u.id);
      if (typeof r === 'string')
        return reply.code(r === 'not_found' ? 404 : 409).send({ error: r });
      return dto(r, true);
    },
  );
};
