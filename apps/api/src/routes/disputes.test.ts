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

describe('litiges et analyses admin (US-ADM-001/002/004)', () => {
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
  });
  let buyer: Record<string, string> = {},
    producer: Record<string, string> = {},
    admin: Record<string, string> = {},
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

  it('KPI financiers du tableau de bord et analyses par période', async () => {
    const app = await appP;
    const dash = (
      await app.inject({ method: 'GET', url: '/v1/admin/dashboard', headers: admin })
    ).json();
    expect(dash).toMatchObject({
      gmvMonthFcfa: 20000, // 40 kg : livraison à convenir, hors total
      commissionMonthFcfa: 1000,
      counts: { transactions: 1, disputes: 0 },
    });
    const an = await app.inject({
      method: 'GET',
      url: '/v1/admin/analytics?period=7d',
      headers: admin,
    });
    expect(an.statusCode).toBe(200);
    expect(an.json().gmv.totalFcfa).toBe(20000);
    expect(an.json().gmv.series).toHaveLength(7);
    expect(an.json().indicators.activeProducers.value).toBe(1);
    expect(an.json().indicators.activeBuyers.value).toBe(1);
    expect(an.json().topRegions[0]).toMatchObject({ region: 'thies', amountFcfa: 20000 });
    expect(
      (
        await app.inject({ method: 'GET', url: '/v1/admin/analytics?period=1y', headers: admin })
      ).json().gmv.series,
    ).toHaveLength(12);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/admin/analytics', headers: producer }))
        .statusCode,
    ).toBe(403);
  });

  it('litige : ouverture par l’acheteur, fonds gelés, médiation puis remboursement partiel débité du producteur', async () => {
    const app = await appP;
    expect(
      (
        await app.inject({ method: 'GET', url: `/v1/me/orders/${orderId}/dispute`, headers: buyer })
      ).json(),
    ).toMatchObject({ dispute: null, canOpen: true });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/me/orders/${orderId}/dispute`,
          headers: producer,
          payload: { type: 'quality', description: 'Tomates abîmées à la livraison' },
        })
      ).statusCode,
    ).toBe(404);
    const open = await app.inject({
      method: 'POST',
      url: `/v1/me/orders/${orderId}/dispute`,
      headers: buyer,
      payload: {
        type: 'quality',
        description: 'Tomates abîmées à la livraison, un tiers invendable.',
      },
    });
    expect(open.statusCode, open.body).toBe(201);
    expect(open.json()).toMatchObject({
      reference: 'LIT-001',
      typeLabel: 'Qualité non conforme',
      status: 'open',
      urgent: false,
      buyer: { name: 'Fatou Test' },
      producer: { name: 'Modou Test' },
    });
    expect(
      (await app.inject({ method: 'GET', url: `/v1/me/orders/${orderId}`, headers: buyer })).json()
        .status,
    ).toBe('disputed');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/me/orders/${orderId}/dispute`,
          headers: buyer,
          payload: { type: 'other', description: 'Encore un problème ici' },
        })
      ).json().error,
    ).toBe('already_open');
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: producer })).json().items[0]
        .title,
    ).toBe('Litige ouvert');
    const list = (
      await app.inject({ method: 'GET', url: '/v1/admin/disputes', headers: admin })
    ).json();
    expect(list.counts).toMatchObject({ open: 1, in_progress: 0, resolved: 0 });
    const id = list.items[0].id;
    expect(
      (await app.inject({ method: 'GET', url: '/v1/admin/dashboard', headers: admin })).json()
        .counts.disputes,
    ).toBe(1);
    const med = await app.inject({
      method: 'POST',
      url: `/v1/admin/disputes/${id}/mediate`,
      headers: admin,
      payload: { note: 'Nous avons contacté le producteur, réponse sous 24 h.' },
    });
    expect(med.json().status).toBe('in_progress');
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: buyer })).json().items[0]
        .title,
    ).toContain('Médiation BAZILA');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/admin/disputes/${id}/resolve`,
          headers: admin,
          payload: { resolution: 'refund_partial' },
        })
      ).statusCode,
    ).toBe(400);
    const res = await app.inject({
      method: 'POST',
      url: `/v1/admin/disputes/${id}/resolve`,
      headers: admin,
      payload: { resolution: 'refund_partial', refundFcfa: 7000, note: 'Un tiers remboursé.' },
    });
    expect(res.json()).toMatchObject({
      status: 'resolved',
      resolution: 'refund_partial',
      refundFcfa: 7000,
    });
    expect(
      (await app.inject({ method: 'GET', url: `/v1/me/orders/${orderId}`, headers: buyer })).json()
        .status,
    ).toBe('delivered');
    // solde producteur : 20 000 net 19 000 − 7 000 remboursés = 12 000
    expect(
      (
        await app.inject({ method: 'GET', url: '/v1/me/producer/revenue', headers: producer })
      ).json().balanceFcfa,
    ).toBe(12000);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/v1/admin/disputes?status=resolved',
          headers: admin,
        })
      ).json().items[0].reference,
    ).toBe('LIT-001');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/admin/disputes/${id}/resolve`,
          headers: admin,
          payload: { resolution: 'rejected' },
        })
      ).statusCode,
    ).toBe(409);
  });
});
