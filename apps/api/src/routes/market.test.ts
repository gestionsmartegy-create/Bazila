import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryCartRepo } from '../cart/repo.js';
import { MemoryCatalogRepo, normalize, type ProductRecord } from '../catalog/repo.js';
import { MemoryMarketRepo } from '../market/repo.js';
import { dueAlerts, labelStatus } from '../market/service.js';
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
};
const users = new MemoryUsersRepo();
const catalog = new MemoryCatalogRepo([]);
const producerRepo = new MemoryProducerRepo(catalog, users);
const now = new Date('2026-10-04T08:00:00Z');
producerRepo.prices = [
  {
    productName: 'Tomates',
    searchName: 'tomates',
    category: 'legumes',
    pricePerKg: 380,
    trendPct: 8,
    source: 'Marché Sandaga, Dakar',
    updatedAt: now,
  },
  {
    productName: 'Oignons',
    searchName: 'oignons',
    category: 'legumes',
    pricePerKg: 210,
    trendPct: -3,
    source: 'Marché Sandaga, Dakar',
    updatedAt: now,
  },
  {
    productName: 'Mil',
    searchName: 'mil',
    category: 'cereales',
    pricePerKg: 95,
    trendPct: 0,
    source: 'Marché Sandaga, Dakar',
    updatedAt: now,
  },
];

describe('prix du marché, alertes et label (US-PROD-012/013)', () => {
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
    producerRepo,
    marketRepo: new MemoryMarketRepo(),
  });
  let producer: Record<string, string> = {},
    buyer: Record<string, string> = {};
  beforeAll(async () => {
    const app = await appP;
    await app.ready();
    const reg = async (phone: string, role: string) => {
      const onb = await signOnboardingToken({ phone, isNewUser: true }, env.JWT_SECRET);
      const r = await app.inject({
        method: 'POST',
        url: '/v1/register',
        headers: { authorization: `Bearer ${onb}` },
        payload: { firstName: 'Modou', lastName: 'Test', language: 'fr', role },
      });
      return {
        auth: { authorization: `Bearer ${r.json().accessToken}` },
        id: r.json().user.id as string,
      };
    };
    const p = await reg('+221772000001', 'producteur');
    producer = p.auth;
    buyer = (await reg('+221772000002', 'acheteur')).auth;
    const prod: ProductRecord = {
      id: 'p1',
      producerId: p.id,
      name: 'Oignons violets',
      searchName: normalize('Oignons violets'),
      category: 'legumes',
      description: null,
      pricePerKg: 250,
      quantityKg: 100,
      minOrderKg: 1,
      deliveryAvailable: true,
      pickupAvailable: true,
      deliveryDelay: '24–48h',
      photoKeys: [],
      status: 'active',
      ratingAvgX10: null,
      ratingCount: 0,
      createdAt: now,
      producer: {
        id: p.id,
        firstName: 'Modou',
        lastName: 'Test',
        region: 'dakar',
        commune: 'Niayes',
        isCertified: false,
        isVerified: false,
        memberSince: now,
        avatarKey: null,
      },
    };
    catalog.products.push(prod);
  });
  afterAll(async () => (await appP).close());

  it('liste les prix avec les produits suivis en premier et une accroche', async () => {
    const app = await appP;
    const r = await app.inject({ method: 'GET', url: '/v1/market/prices', headers: producer });
    expect(r.statusCode).toBe(200);
    expect(r.json().items[0]).toMatchObject({ productName: 'Oignons', followed: true });
    expect(r.json().headline).toMatchObject({ productName: 'Tomates', trendPct: 8 });
    expect(r.json().source).toBe('Marché Sandaga, Dakar');
    expect((await app.inject({ method: 'GET', url: '/v1/market/prices' })).statusCode).toBe(401);
  });

  it('crée, met à jour, désactive et supprime une alerte de prix', async () => {
    const app = await appP;
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/price-alerts',
          headers: producer,
          payload: { searchName: 'tomates', thresholdPricePerKg: 405 },
        })
      ).json().error,
    ).toBe('invalid_threshold');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/price-alerts',
          headers: producer,
          payload: { searchName: 'bananes', thresholdPricePerKg: 400 },
        })
      ).statusCode,
    ).toBe(404);
    const c = await app.inject({
      method: 'POST',
      url: '/v1/me/price-alerts',
      headers: producer,
      payload: { searchName: 'tomates', thresholdPricePerKg: 400 },
    });
    expect(c.statusCode).toBe(201);
    expect(c.json()).toMatchObject({
      productName: 'Tomates',
      thresholdPricePerKg: 400,
      active: true,
      triggered: false,
      currentPricePerKg: 380,
    });
    // même produit → mise à jour du seuil, pas de doublon ; seuil ≤ prix courant → déclenchée
    const u = await app.inject({
      method: 'POST',
      url: '/v1/me/price-alerts',
      headers: producer,
      payload: { searchName: 'tomates', thresholdPricePerKg: 370 },
    });
    expect(u.statusCode).toBe(200);
    expect(u.json().triggered).toBe(true);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/price-alerts', headers: producer })).json()
        .items,
    ).toHaveLength(1);
    // un autre utilisateur ne voit ni ne modifie l'alerte
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/price-alerts', headers: buyer })).json()
        .items,
    ).toHaveLength(0);
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/v1/me/price-alerts/${c.json().id}`,
          headers: buyer,
          payload: { active: false },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/v1/me/price-alerts/${c.json().id}`,
          headers: producer,
          payload: { active: false },
        })
      ).json().active,
    ).toBe(false);
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/v1/me/price-alerts/${c.json().id}`,
          headers: producer,
        })
      ).statusCode,
    ).toBe(204);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/price-alerts', headers: producer })).json()
        .items,
    ).toHaveLength(0);
  });

  it('calcule la progression du label et fait avancer la formation', async () => {
    const app = await appP;
    const r = await app.inject({ method: 'GET', url: '/v1/me/producer/label', headers: producer });
    expect(r.json()).toMatchObject({ certified: false, progressPct: 0 });
    expect(r.json().steps.map((s: { key: string; done: boolean }) => s.done)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(r.json().steps[0].current).toBe(true);
    const n = await app.inject({
      method: 'POST',
      url: '/v1/me/producer/label/training/next',
      headers: producer,
    });
    expect(n.json().steps[3]).toMatchObject({
      key: 'training',
      progressPct: 20,
      detail: { module: 1, total: 5 },
    });
    expect(n.json().progressPct).toBe(3);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/producer/label', headers: buyer }))
        .statusCode,
    ).toBe(403);
  });

  it('labelStatus : maquette 3 étapes faites + formation 3/5 = 60 %', () => {
    const s = labelStatus({
      kycApproved: true,
      salesCount: 7,
      ratingX10: 47,
      certified: false,
      progress: { userId: 'u', trainingModule: 3, inspectionDone: false },
    });
    expect(s.progressPct).toBe(60);
    expect(s.steps.find((x) => x.key === 'training')).toMatchObject({
      current: true,
      progressPct: 60,
    });
    expect(
      labelStatus({
        kycApproved: true,
        salesCount: 0,
        ratingX10: null,
        certified: true,
        progress: { userId: 'u', trainingModule: 5, inspectionDone: true },
      }).progressPct,
    ).toBe(100);
  });

  it('dueAlerts : seuil franchi, une notification par 24 h, alertes inactives ignorées', () => {
    const base = {
      id: 'a',
      userId: 'u',
      searchName: 'tomates',
      productName: 'Tomates',
      thresholdPricePerKg: 370,
      active: true,
      createdAt: now,
    };
    expect(dueAlerts([{ ...base, lastNotifiedAt: null }], producerRepo.prices, now)).toHaveLength(
      1,
    );
    expect(
      dueAlerts(
        [{ ...base, lastNotifiedAt: new Date(now.getTime() - 3600_000) }],
        producerRepo.prices,
        now,
      ),
    ).toHaveLength(0);
    expect(
      dueAlerts(
        [{ ...base, lastNotifiedAt: new Date(now.getTime() - 25 * 3600_000) }],
        producerRepo.prices,
        now,
      ),
    ).toHaveLength(1);
    expect(
      dueAlerts([{ ...base, active: false, lastNotifiedAt: null }], producerRepo.prices, now),
    ).toHaveLength(0);
    expect(
      dueAlerts(
        [{ ...base, thresholdPricePerKg: 500, lastNotifiedAt: null }],
        producerRepo.prices,
        now,
      ),
    ).toHaveLength(0);
  });
});
