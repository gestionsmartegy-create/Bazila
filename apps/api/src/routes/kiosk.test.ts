import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryCartRepo } from '../cart/repo.js';
import { MemoryCatalogRepo, normalize, type ProductRecord } from '../catalog/repo.js';
import { MemoryFranchiseRepo } from '../franchise/repo.js';
import { MemoryKioskRepo } from '../kiosk/repo.js';
import { MemoryNotificationsRepo } from '../notifications/repo.js';
import { MemoryOrdersRepo } from '../orders/repo.js';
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
const kiosk = {
  id: 'k1',
  name: 'Kiosque BAZILA Parcelles',
  address: 'Rue 10',
  commune: 'Parcelles Assainies',
  region: 'dakar' as const,
  lat: 14.76,
  lng: -17.42,
  openingHours: '7h–20h',
  phone: null,
  isActive: true,
};
const franchiseRepo = new MemoryFranchiseRepo([{ ...kiosk, franchiseeId: null }]);
const kioskRepo = new MemoryKioskRepo();
const sent: string[] = [];

describe('kiosque : stock, vente au comptoir, rapport du jour (US-FRA-003/004/007)', () => {
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async (_t, m) => void sent.push(m) },
    usersRepo: users,
    storage: new MemoryStorage(),
    sessionStore: new MemorySessionStore(),
    catalogRepo: catalog,
    cartRepo: new MemoryCartRepo([kiosk]),
    producerRepo: new MemoryProducerRepo(catalog, users),
    franchiseRepo,
    kioskRepo,
    ordersRepo: new MemoryOrdersRepo(),
    notificationsRepo: new MemoryNotificationsRepo(),
  });
  let franchise: Record<string, string> = {},
    producer: Record<string, string> = {};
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
    const f = await reg('+221778000001', 'Awa', 'franchise');
    franchise = f.auth;
    franchiseRepo.kiosks[0]!.franchiseeId = f.id;
    const p = await reg('+221778000002', 'Modou', 'producteur');
    producer = p.auth;
    const prod: ProductRecord = {
      id: 'p1',
      producerId: p.id,
      name: 'Tomates fraîches',
      searchName: normalize('Tomates fraîches'),
      category: 'legumes',
      description: null,
      pricePerKg: 400,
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
        region: 'dakar',
        commune: 'Niayes',
        isCertified: false,
        isVerified: false,
        memberSince: new Date(),
        avatarKey: null,
      },
    };
    catalog.products.push(prod);
  });
  afterAll(async () => (await appP).close());

  it('la réception d’une commande producteur par le franchisé alimente le stock du kiosque', async () => {
    const app = await appP;
    await app.inject({
      method: 'POST',
      url: '/v1/me/addresses',
      headers: franchise,
      payload: {
        label: 'Kiosque',
        type: 'warehouse',
        line: 'Rue 10 × Rue 22, Parcelles Assainies',
        isDefault: true,
      },
    });
    await app.inject({
      method: 'POST',
      url: '/v1/me/cart/merge',
      headers: franchise,
      payload: { items: [{ productId: 'p1', qtyKg: 100 }] },
    });
    await app.inject({
      method: 'PATCH',
      url: '/v1/me/cart',
      headers: franchise,
      payload: { mode: 'delivery' },
    });
    const co = await app.inject({
      method: 'POST',
      url: '/v1/me/orders/checkout',
      headers: franchise,
      payload: { method: 'cash_on_delivery' },
    });
    expect(co.statusCode, co.body).toBe(201);
    const id = co.json().order.id;
    for (const status of ['preparing', 'in_transit', 'delivered'])
      await app.inject({
        method: 'POST',
        url: `/v1/me/producer/orders/${id}/status`,
        headers: producer,
        payload: { status },
      });
    const stock = await app.inject({
      method: 'GET',
      url: '/v1/me/franchise/stock',
      headers: franchise,
    });
    expect(stock.json().items[0]).toMatchObject({
      key: 'tomates',
      productName: 'Tomates',
      stockKg: 100,
      capacityKg: 200,
      level: 'ok',
      lastPricePerKg: 400,
    });
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/franchise/stock', headers: producer }))
        .statusCode,
    ).toBe(403);
  });

  it('stock : ligne manuelle, capacité, ajustement avec motif, niveaux', async () => {
    const app = await appP;
    const add = await app.inject({
      method: 'POST',
      url: '/v1/me/franchise/stock',
      headers: franchise,
      payload: { productName: 'Oignons', category: 'legumes', stockKg: 10, capacityKg: 100 },
    });
    expect(add.json()).toMatchObject({ key: 'oignons', stockKg: 10, level: 'low', missingKg: 90 });
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: '/v1/me/franchise/stock/oignons',
          headers: franchise,
          payload: { capacityKg: 50 },
        })
      ).json().level,
    ).toBe('low');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/franchise/stock/oignons/adjust',
          headers: franchise,
          payload: { deltaKg: -6, note: 'Casse pendant le transport' },
        })
      ).json(),
    ).toMatchObject({ stockKg: 4, level: 'critical' });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/franchise/stock/oignons/adjust',
          headers: franchise,
          payload: { deltaKg: -6, note: 'ok' },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/franchise/stock/oignons/adjust',
          headers: franchise,
          payload: { deltaKg: -10, note: 'Perte totale' },
        })
      ).json(),
    ).toMatchObject({ stockKg: 0, level: 'out' });
    expect(
      (
        await app.inject({ method: 'GET', url: '/v1/me/franchise/stock', headers: franchise })
      ).json().alerts,
    ).toBe(1);
  });

  it('vente au comptoir : décrémente le stock, reçu SMS, puis rapport du jour avec commission', async () => {
    const app = await appP;
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/franchise/sales',
          headers: franchise,
          payload: { items: [{ key: 'tomates', qtyKg: 500, pricePerKg: 500 }], method: 'cash' },
        })
      ).json().error,
    ).toBe('insufficient_stock');
    const sale = await app.inject({
      method: 'POST',
      url: '/v1/me/franchise/sales',
      headers: franchise,
      payload: {
        items: [{ key: 'tomates', qtyKg: 20, pricePerKg: 500 }],
        method: 'wave',
        customerPhone: '+221771234567',
      },
    });
    expect(sale.statusCode, sale.body).toBe(201);
    expect(sale.json()).toMatchObject({ totalFcfa: 10000, method: 'wave' });
    expect(sale.json().paymentQr).toContain('bazila:pay:wave');
    expect(sent.at(-1)).toMatch(/reçu de 10.000 FCFA/);
    await app.inject({
      method: 'POST',
      url: '/v1/me/franchise/sales',
      headers: franchise,
      payload: { items: [{ key: 'tomates', qtyKg: 5, pricePerKg: 500 }], method: 'cash' },
    });
    const stock = (
      await app.inject({ method: 'GET', url: '/v1/me/franchise/stock', headers: franchise })
    ).json();
    expect(stock.items.find((s: { key: string }) => s.key === 'tomates')).toMatchObject({
      stockKg: 75,
      lastPricePerKg: 500,
    });
    const rep = await app.inject({
      method: 'GET',
      url: '/v1/me/franchise/report',
      headers: franchise,
    });
    expect(rep.statusCode).toBe(200);
    expect(rep.json()).toMatchObject({
      kiosk: 'Kiosque BAZILA Parcelles',
      ordersHandled: 2,
      revenueFcfa: 12500,
      commission: { percent: 3, amountFcfa: 375, baseFcfa: 12500 },
    });
    expect(rep.json().topProducts[0]).toMatchObject({
      productName: 'Tomates',
      kg: 25,
      fcfa: 12500,
    });
    expect(rep.json().adjustments.length).toBeGreaterThanOrEqual(2);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/v1/me/franchise/report?date=2020-01-01',
          headers: franchise,
        })
      ).json().revenueFcfa,
    ).toBe(0);
  });
});
