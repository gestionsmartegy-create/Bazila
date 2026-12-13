import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryCartRepo } from '../cart/repo.js';
import { MemoryCatalogRepo, normalize, type ProductRecord } from '../catalog/repo.js';
import { MemoryDisputesRepo } from '../disputes/repo.js';
import { MemoryNotificationsRepo } from '../notifications/repo.js';
import { MemoryOrdersRepo } from '../orders/repo.js';
import { payCashCommission } from '../orders/pay-commission.testutil.js';
import { MemoryProducerRepo } from '../producer/repo.memory.js';
import { MemoryStorage } from '../storage/s3.js';
import { MemoryUsersRepo } from '../users/repo.js';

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
  PAYMENT_PROVIDER: 'mock' as const,
};
const users = new MemoryUsersRepo();
const catalog = new MemoryCatalogRepo([]);

const mails: {
  to: string;
  subject: string;
  attachments?: { filename: string; content: Buffer }[];
}[] = [];

describe('espèces : double confirmation, solde producteur et reçus PDF', () => {
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async () => {} },
    usersRepo: users,
    storage: new MemoryStorage(),
    sessionStore: new MemorySessionStore(),
    catalogRepo: catalog,
    cartRepo: new MemoryCartRepo(),
    producerRepo: new MemoryProducerRepo(catalog, users),
    ordersRepo: new MemoryOrdersRepo(),
    disputesRepo: new MemoryDisputesRepo(),
    notificationsRepo: new MemoryNotificationsRepo(),
    email: {
      send: async (to, subject, _body, _html, attachments) => {
        mails.push({ to, subject, ...(attachments ? { attachments } : {}) });
      },
    },
  });
  let buyer: Record<string, string> = {},
    producer: Record<string, string> = {},
    admin: Record<string, string> = {},
    superAdmin: Record<string, string> = {},
    orderId = '';
  beforeAll(async () => {
    const app = await appP;
    await app.ready();
    const reg = async (phone: string, first: string, role: string) => {
      const onb = await signOnboardingToken({ phone, isNewUser: true }, env.JWT_SECRET);
      const r = await app.inject({
        method: 'POST',
        url: '/v1/register',
        headers: { authorization: `Bearer ${onb}` },
        payload: { firstName: first, lastName: 'Test', language: 'fr', role },
      });
      return {
        auth: { authorization: `Bearer ${r.json().accessToken}` },
        id: r.json().user.id as string,
      };
    };
    const b = await reg('+221779000001', 'Fatou', 'acheteur');
    buyer = b.auth;
    const p = await reg('+221779000002', 'Modou', 'producteur');
    producer = p.auth;
    const a = await reg('+221779000003', 'Admin', 'acheteur');
    await users.addRole(a.id, 'admin');
    admin = a.auth;
    const s = await reg('+221779000004', 'Awa', 'acheteur');
    await users.addRole(s.id, 'super_admin');
    superAdmin = s.auth;
    const prod: ProductRecord = {
      id: 'p1',
      producerId: p.id,
      name: 'Tomates fraîches',
      searchName: normalize('Tomates fraîches'),
      category: 'legumes',
      description: null,
      pricePerKg: 500,
      quantityKg: 1000,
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
        firstName: 'Modou',
        lastName: 'Test',
        region: 'thies',
        commune: 'Thiès',
        isCertified: false,
        isVerified: false,
        memberSince: new Date(),
        avatarKey: null,
      },
    };
    catalog.products.push(prod);
    await users.update(p.id, { region: 'thies' });
    await app.inject({
      method: 'POST',
      url: '/v1/me/addresses',
      headers: buyer,
      payload: {
        label: 'Maison',
        type: 'home',
        region: 'dakar',
        department: 'Dakar',
        line: 'Villa 12, Cité Keur Gorgui, Dakar',
        isDefault: true,
      },
    });
    await app.inject({
      method: 'POST',
      url: '/v1/me/cart/merge',
      headers: buyer,
      payload: { items: [{ productId: 'p1', qtyKg: 40 }] },
    });
    await app.inject({
      method: 'PATCH',
      url: '/v1/me/cart',
      headers: buyer,
      payload: { mode: 'delivery' },
    });
    const co = await app.inject({
      method: 'POST',
      url: '/v1/me/orders/checkout',
      headers: buyer,
      payload: { method: 'cash_on_delivery' },
    });
    orderId = co.json().order.id;
    await payCashCommission(app, orderId, producer);
    for (const status of ['preparing', 'in_transit'])
      await app.inject({
        method: 'POST',
        url: `/v1/me/producer/orders/${orderId}/status`,
        headers: producer,
        payload: { status },
      });
  });
  afterAll(async () => (await appP).close());

  const order = async () =>
    (
      await (await appP).inject({ method: 'GET', url: `/v1/me/orders/${orderId}`, headers: buyer })
    ).json();
  const revenue = async () =>
    (
      await (
        await appP
      ).inject({ method: 'GET', url: '/v1/me/producer/revenue', headers: producer })
    ).json();

  it("l'espèce n'est payée qu'une fois l'acheteur ET le producteur d'accord", async () => {
    const app = await appP;
    expect((await order()).cash).toMatchObject({ buyerConfirmedAt: null, settled: false });
    // Personne d'autre ne confirme à leur place
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/me/producer/orders/${orderId}/confirm-cash`,
          headers: buyer,
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/me/orders/${orderId}/confirm-receipt`,
          headers: producer,
        })
      ).statusCode,
    ).toBe(404);

    // Le producteur confirme d'abord : la commande reste en attente de l'acheteur
    const p = await app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${orderId}/confirm-cash`,
      headers: producer,
    });
    expect(p.statusCode, p.body).toBe(200);
    expect(p.json().cash.settled).toBe(false);
    expect(p.json().payment.status).toBe('pending');
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: buyer })).json().items[0]
        .title,
    ).toBe('Confirmez la réception de votre commande');
    // Livrée mais l'acheteur n'a pas confirmé : rien n'est crédité, tout est en attente
    expect((await revenue()).balanceFcfa).toBe(0);

    // L'acheteur confirme : la commande passe livrée et l'espèce est validée
    const b = await app.inject({
      method: 'POST',
      url: `/v1/me/orders/${orderId}/confirm-receipt`,
      headers: buyer,
    });
    expect(b.statusCode, b.body).toBe(200);
    expect(b.json()).toMatchObject({ status: 'delivered', cash: { settled: true } });
    expect(b.json().payment.status).toBe('succeeded');
    expect(b.json().events.map((e: { note: string | null }) => e.note)).toContain(
      "Paiement espèces validé par l'acheteur et le producteur",
    );
    // Idempotent
    const again = await app.inject({
      method: 'POST',
      url: `/v1/me/orders/${orderId}/confirm-receipt`,
      headers: buyer,
    });
    expect(again.json().cash.buyerConfirmedAt).toBe(b.json().cash.buyerConfirmedAt);

    // Le producteur a déjà l'argent : son solde n'est pas crédité du brut, seule la commission est due
    const r = await revenue();
    expect(r.cashCollectedFcfa).toBe(20000);
    expect(r.earnedTotalFcfa).toBe(19000);
    expect(r.balanceFcfa).toBe(0);
  });

  it('deux producteurs : chacun confirme ses espèces dès que SA part est en route', async () => {
    const app = await appP;
    const onb = await signOnboardingToken(
      { phone: '+221779000009', isNewUser: true },
      env.JWT_SECRET,
    );
    const r = await app.inject({
      method: 'POST',
      url: '/v1/register',
      headers: { authorization: `Bearer ${onb}` },
      payload: { firstName: 'Aminata', lastName: 'Test', language: 'fr', role: 'producteur' },
    });
    const p2 = { authorization: `Bearer ${r.json().accessToken}` };
    const p2Id = r.json().user.id as string;
    await users.update(p2Id, { region: 'thies' });
    const base = (await catalog.findById('p1'))!;
    catalog.products.push({
      ...base,
      id: 'p2',
      producerId: p2Id,
      name: 'Oignons',
      searchName: normalize('Oignons'),
      producer: { ...base.producer, id: p2Id, firstName: 'Aminata' },
    });
    await app.inject({
      method: 'POST',
      url: '/v1/me/cart/merge',
      headers: buyer,
      payload: {
        items: [
          { productId: 'p1', qtyKg: 2 },
          { productId: 'p2', qtyKg: 2 },
        ],
      },
    });
    await app.inject({
      method: 'PATCH',
      url: '/v1/me/cart',
      headers: buyer,
      payload: { mode: 'delivery' },
    });
    const co = await app.inject({
      method: 'POST',
      url: '/v1/me/orders/checkout',
      headers: buyer,
      payload: { method: 'cash_on_delivery' },
    });
    expect(co.statusCode, co.body).toBe(201);
    const id = co.json().order.id as string;
    await payCashCommission(app, id, producer);
    for (const status of ['preparing', 'in_transit'])
      await app.inject({
        method: 'POST',
        url: `/v1/me/producer/orders/${id}/status`,
        headers: producer,
        payload: { status },
      });
    // Aminata n'a pas commencé : Modou peut quand même confirmer l'argent reçu pour sa part
    const mine = await app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${id}/confirm-cash`,
      headers: producer,
    });
    expect(mine.statusCode, mine.body).toBe(200);
    // Aminata, elle, ne peut pas confirmer avant d'avoir expédié
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/me/producer/orders/${id}/confirm-cash`,
          headers: p2,
        })
      ).statusCode,
    ).toBe(409);
  });

  it('commande payée en ligne : confirmer en espèces est refusé', async () => {
    const app = await appP;
    await app.inject({
      method: 'POST',
      url: '/v1/me/cart/merge',
      headers: buyer,
      payload: { items: [{ productId: 'p1', qtyKg: 10 }] },
    });
    const co = await app.inject({
      method: 'POST',
      url: '/v1/me/orders/checkout',
      headers: buyer,
      payload: { method: 'wave' },
    });
    const r = await app.inject({
      method: 'POST',
      url: `/v1/me/orders/${co.json().order.id}/confirm-receipt`,
      headers: buyer,
    });
    expect(r.json().error).toBe('not_cash');
  });

  it('reçus PDF : acheteur, producteur, contrôle, et envoi par email journalisé', async () => {
    const app = await appP;
    for (const url of [
      `/v1/me/orders/${orderId}/receipt.pdf`,
      `/v1/me/producer/orders/${orderId}/receipt.pdf`,
      `/v1/admin/orders/${orderId}/receipt.pdf`,
    ]) {
      const headers = url.includes('/admin/')
        ? admin
        : url.includes('/producer/')
          ? producer
          : buyer;
      const res = await app.inject({ method: 'GET', url, headers });
      expect(res.statusCode, `${url} ${res.body.slice(0, 200)}`).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toMatch(/recu-BZ-\d+\.pdf/);
      expect(res.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    }
    // Le reçu d'un autre n'est pas accessible
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/me/orders/${orderId}/receipt.pdf`,
          headers: producer,
        })
      ).statusCode,
    ).toBe(404);

    // Sans destinataire configuré, l'adresse est obligatoire
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/admin/orders/${orderId}/receipt/send`,
          headers: admin,
          payload: {},
        })
      ).json().error,
    ).toBe('email_required');
    const sent = await app.inject({
      method: 'POST',
      url: `/v1/admin/orders/${orderId}/receipt/send`,
      headers: admin,
      payload: { email: 'controle@bazila.sn', note: 'Vérification espèces' },
    });
    expect(sent.statusCode, sent.body).toBe(200);
    expect(mails.at(-1)).toMatchObject({ to: 'controle@bazila.sn' });
    expect(mails.at(-1)!.attachments![0]!.filename).toMatch(/^recu-BZ-/);
    expect(mails.at(-1)!.attachments![0]!.content.subarray(0, 5).toString()).toBe('%PDF-');
    const audit = (
      await app.inject({ method: 'GET', url: '/v1/admin/audit', headers: superAdmin })
    ).json();
    expect(JSON.stringify(audit)).toContain('receipt_sent_to_control');
  });

  it('litige : assignation à un autre membre puis résolution forcée depuis la Control Room', async () => {
    const app = await appP;
    const open = await app.inject({
      method: 'POST',
      url: `/v1/me/orders/${orderId}/dispute`,
      headers: buyer,
      payload: { type: 'quantity', description: 'Il manquait 5 kg de tomates à la livraison.' },
    });
    expect(open.statusCode, open.body).toBe(201);
    const id = open.json().id;
    const team = (
      await app.inject({ method: 'GET', url: '/v1/admin/disputes/assignees', headers: admin })
    ).json().items;
    expect(team.map((m: { name: string }) => m.name).sort()).toEqual(['Admin Test', 'Awa Test']);
    const awa = team.find((m: { name: string }) => m.name === 'Awa Test');
    const as = await app.inject({
      method: 'POST',
      url: `/v1/admin/disputes/${id}/assign`,
      headers: admin,
      payload: { userId: awa.id },
    });
    expect(as.json().assignee).toMatchObject({ id: awa.id, name: 'Awa Test' });
    const notStaff = await app.inject({
      method: 'POST',
      url: `/v1/admin/disputes/${id}/assign`,
      headers: admin,
      payload: { userId: open.json().buyer.id },
    });
    expect(notStaff.json().error).toBe('not_staff');
    // Résolution forcée sans médiation préalable
    const res = await app.inject({
      method: 'POST',
      url: `/v1/admin/disputes/${id}/resolve`,
      headers: superAdmin,
      payload: { resolution: 'refund_partial', refundFcfa: 2500, note: '5 kg remboursés.' },
    });
    expect(res.json()).toMatchObject({ status: 'resolved', refundFcfa: 2500 });
  });
});
