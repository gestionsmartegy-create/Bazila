import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { hashPin } from '../auth/pin.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryCartRepo } from '../cart/repo.js';
import { MemoryCatalogRepo, normalize, type ProductRecord } from '../catalog/repo.js';
import { MemoryNotificationsRepo } from '../notifications/repo.js';
import { MemoryOrdersRepo } from '../orders/repo.js';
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
const users = new MemoryUsersRepo();
const catalog = new MemoryCatalogRepo([]);
const ordersRepo = new MemoryOrdersRepo();
const inbox = new MemoryNotificationsRepo();

describe('revenus, retraits et évaluations (US-PROD-009..011, US-ACH-012)', () => {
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
    ordersRepo,
    notificationsRepo: inbox,
  });
  let buyer: Record<string, string> = {},
    producer: Record<string, string> = {},
    producerId = '',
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
    const b = await reg('+221777000001', 'Fatou', 'acheteur');
    buyer = b.auth;
    const p = await reg('+221777000002', 'Modou', 'producteur');
    producer = p.auth;
    producerId = p.id;
    await users.setPinHash(producerId, await hashPin('482913'));
    const prod: ProductRecord = {
      id: 'p1',
      producerId,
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
        id: producerId,
        firstName: 'Modou',
        lastName: 'Test',
        region: 'dakar',
        commune: 'Niayes',
        isCertified: false,
        isVerified: false,
        memberSince: new Date(),
        avatarKey: null,
      },
    };
    catalog.products.push(prod);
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
    // commande de 100 kg (50 000) livrée → net 47 500 (commission 5 %)
    await app.inject({
      method: 'POST',
      url: '/v1/me/cart/merge',
      headers: buyer,
      payload: { items: [{ productId: 'p1', qtyKg: 100 }] },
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
      payload: { method: 'wave' },
    });
    orderId = co.json().order.id;
    await app.inject({
      method: 'POST',
      url: `/v1/payments/mock/${co.json().paymentId}/settle`,
      headers: buyer,
      payload: { outcome: 'succeeded' },
    });
    for (const status of ['preparing', 'in_transit', 'delivered'])
      await app.inject({
        method: 'POST',
        url: `/v1/me/producer/orders/${orderId}/status`,
        headers: producer,
        payload: { status, deliveryCode: deliveryCode(orderId, env.JWT_SECRET) },
      });
  });
  afterAll(async () => (await appP).close());

  it('revenus : total net, série mensuelle, transactions filtrables', async () => {
    const app = await appP;
    const r = await app.inject({
      method: 'GET',
      url: '/v1/me/producer/revenue',
      headers: producer,
    });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({
      earnedTotalFcfa: 47500,
      balanceFcfa: 47500,
      pendingFcfa: 0,
      monthFcfa: 47500,
      commissionPercent: 5,
    });
    expect(r.json().months.filter((m: { netFcfa: number }) => m.netFcfa > 0)).toHaveLength(1);
    expect(r.json().recent[0]).toMatchObject({
      productName: 'Tomates fraîches',
      qtyKg: 100,
      buyer: 'Fatou Test',
      netFcfa: 47500,
      kiosk: false,
    });
    const tx = await app.inject({
      method: 'GET',
      url: '/v1/me/producer/revenue/transactions?product=tomate',
      headers: producer,
    });
    expect(tx.json().items).toHaveLength(1);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/v1/me/producer/revenue/transactions?buyer=xyz',
          headers: producer,
        })
      ).json().items,
    ).toHaveLength(0);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/producer/revenue', headers: buyer }))
        .statusCode,
    ).toBe(403);
  });

  it('retrait : PIN, pas de 5 000, solde, plafond sans KYC, puis solde mis à jour', async () => {
    const app = await appP;
    const opt = await app.inject({
      method: 'GET',
      url: '/v1/me/producer/withdrawals/options',
      headers: producer,
    });
    expect(opt.json()).toMatchObject({
      balanceFcfa: 47500,
      maxFcfa: 47500,
      step: 5000,
      kycApproved: false,
      feeLabel: 'Gratuit',
    });
    expect(opt.json().destinations[0]).toMatchObject({
      kind: 'wave',
      available: true,
      masked: '+22177 ••• •• 02',
    });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/producer/withdrawals',
          headers: producer,
          payload: { amountFcfa: 10000, pin: '000000' },
        })
      ).json().error,
    ).toBe('wrong_pin');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/producer/withdrawals',
          headers: producer,
          payload: { amountFcfa: 12000, pin: '482913' },
        })
      ).json().error,
    ).toBe('invalid_amount');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/producer/withdrawals',
          headers: producer,
          payload: { amountFcfa: 50000, pin: '482913' },
        })
      ).json().error,
    ).toBe('insufficient_balance');
    // plafond sans KYC : 100 000 par défaut → on l'abaisse via les paramètres admin
    const adminReg = await signOnboardingToken(
      { phone: '+221777000009', isNewUser: true },
      env.JWT_SECRET,
    );
    const ar = await app.inject({
      method: 'POST',
      url: '/v1/register',
      headers: { authorization: `Bearer ${adminReg}` },
      payload: { firstName: 'Admin', lastName: 'Test', language: 'fr', role: 'acheteur' },
    });
    await users.addRole(ar.json().user.id, 'admin');
    await users.addRole(ar.json().user.id, 'super_admin'); // règles métier : Super Admin seulement
    const admin = { authorization: `Bearer ${ar.json().accessToken}` };
    await app.inject({
      method: 'PUT',
      url: '/v1/admin/settings',
      headers: admin,
      payload: { withdrawalCapWithoutKycFcfa: 20000 },
    });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/producer/withdrawals',
          headers: producer,
          payload: { amountFcfa: 25000, pin: '482913' },
        })
      ).json().error,
    ).toBe('kyc_cap');
    const ok = await app.inject({
      method: 'POST',
      url: '/v1/me/producer/withdrawals',
      headers: producer,
      payload: { amountFcfa: 20000, pin: '482913' },
    });
    expect(ok.statusCode, ok.body).toBe(201);
    // API-WEB-007 : la demande attend la validation de l'équipe, le montant est réservé
    expect(ok.json()).toMatchObject({ status: 'pending_review', balanceFcfa: 27500 });
    expect(
      (
        await app.inject({ method: 'GET', url: '/v1/me/producer/revenue', headers: producer })
      ).json().balanceFcfa,
    ).toBe(27500);
    // un admin habilité approuve (sous le seuil de double approbation) : le retrait part
    await users.setGrant(ar.json().user.id, 'payouts.approve', true, null);
    const approved = await app.inject({
      method: 'POST',
      url: `/v1/admin/payouts/${ok.json().id}/approve`,
      headers: admin,
    });
    expect(approved.json().status, approved.body).toBe('done');
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: producer })).json().items[0]
        .title,
    ).toBe('Retrait effectué ✓');
    await app.inject({
      method: 'PUT',
      url: '/v1/admin/settings',
      headers: admin,
      payload: { withdrawalCapWithoutKycFcfa: 100000 },
    });
  });

  it('évaluation : une par commande livrée, note produit recalculée, producteur notifié, modifiable', async () => {
    const app = await appP;
    expect(
      (
        await app.inject({ method: 'GET', url: `/v1/me/orders/${orderId}/review`, headers: buyer })
      ).json(),
    ).toMatchObject({ review: null, canReview: true });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/me/orders/${orderId}/review`,
          headers: producer,
          payload: { rating: 5 },
        })
      ).statusCode,
    ).toBe(404);
    const r = await app.inject({
      method: 'POST',
      url: `/v1/me/orders/${orderId}/review`,
      headers: buyer,
      payload: { rating: 4, quality: 5, quantity: 4, freshness: 3, comment: 'Belles tomates' },
    });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ rating: 4, label: 'Très bien', comment: 'Belles tomates' });
    expect(await catalog.findById('p1')).toMatchObject({ ratingAvgX10: 40, ratingCount: 1 });
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: producer })).json().items[0],
    ).toMatchObject({ type: 'review', title: 'Nouvelle évaluation' });
    const edit = await app.inject({
      method: 'POST',
      url: `/v1/me/orders/${orderId}/review`,
      headers: buyer,
      payload: { rating: 5 },
    });
    expect(edit.statusCode).toBe(200);
    expect(await catalog.findById('p1')).toMatchObject({ ratingAvgX10: 50, ratingCount: 1 });
    // le label producteur voit 1 vente livrée et la note
    const label = (
      await app.inject({ method: 'GET', url: '/v1/me/producer/label', headers: producer })
    ).json();
    expect(label.steps.find((s: { key: string }) => s.key === 'sales').detail).toMatchObject({
      count: 1,
      min: 5,
    });
    expect(label.steps.find((s: { key: string }) => s.key === 'rating').done).toBe(true);
  });
});
