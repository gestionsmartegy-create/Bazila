import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryCartRepo } from '../cart/repo.js';
import { MemoryCatalogRepo, normalize, type ProductRecord } from '../catalog/repo.js';
import { MemoryNotificationsRepo } from '../notifications/repo.js';
import { MemoryCashCommissionsRepo } from '../orders/commission-repo.js';
import { cashConfirmToken } from '../orders/confirm-link.js';
import { MemoryCommissionCreditRepo } from '../orders/credit-repo.js';
import { payCashCommission } from '../orders/pay-commission.testutil.js';
import { MemoryOrdersRepo } from '../orders/repo.js';
import type { PaymentProvider } from '../payments/provider.js';
import { MemoryProducerRepo } from '../producer/repo.memory.js';
import { MemoryStorage } from '../storage/s3.js';
import { MemoryUsersRepo } from '../users/repo.js';
import { deliveryCode } from '../orders/confirm-link.js';

const env = {
  NODE_ENV: 'test' as const,
  PORT: 0,
  HOST: '127.0.0.1',
  API_PUBLIC_URL: 'http://localhost:3001',
  PWA_PUBLIC_URL: 'http://localhost:5173',
  SMS_PROVIDER: 'console' as const,
  LOG_LEVEL: 'error' as const,
  OTP_PEPPER: 'test-pepper-test-pepper-test-pepper-test',
  JWT_SECRET: 'test-jwt-secret-test-jwt-secret-test-jwt',
  OTP_EXPOSE_CODE: true,
  S3_REGION: 'garage',
  S3_BUCKET: 'bazila',
  REMEMBER_DAYS: 30,
  WAVE_PROVIDER: 'mock' as const,
};
const HOUR = 3_600_000;

/** Application en mémoire : un acheteur, deux producteurs, un admin, deux produits. */
async function setup(paymentProvider?: PaymentProvider) {
  const users = new MemoryUsersRepo();
  const catalog = new MemoryCatalogRepo([]);
  const orders = new MemoryOrdersRepo();
  const commissions = new MemoryCashCommissionsRepo();
  const credit = new MemoryCommissionCreditRepo();
  const inbox = new MemoryNotificationsRepo();
  const sent: { to: string; text: string }[] = [];
  const app = await buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async (to, text) => void sent.push({ to, text }) },
    usersRepo: users,
    storage: new MemoryStorage(),
    sessionStore: new MemorySessionStore(),
    catalogRepo: catalog,
    cartRepo: new MemoryCartRepo(),
    producerRepo: new MemoryProducerRepo(catalog, users),
    ordersRepo: orders,
    commissionsRepo: commissions,
    creditRepo: credit,
    notificationsRepo: inbox,
    ...(paymentProvider ? { paymentProvider } : {}),
  });
  await app.ready();
  let n = 0;
  const reg = async (first: string, role: string) => {
    const phone = `+2217750000${++n}`;
    const onb = await signOnboardingToken({ phone, isNewUser: true }, env.JWT_SECRET);
    const r = await app.inject({
      method: 'POST',
      url: '/v1/register',
      headers: { authorization: `Bearer ${onb}` },
      payload: { firstName: first, lastName: 'Test', language: 'fr', role },
    });
    return {
      auth: { authorization: `Bearer ${r.json().accessToken}` } as Record<string, string>,
      id: r.json().user.id as string,
      phone,
    };
  };
  const buyer = await reg('Fatou', 'acheteur');
  const modou = await reg('Modou', 'producteur');
  const aminata = await reg('Aminata', 'producteur');
  const staff = await reg('Awa', 'acheteur');
  await users.addRole(staff.id, 'admin');
  const boss = await reg('Ndeye', 'acheteur');
  await users.addRole(boss.id, 'super_admin');
  const product = (id: string, p: { id: string }, name: string): ProductRecord => ({
    id,
    producerId: p.id,
    name,
    searchName: normalize(name),
    category: 'legumes',
    description: null,
    pricePerKg: 1000,
    quantityKg: 100,
    minOrderKg: 1,
    deliveryAvailable: true,
    pickupAvailable: true,
    deliveryDelay: '24–48h',
    photoKeys: [],
    status: 'active',
    ratingAvgX10: null,
    ratingCount: 0,
    createdAt: new Date(),
    producer: {
      id: p.id,
      firstName: name,
      lastName: 'Test',
      region: 'dakar',
      commune: 'Niayes',
      isCertified: false,
      isVerified: false,
      memberSince: new Date(),
      avatarKey: null,
    },
  });
  catalog.products.push(product('tom', modou, 'Tomates'), product('man', aminata, 'Mangues'));
  await app.inject({
    method: 'POST',
    url: '/v1/me/addresses',
    headers: buyer.auth,
    payload: {
      label: 'Maison',
      type: 'home',
      region: 'dakar',
      department: 'Dakar',
      line: 'Villa 12, Cité Keur Gorgui, Dakar',
      contactPhone: '+221771234567',
      isDefault: true,
    },
  });
  /** Commande payée à la livraison ; 10 kg à 1 000 FCFA par produit → commission 500 FCFA (5 %). */
  const order = async (productIds: string[], method = 'cash_on_delivery') => {
    await app.inject({ method: 'DELETE', url: '/v1/me/cart', headers: buyer.auth });
    await app.inject({
      method: 'POST',
      url: '/v1/me/cart/merge',
      headers: buyer.auth,
      payload: { items: productIds.map((productId) => ({ productId, qtyKg: 10 })) },
    });
    await app.inject({
      method: 'PATCH',
      url: '/v1/me/cart',
      headers: buyer.auth,
      payload: { mode: 'delivery' },
    });
    const r = await app.inject({
      method: 'POST',
      url: '/v1/me/orders/checkout',
      headers: buyer.auth,
      payload: { method },
    });
    expect(r.statusCode, r.body).toBe(201);
    return r.json().order as { id: string; reference: string };
  };
  const step = (id: string, who: { auth: Record<string, string> }, status: string) =>
    app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${id}/status`,
      headers: who.auth,
      payload: { status, deliveryCode: deliveryCode(id, env.JWT_SECRET) },
    });
  const deliver = async (id: string, who: { auth: Record<string, string> }) => {
    for (const s of ['preparing', 'in_transit', 'delivered'])
      expect((await step(id, who, s)).statusCode).toBe(200);
  };
  const inboxOf = async (who: { auth: Record<string, string> }) =>
    (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: who.auth })).json().items as {
      title: string;
      body: string;
    }[];
  const commissionOf = async (orderId: string, producerId: string) =>
    (await commissions.find(orderId, producerId))!;
  const stock = async (id: string) => (await catalog.findById(id))!.quantityKg;
  /** Recharge du crédit commission via le simulateur (jamais un vrai encaisseur). */
  const topup = async (
    who: { auth: Record<string, string> },
    amountFcfa: number,
    outcome: 'succeeded' | 'failed' = 'succeeded',
  ) => {
    const r = await app.inject({
      method: 'POST',
      url: '/v1/me/producer/commission-credit/topup',
      headers: who.auth,
      payload: { amountFcfa, method: 'wave' },
    });
    expect(r.statusCode, r.body).toBe(200);
    const { topupId } = r.json() as { topupId: string };
    const settle = await app.inject({
      method: 'POST',
      url: `/v1/payments/mock/${topupId}/settle`,
      headers: who.auth,
      payload: { outcome },
    });
    expect(settle.statusCode, settle.body).toBe(200);
    return { topupId, redirect: settle.json().redirect as string };
  };
  const creditOf = async (who: { auth: Record<string, string> }) =>
    (
      await app.inject({
        method: 'GET',
        url: '/v1/me/producer/commission-credit',
        headers: who.auth,
      })
    ).json() as {
      balanceFcfa: number;
      dueCount: number;
      entries: { kind: string; amountFcfa: number; orderReference: string | null }[];
    };
  return {
    app,
    credit,
    boss,
    topup,
    creditOf,
    orders,
    commissions,
    sent,
    buyer,
    modou,
    aminata,
    staff,
    order,
    step,
    deliver,
    inboxOf,
    commissionOf,
    stock,
  };
}

describe('paiement à la livraison : commission réglée par le producteur', () => {
  it('sans paiement dans le délai, la commande est annulée, le stock rendu, l’acheteur prévenu', async () => {
    const t = await setup();
    const o = await t.order(['tom']);
    expect(await t.stock('tom')).toBe(90);
    const c = await t.commissionOf(o.id, t.modou.id);
    expect(c).toMatchObject({ amountFcfa: 500, status: 'due' });
    // 6 h par défaut pour payer
    expect(c.dueBy.getTime() - c.createdAt.getTime()).toBeGreaterThan(5.9 * HOUR);
    expect(t.sent.some((s) => s.to === t.modou.phone && s.text.includes('Payez 500 FCFA'))).toBe(
      true,
    );
    // Avant l'échéance : rien ne bouge
    expect(await t.app.orderService.expireCommissions()).toBe(0);
    c.dueBy = new Date(Date.now() - 1000);
    expect(await t.app.orderService.expireCommissions()).toBe(1);
    const mine = (
      await t.app.inject({ method: 'GET', url: `/v1/me/orders/${o.id}`, headers: t.buyer.auth })
    ).json();
    expect(mine.status).toBe('cancelled');
    expect(await t.stock('tom')).toBe(100);
    expect((await t.commissionOf(o.id, t.modou.id)).status).toBe('void');
    expect((await t.inboxOf(t.buyer))[0]!.body).toContain("n'a pas validé la commande");
    expect(t.sent.at(-1)).toMatchObject({ to: t.buyer.phone });
    // Un paiement qui arrive trop tard est remboursé, pas encaissé pour rien
    const late = await t.commissions.createPayment({
      commissionId: c.id,
      provider: 'mock',
      providerRef: null,
      status: 'pending',
      amountFcfa: 500,
      launchUrl: null,
    });
    await t.app.orderService.settleCommissionPayment(late, 'succeeded');
    expect((await t.commissionOf(o.id, t.modou.id)).status).toBe('to_refund');
    expect((await t.inboxOf(t.modou))[0]!.title).toBe('Commission à rembourser');
    // Plus rien à payer sur une commande annulée
    const again = await t.app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${o.id}/commission/pay`,
      headers: t.modou.auth,
      payload: { method: 'wave' },
    });
    expect(again.statusCode).toBe(409);
  });

  it('deux producteurs : celui qui ne paie pas fait annuler, celui qui a payé est remboursé', async () => {
    const t = await setup();
    const o = await t.order(['tom', 'man']);
    await payCashCommission(t.app, o.id, t.modou.auth);
    expect((await t.step(o.id, t.modou, 'preparing')).statusCode).toBe(200);
    expect((await t.step(o.id, t.aminata, 'preparing')).json().error).toBe('commission_due');
    (await t.commissionOf(o.id, t.aminata.id)).dueBy = new Date(Date.now() - 1000);
    expect(await t.app.orderService.expireCommissions()).toBe(1);
    expect((await t.commissionOf(o.id, t.modou.id)).status).toBe('to_refund');
    expect((await t.commissionOf(o.id, t.aminata.id)).status).toBe('void');
    expect((await t.inboxOf(t.modou))[0]!.body).toContain(
      'La commission payée vous sera remboursée',
    );
  });

  it('commande annulée par l’acheteur après validation : la commission est à rembourser', async () => {
    const t = await setup();
    const o = await t.order(['tom']);
    await payCashCommission(t.app, o.id, t.modou.auth);
    const c = await t.app.inject({
      method: 'POST',
      url: `/v1/me/orders/${o.id}/cancel`,
      headers: t.buyer.auth,
    });
    expect(c.json().status).toBe('cancelled');
    expect((await t.commissionOf(o.id, t.modou.id)).status).toBe('to_refund');
  });

  it('paiement échoué : la commande reste à valider ; un autre producteur ne peut pas payer à sa place', async () => {
    const t = await setup();
    const o = await t.order(['tom']);
    await payCashCommission(t.app, o.id, t.modou.auth, 'failed');
    expect((await t.commissionOf(o.id, t.modou.id)).status).toBe('due');
    const other = await t.app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${o.id}/commission/pay`,
      headers: t.aminata.auth,
      payload: { method: 'wave' },
    });
    expect(other.statusCode).toBe(404);
    // Nouvelle tentative : nouvelle session, puis succès
    await payCashCommission(t.app, o.id, t.modou.auth);
    expect((await t.commissionOf(o.id, t.modou.id)).status).toBe('paid');
    expect((await t.inboxOf(t.buyer))[0]!.body).toContain('a validé votre commande');
    // Déjà réglée : pas de second paiement
    const twice = await t.app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${o.id}/commission/pay`,
      headers: t.modou.auth,
      payload: { method: 'wave' },
    });
    expect(twice.json().error).toBe('commission_not_due');
  });

  it('paiement Wave ou Orange Money : pas de commission à régler', async () => {
    const t = await setup();
    await t.order(['tom'], 'wave');
    expect(t.commissions.rows).toHaveLength(0);
  });

  it('lien SMS : l’acheteur confirme la réception sans se connecter', async () => {
    const t = await setup();
    const o = await t.order(['tom']);
    await payCashCommission(t.app, o.id, t.modou.auth);
    const token = cashConfirmToken(o.id, env.JWT_SECRET);
    // Jeton falsifié ou commande inconnue : rien
    for (const bad of [`${o.id}.AAAAAAAAAAAAAAAAAAAAAA`, 'nimporte.quoi-du-tout'])
      expect(
        (await t.app.inject({ method: 'GET', url: `/v1/public/cash-confirm/${bad}` })).statusCode,
      ).toBe(404);
    // Pas encore en route : pas confirmable
    const early = (
      await t.app.inject({ method: 'GET', url: `/v1/public/cash-confirm/${token}` })
    ).json();
    expect(early).toMatchObject({ reference: o.reference, confirmable: false });
    expect(JSON.stringify(early)).not.toContain('Keur Gorgui');
    await t.deliver(o.id, t.modou);
    const link = t.sent.find((s) => s.to === t.buyer.phone && s.text.includes('/c/'))!;
    expect(link.text).toContain(`http://localhost:5173/c/${token}`);
    expect(
      (await t.app.inject({ method: 'GET', url: `/v1/public/cash-confirm/${token}` })).json()
        .confirmable,
    ).toBe(true);
    const ok = await t.app.inject({ method: 'POST', url: `/v1/public/cash-confirm/${token}` });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toMatchObject({ confirmable: false });
    expect(ok.json().buyerConfirmedAt).not.toBeNull();
    expect((await t.orders.findById(o.id))!.buyerConfirmedAt).not.toBeNull();
    // La commission reste acquise
    expect((await t.commissionOf(o.id, t.modou.id)).status).toBe('paid');
  });

  it('relances : 24 h puis 72 h après la livraison, deux au plus', async () => {
    const t = await setup();
    const o = await t.order(['tom']);
    await payCashCommission(t.app, o.id, t.modou.auth);
    await t.deliver(o.id, t.modou);
    expect(await t.app.orderService.remindBuyers()).toBe(0);
    const rec = (await t.orders.findById(o.id))!;
    rec.deliveredAt = new Date(Date.now() - 25 * HOUR);
    expect(await t.app.orderService.remindBuyers()).toBe(1);
    expect(await t.app.orderService.remindBuyers()).toBe(0);
    expect((await t.inboxOf(t.buyer))[0]!.title).toBe('Avez-vous reçu votre commande ?');
    expect(t.sent.at(-1)!.text).toContain('avez-vous bien reçu');
    rec.deliveredAt = new Date(Date.now() - 73 * HOUR);
    expect(await t.app.orderService.remindBuyers()).toBe(1);
    rec.deliveredAt = new Date(Date.now() - 300 * HOUR);
    expect(await t.app.orderService.remindBuyers()).toBe(0);
  });

  it('réclamation du producteur : livraison non effectuée → décision de l’équipe → remboursement', async () => {
    const t = await setup();
    const o = await t.order(['tom']);
    // Pas de réclamation sur une commission non réglée
    const claim = (id: string) =>
      t.app.inject({
        method: 'POST',
        url: `/v1/me/producer/orders/${id}/commission/claim`,
        headers: t.modou.auth,
        payload: { reason: 'Client absent, colis rapporté' },
      });
    expect((await claim(o.id)).json().error).toBe('commission_not_due');
    await payCashCommission(t.app, o.id, t.modou.auth);
    await t.step(o.id, t.modou, 'preparing');
    await t.step(o.id, t.modou, 'in_transit');
    const r = await claim(o.id);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().commission).toMatchObject({ status: 'claimed' });
    const c = await t.commissionOf(o.id, t.modou.id);

    // L'équipe voit la réclamation ; un acheteur n'a pas accès
    expect(
      (
        await t.app.inject({
          method: 'GET',
          url: '/v1/admin/cash-commissions',
          headers: t.buyer.auth,
        })
      ).statusCode,
    ).toBe(403);
    const list = (
      await t.app.inject({
        method: 'GET',
        url: '/v1/admin/cash-commissions',
        headers: t.staff.auth,
      })
    ).json();
    expect(list.counts.reclamations).toBe(1);
    expect(list.items[0]).toMatchObject({
      reference: o.reference,
      amountFcfa: 500,
      claimReason: 'Client absent, colis rapporté',
      producer: { name: 'Modou Test' },
    });
    const ok = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/cash-commissions/${c.id}/decision`,
      headers: t.staff.auth,
      payload: { approve: true },
    });
    expect(ok.json().status).toBe('to_refund');
    // Décision déjà prise : pas une seconde fois
    expect(
      (
        await t.app.inject({
          method: 'POST',
          url: `/v1/admin/cash-commissions/${c.id}/decision`,
          headers: t.staff.auth,
          payload: { approve: false },
        })
      ).statusCode,
    ).toBe(409);
    const done = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/cash-commissions/${c.id}/refunded`,
      headers: t.staff.auth,
      payload: { ref: 'WAVE-123456' },
    });
    expect(done.json()).toMatchObject({ status: 'refunded', refundRef: 'WAVE-123456' });
    expect((await t.inboxOf(t.modou))[0]!.title).toBe('Commission remboursée');
    expect(t.sent.at(-1)).toMatchObject({ to: t.modou.phone });
  });

  it('réclamation rejetée, et impossible une fois que l’acheteur a confirmé la réception', async () => {
    const t = await setup();
    const o = await t.order(['tom']);
    await payCashCommission(t.app, o.id, t.modou.auth);
    await t.deliver(o.id, t.modou);
    const claim = () =>
      t.app.inject({
        method: 'POST',
        url: `/v1/me/producer/orders/${o.id}/commission/claim`,
        headers: t.modou.auth,
        payload: { reason: 'Pas livré' },
      });
    expect((await claim()).statusCode).toBe(200);
    const c = await t.commissionOf(o.id, t.modou.id);
    const no = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/cash-commissions/${c.id}/decision`,
      headers: t.staff.auth,
      payload: { approve: false, note: "L'acheteur a bien été livré" },
    });
    expect(no.json().status).toBe('paid');
    expect((await t.inboxOf(t.modou))[0]!.title).toBe('Réclamation refusée');
    await t.app.inject({
      method: 'POST',
      url: `/v1/me/orders/${o.id}/confirm-receipt`,
      headers: t.buyer.auth,
    });
    expect((await claim()).json().error).toBe('buyer_confirmed');
  });

  it('solde du producteur : la commission réglée n’est pas reprise une seconde fois', async () => {
    const t = await setup();
    const revenue = async () =>
      (
        await t.app.inject({
          method: 'GET',
          url: '/v1/me/producer/revenue',
          headers: t.modou.auth,
        })
      ).json().balanceFcfa as number;
    // Vente Wave livrée : 10 000 − 5 % = 9 500 FCFA au solde
    const w = await t.order(['tom'], 'wave');
    const pay = (
      await t.app.inject({
        method: 'POST',
        url: `/v1/me/orders/${w.id}/pay`,
        headers: t.buyer.auth,
      })
    ).json();
    await t.app.inject({
      method: 'POST',
      url: `/v1/payments/mock/${pay.paymentId}/settle`,
      headers: t.buyer.auth,
      payload: { outcome: 'succeeded' },
    });
    await t.deliver(w.id, t.modou);
    expect(await revenue()).toBe(9500);
    // Vente en espèces, commission réglée, double confirmation : le solde ne bouge pas
    const o = await t.order(['tom']);
    await payCashCommission(t.app, o.id, t.modou.auth);
    await t.deliver(o.id, t.modou);
    await t.app.inject({
      method: 'POST',
      url: `/v1/me/orders/${o.id}/confirm-receipt`,
      headers: t.buyer.auth,
    });
    await t.app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${o.id}/confirm-cash`,
      headers: t.modou.auth,
    });
    expect(await revenue()).toBe(9500);
  });
});

describe('paiement à la livraison : commission réglée par webhook', () => {
  it('le webhook de l’encaisseur valide la commande du producteur', async () => {
    /** Encaisseur factice nommé « wave » : sessions locales, notifications en JSON clair. */
    const fake: PaymentProvider = {
      name: 'wave',
      async createCheckout(input) {
        return { providerRef: `sess_${input.paymentId}`, launchUrl: 'https://pay.example/x' };
      },
      parseWebhook(_h, raw) {
        const b = JSON.parse(raw) as { ref: string; amount: number };
        return { providerRef: b.ref, amountFcfa: b.amount, status: 'succeeded' };
      },
    };
    const t = await setup(fake);
    const o = await t.order(['tom']);
    const pay = await t.app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${o.id}/commission/pay`,
      headers: t.modou.auth,
      payload: { method: 'wave' },
    });
    expect(pay.json().launchUrl).toBe('https://pay.example/x');
    const ref = `sess_${pay.json().paymentId}`;
    const hook = (amount: number) =>
      t.app.inject({
        method: 'POST',
        url: '/v1/payments/wave/webhook',
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({ ref, amount }),
      });
    // Montant différent : ignoré
    await hook(100);
    expect((await t.commissionOf(o.id, t.modou.id)).status).toBe('due');
    await hook(500);
    expect((await t.commissionOf(o.id, t.modou.id)).status).toBe('paid');
    // Rejoué : idempotent
    await hook(500);
    expect((await t.commissionOf(o.id, t.modou.id)).paidVia).toBe('wave');
    expect((await t.step(o.id, t.modou, 'preparing')).statusCode).toBe(200);
  });
});

describe('suivi : temps de préparation annoncé par le producteur', () => {
  it('« prête vers » suit la part la plus lente et apparaît chez l’acheteur', async () => {
    const t = await setup();
    const o = await t.order(['tom', 'man'], 'wave');
    const pay = (
      await t.app.inject({
        method: 'POST',
        url: `/v1/me/orders/${o.id}/pay`,
        headers: t.buyer.auth,
      })
    ).json();
    await t.app.inject({
      method: 'POST',
      url: `/v1/payments/mock/${pay.paymentId}/settle`,
      headers: t.buyer.auth,
      payload: { outcome: 'succeeded' },
    });
    const prepare = (who: { auth: Record<string, string> }, prepMinutes: number) =>
      t.app.inject({
        method: 'POST',
        url: `/v1/me/producer/orders/${o.id}/status`,
        headers: who.auth,
        payload: { status: 'preparing', prepMinutes },
      });
    const before = Date.now();
    expect((await prepare(t.modou, 120)).statusCode).toBe(200);
    expect((await prepare(t.aminata, 30)).statusCode).toBe(200);
    const view = (
      await t.app.inject({ method: 'GET', url: `/v1/me/orders/${o.id}`, headers: t.buyer.auth })
    ).json();
    const ready = new Date(view.readyBy).getTime() - before;
    // La part de Modou (2 h) fixe l'heure, pas celle d'Aminata (30 min)
    expect(ready).toBeGreaterThanOrEqual(120 * 60_000 - 1000);
    expect(ready).toBeLessThan(121 * 60_000);
    // Hors bornes : refusé
    const bad = await t.app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${o.id}/status`,
      headers: t.modou.auth,
      payload: { status: 'in_transit', prepMinutes: 1 },
    });
    expect(bad.statusCode).toBe(400);
  });

  it('une seule part : l’acheteur est prévenu de l’heure prévue', async () => {
    const t = await setup();
    const o = await t.order(['tom']);
    await payCashCommission(t.app, o.id, t.modou.auth);
    await t.app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${o.id}/status`,
      headers: t.modou.auth,
      payload: { status: 'preparing', prepMinutes: 45 },
    });
    expect((await t.inboxOf(t.buyer))[0]!.body).toMatch(/prête vers \d{1,2}h\d{2}/);
  });
});

describe('crédit commission prépayé', () => {
  it('recharge en montant libre (minimum technique), crédit ajouté une seule fois', async () => {
    const t = await setup();
    const tooSmall = await t.app.inject({
      method: 'POST',
      url: '/v1/me/producer/commission-credit/topup',
      headers: t.modou.auth,
      payload: { amountFcfa: 50, method: 'wave' },
    });
    expect(tooSmall.statusCode).toBe(400);
    const { topupId, redirect } = await t.topup(t.modou, 1234);
    expect(redirect).toBe('/producer/credit?topup=success');
    expect((await t.creditOf(t.modou)).balanceFcfa).toBe(1234);
    // Second règlement (webhook rejoué) : rien de plus
    await t.app.inject({
      method: 'POST',
      url: `/v1/payments/mock/${topupId}/settle`,
      headers: t.modou.auth,
      payload: { outcome: 'succeeded' },
    });
    expect((await t.creditOf(t.modou)).balanceFcfa).toBe(1234);
    // Recharge refusée : pas de crédit
    await t.topup(t.modou, 500, 'failed');
    expect((await t.creditOf(t.modou)).balanceFcfa).toBe(1234);
    // Un autre producteur ne voit pas la recharge de Modou
    const other = await t.app.inject({
      method: 'GET',
      url: `/v1/payments/mock/${topupId}`,
      headers: t.aminata.auth,
    });
    expect(other.statusCode).toBe(404);
  });

  it('crédit suffisant : commission prélevée, commande validée tout de suite', async () => {
    const t = await setup();
    await t.topup(t.modou, 1000);
    const o = await t.order(['tom']);
    expect(await t.commissionOf(o.id, t.modou.id)).toMatchObject({
      status: 'paid',
      paidVia: 'credit',
    });
    const view = await t.app.inject({
      method: 'GET',
      url: `/v1/me/producer/orders/${o.id}`,
      headers: t.modou.auth,
    });
    expect(view.json().address).not.toBeNull();
    expect(view.json().commission).toMatchObject({ status: 'paid', paidVia: 'credit' });
    expect((await t.step(o.id, t.modou, 'preparing')).statusCode).toBe(200);
    const c = await t.creditOf(t.modou);
    expect(c.balanceFcfa).toBe(500);
    expect(c.entries[0]).toMatchObject({
      kind: 'debit',
      amountFcfa: -500,
      orderReference: o.reference,
    });
    // Pas de SMS « Payez … » : la commande est déjà validée
    expect(t.sent.some((s) => s.to === t.modou.phone && s.text.includes('Payez 500'))).toBe(false);
  });

  it('crédit insuffisant : flux habituel, puis la recharge valide la commande en attente', async () => {
    const t = await setup();
    await t.topup(t.modou, 200);
    const o = await t.order(['tom']);
    expect((await t.commissionOf(o.id, t.modou.id)).status).toBe('due');
    expect((await t.creditOf(t.modou)).dueCount).toBe(1);
    const payCredit = await t.app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${o.id}/commission/pay-credit`,
      headers: t.modou.auth,
    });
    expect(payCredit.statusCode).toBe(409);
    expect(payCredit.json().error).toBe('credit_insufficient');
    await t.topup(t.modou, 300);
    expect(await t.commissionOf(o.id, t.modou.id)).toMatchObject({
      status: 'paid',
      paidVia: 'credit',
    });
    expect((await t.creditOf(t.modou)).balanceFcfa).toBe(0);
    expect((await t.inboxOf(t.buyer)).some((n) => n.body.includes('a validé votre commande'))).toBe(
      true,
    );
  });

  it('régler la commission d’une commande avec le crédit, depuis la commande', async () => {
    const t = await setup();
    await t.topup(t.modou, 300);
    const o = await t.order(['tom']);
    expect((await t.commissionOf(o.id, t.modou.id)).status).toBe('due');
    // Ajout manuel (sans recharge) puis bouton « payer avec mon crédit »
    await t.credit.addEntry({
      producerId: t.modou.id,
      amountFcfa: 200,
      kind: 'adjustment',
      commissionId: null,
      topupId: null,
      dedupeKey: null,
      note: 'test',
      byUserId: null,
    });
    const pay = await t.app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${o.id}/commission/pay-credit`,
      headers: t.modou.auth,
    });
    expect(pay.statusCode, pay.body).toBe(200);
    expect(pay.json().commission).toMatchObject({ status: 'paid', paidVia: 'credit' });
    expect(pay.json().address).not.toBeNull();
    const again = await t.app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${o.id}/commission/pay-credit`,
      headers: t.modou.auth,
    });
    expect(again.json().error).toBe('commission_not_due');
    expect((await t.creditOf(t.modou)).balanceFcfa).toBe(0);
  });

  it('commande annulée : commission rendue sur le crédit, pas de remboursement manuel', async () => {
    const t = await setup();
    await t.topup(t.modou, 1000);
    const o = await t.order(['tom']);
    const cancel = await t.app.inject({
      method: 'POST',
      url: `/v1/me/orders/${o.id}/cancel`,
      headers: t.buyer.auth,
    });
    expect(cancel.statusCode, cancel.body).toBe(200);
    expect(await t.commissionOf(o.id, t.modou.id)).toMatchObject({
      status: 'refunded',
      refundRef: 'crédit commission',
    });
    const c = await t.creditOf(t.modou);
    expect(c.balanceFcfa).toBe(1000);
    expect(c.entries[0]).toMatchObject({ kind: 'refund', amountFcfa: 500 });
    expect((await t.inboxOf(t.modou)).some((n) => n.body.includes('rendue sur votre crédit'))).toBe(
      true,
    );
  });

  it('réclamation acceptée : commission recréditée', async () => {
    const t = await setup();
    await t.topup(t.modou, 500);
    const o = await t.order(['tom']);
    await t.deliver(o.id, t.modou);
    const claim = await t.app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${o.id}/commission/claim`,
      headers: t.modou.auth,
      payload: { reason: 'Acheteur absent' },
    });
    expect(claim.statusCode, claim.body).toBe(200);
    const c = await t.commissionOf(o.id, t.modou.id);
    const r = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/cash-commissions/${c.id}/decision`,
      headers: t.staff.auth,
      payload: { approve: true },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ status: 'refunded', refundRef: 'crédit commission' });
    expect((await t.creditOf(t.modou)).balanceFcfa).toBe(500);
  });

  it('alerte crédit bas (notification + SMS) quand le solde passe sous le seuil', async () => {
    const t = await setup();
    await t.topup(t.modou, 1200); // seuil par défaut : 1 000 FCFA
    await t.order(['tom']); // −500 → 700
    expect(
      (await t.inboxOf(t.modou)).some((n) => n.body.includes('crédit commission est bas')),
    ).toBe(true);
    const alerts = () => t.sent.filter((s) => s.to === t.modou.phone && s.text.includes('est bas'));
    expect(alerts()).toHaveLength(1);
    await t.order(['tom']); // 700 → 200 : déjà sous le seuil, pas de nouvelle alerte
    expect(alerts()).toHaveLength(1);
  });

  it('administration : soldes, historique, ajustement avec motif, journalisé', async () => {
    const t = await setup();
    await t.topup(t.modou, 800);
    const adjust = (headers: Record<string, string>, payload: object) =>
      t.app.inject({
        method: 'POST',
        url: `/v1/admin/commission-credit/${t.modou.id}/adjust`,
        headers,
        payload,
      });
    // Un admin sans le droit de valider les paiements ne peut pas ajuster
    expect(
      (await adjust(t.staff.auth, { amountFcfa: 100, reason: 'Test droits' })).statusCode,
    ).toBe(403);
    expect((await adjust(t.boss.auth, { amountFcfa: 100, reason: '' })).statusCode).toBe(400);
    expect((await adjust(t.boss.auth, { amountFcfa: 0, reason: 'Montant nul' })).statusCode).toBe(
      400,
    );
    expect(
      (await adjust(t.boss.auth, { amountFcfa: -900, reason: 'Trop retiré' })).statusCode,
    ).toBe(409);
    const ok = await adjust(t.boss.auth, { amountFcfa: -300, reason: 'Recharge en double' });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().balanceFcfa).toBe(500);
    const list = await t.app.inject({
      method: 'GET',
      url: '/v1/admin/commission-credit',
      headers: t.staff.auth,
    });
    expect(list.json().items).toEqual([
      expect.objectContaining({ producerId: t.modou.id, balanceFcfa: 500 }),
    ]);
    const detail = await t.app.inject({
      method: 'GET',
      url: `/v1/admin/commission-credit/${t.modou.id}`,
      headers: t.staff.auth,
    });
    expect(detail.json().entries[0]).toMatchObject({
      kind: 'adjustment',
      amountFcfa: -300,
      note: 'Recharge en double',
      by: 'Ndeye Test',
    });
    expect(detail.json().topups[0]).toMatchObject({ amountFcfa: 800, status: 'succeeded' });
    const audit = await t.app.inject({
      method: 'GET',
      url: '/v1/admin/audit?action=commission_credit',
      headers: t.boss.auth,
    });
    expect(audit.statusCode, audit.body).toBe(200);
    expect(audit.json().items[0]).toMatchObject({ action: 'commission_credit_adjusted' });
  });
});
