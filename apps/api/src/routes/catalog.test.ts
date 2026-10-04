import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryCatalogRepo, normalize, type ProductRecord } from '../catalog/repo.js';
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

const producer = (
  id: string,
  region: ProductRecord['producer']['region'],
  certified: boolean,
): ProductRecord['producer'] => ({
  id,
  firstName: 'P',
  lastName: id,
  region,
  commune: null,
  isCertified: certified,
  isVerified: certified,
  memberSince: new Date('2022-01-01'),
  avatarKey: null,
});
const prod = (
  id: string,
  name: string,
  category: ProductRecord['category'],
  price: number,
  qty: number,
  p: ProductRecord['producer'],
  extra: Partial<ProductRecord> = {},
): ProductRecord => ({
  id,
  producerId: p.id,
  name,
  searchName: normalize(name),
  category,
  description: null,
  pricePerKg: price,
  quantityKg: qty,
  minOrderKg: 1,
  deliveryAvailable: true,
  pickupAvailable: true,
  deliveryDelay: '24–48h',
  photoKeys: [],
  status: 'active',
  ratingAvgX10: 49,
  ratingCount: 32,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  producer: p,
  ...extra,
});
const modou = producer('u-modou', 'dakar', true);
const awa = producer('u-awa', 'louga', false);
const repo = new MemoryCatalogRepo([
  prod('p1', 'Tomates fraîches', 'legumes', 500, 100, modou),
  prod('p2', 'Oignons violets', 'legumes', 350, 800, awa),
  prod('p3', 'Mangues Kent', 'fruits', 800, 0, modou),
  prod('p4', 'Mil souna', 'cereales', 280, 2000, awa, { deliveryAvailable: false }),
  prod('p5', 'Brouillon', 'legumes', 100, 10, modou, { status: 'draft' }),
]);

describe('catalogue (US-ACH-001..004)', () => {
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async () => {} },
    usersRepo: new MemoryUsersRepo(),
    storage: new MemoryStorage(),
    sessionStore: new MemorySessionStore(),
    catalogRepo: repo,
  });
  beforeAll(async () => (await appP).ready());
  afterAll(async () => (await appP).close());

  it('liste les produits actifs, certifiés en premier, avec pagination', async () => {
    const app = await appP;
    const res = await app.inject({ method: 'GET', url: '/v1/catalog/products?limit=2' });
    expect(res.json().total).toBe(4);
    expect(res.json().items.map((i: { id: string }) => i.id)).toEqual(['p1', 'p3']);
    expect(res.json().nextOffset).toBe(2);
    expect(res.json().items[0]).toMatchObject({
      certified: true,
      available: true,
      region: 'dakar',
      ratingAvg: 4.9,
    });
  });

  it('recherche sans accents et tolère une faute ; filtre prix, quantité, région, options', async () => {
    const app = await appP;
    const q = async (qs: string) =>
      (
        (await app.inject({ method: 'GET', url: `/v1/catalog/products?${qs}` }))
          .json()
          .items.map((i: { name: string }) => i.name) as string[]
      ).sort();
    expect(await q('q=tomate')).toEqual(['Tomates fraîches']);
    expect(await q('q=TOMATES FRAICHES')).toEqual(['Tomates fraîches']);
    expect(await q('q=oignon')).toEqual(['Oignons violets']);
    expect(await q('q=mangue')).toEqual(['Mangues Kent']);
    expect(await q('q=tomatos')).toEqual(['Tomates fraîches']); // 1 faute
    expect(await q('priceMin=300&priceMax=600')).toEqual(['Oignons violets', 'Tomates fraîches']);
    expect(await q('minQtyKg=500')).toEqual(['Mil souna', 'Oignons violets']);
    expect(await q('regions=louga')).toEqual(['Mil souna', 'Oignons violets']);
    expect(await q('certifiedOnly=true')).toEqual(['Mangues Kent', 'Tomates fraîches']);
    expect(await q('delivery=true&availableNow=true')).toEqual([
      'Oignons violets',
      'Tomates fraîches',
    ]);
    expect(await q('categories=fruits,cereales')).toEqual(['Mangues Kent', 'Mil souna']);
    const count = await app.inject({
      method: 'GET',
      url: '/v1/catalog/products/count?categories=legumes',
    });
    expect(count.json()).toEqual({ total: 2 });
  });

  it('fiche produit détaillée ; brouillon introuvable', async () => {
    const app = await appP;
    const res = await app.inject({ method: 'GET', url: '/v1/catalog/products/p1' });
    expect(res.json()).toMatchObject({
      name: 'Tomates fraîches',
      deliveryDelay: '24–48h',
      producer: { name: 'P u-modou', verified: true, certified: true },
    });
    expect(res.json().producer.yearsOnBazila).toBeGreaterThanOrEqual(3);
    expect((await app.inject({ method: 'GET', url: '/v1/catalog/products/p5' })).statusCode).toBe(
      404,
    );
  });

  it('favoris : ajout, marquage dans la liste, retrait (US-ACH-004)', async () => {
    const app = await appP;
    const onb = await signOnboardingToken(
      { phone: '+221771234567', isNewUser: true },
      env.JWT_SECRET,
    );
    const reg = await app.inject({
      method: 'POST',
      url: '/v1/register',
      headers: { authorization: `Bearer ${onb}` },
      payload: { firstName: 'Fatou', lastName: 'Ndiaye', language: 'fr', role: 'acheteur' },
    });
    const auth = { authorization: `Bearer ${reg.json().accessToken}` };
    expect(
      (await app.inject({ method: 'PUT', url: '/v1/catalog/favorites/p3', headers: auth }))
        .statusCode,
    ).toBe(204);
    expect(
      (await app.inject({ method: 'PUT', url: '/v1/catalog/favorites/nope', headers: auth }))
        .statusCode,
    ).toBe(404);
    const list = await app.inject({ method: 'GET', url: '/v1/catalog/favorites', headers: auth });
    expect(list.json().items).toHaveLength(1);
    expect(list.json().items[0]).toMatchObject({ id: 'p3', available: false, isFavorite: true });
    const cat = await app.inject({ method: 'GET', url: '/v1/catalog/products', headers: auth });
    expect(cat.json().items.find((i: { id: string }) => i.id === 'p3').isFavorite).toBe(true);
    expect(cat.json().items.find((i: { id: string }) => i.id === 'p1').isFavorite).toBe(false);
    await app.inject({ method: 'DELETE', url: '/v1/catalog/favorites/p3', headers: auth });
    expect(
      (await app.inject({ method: 'GET', url: '/v1/catalog/favorites', headers: auth })).json()
        .items,
    ).toHaveLength(0);
  });
});
