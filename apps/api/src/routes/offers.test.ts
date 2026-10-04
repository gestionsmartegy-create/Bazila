import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryCartRepo } from '../cart/repo.js';
import { MemoryCatalogRepo, normalize, type ProductRecord } from '../catalog/repo.js';
import { MemoryOffersRepo } from '../offers/repo.js';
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
const offersRepo = new MemoryOffersRepo();

describe('négociation (US-ACH-011, US-PROD-007/008)', () => {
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
    offersRepo,
  });
  let buyer: Record<string, string> = {},
    producer: Record<string, string> = {},
    producerId = '',
    productId = '';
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
    const b = await reg('+221771000001', 'Fatou', 'acheteur');
    const p = await reg('+221771000002', 'Modou', 'producteur');
    buyer = b.auth;
    producer = p.auth;
    producerId = p.id;
    const prod: ProductRecord = {
      id: 'p1',
      producerId,
      name: 'Tomates fraîches',
      searchName: normalize('Tomates fraîches'),
      category: 'legumes',
      description: null,
      pricePerKg: 350,
      quantityKg: 2000,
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
        isCertified: true,
        isVerified: true,
        memberSince: new Date('2023-01-01'),
        avatarKey: null,
      },
    };
    catalog.products.push(prod);
    productId = prod.id;
  });
  afterAll(async () => (await appP).close());

  it('refuse une offre sous le seuil, au-dessus du stock ou avec un prix hors pas', async () => {
    const app = await appP;
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/offers',
          headers: buyer,
          payload: { productId, qtyKg: 10, pricePerKg: 300 },
        })
      ).json().error,
    ).toBe('below_min_qty');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/offers',
          headers: buyer,
          payload: { productId, qtyKg: 5000, pricePerKg: 300 },
        })
      ).json().error,
    ).toBe('exceeds_stock');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/offers',
          headers: buyer,
          payload: { productId, qtyKg: 500, pricePerKg: 303 },
        })
      ).json().error,
    ).toBe('invalid_price');
    // le producteur ne négocie pas son propre produit
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/offers',
          headers: producer,
          payload: { productId, qtyKg: 500, pricePerKg: 300 },
        })
      ).statusCode,
    ).toBe(403);
  });

  it('offre → contre-offre producteur → acceptation acheteur → prix verrouillé 24 h dans le panier', async () => {
    const app = await appP;
    const created = await app.inject({
      method: 'POST',
      url: '/v1/me/offers',
      headers: buyer,
      payload: { productId, qtyKg: 500, pricePerKg: 300 },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().id;
    expect(created.json()).toMatchObject({
      status: 'open',
      turn: 'producer',
      listPricePerKg: 350,
      messages: [{ kind: 'offer', pricePerKg: 300 }],
    });
    // une seule offre ouverte par produit et acheteur
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/offers',
          headers: buyer,
          payload: { productId, qtyKg: 500, pricePerKg: 310 },
        })
      ).json().error,
    ).toBe('already_open');
    // l'acheteur ne peut pas accepter sa propre proposition
    expect(
      (
        await app.inject({ method: 'POST', url: `/v1/me/offers/${id}/accept`, headers: buyer })
      ).json().error,
    ).toBe('not_your_turn');
    // côté producteur : visible, badge, contre-offre
    const list = await app.inject({
      method: 'GET',
      url: '/v1/me/producer/offers',
      headers: producer,
    });
    expect(list.json().open).toHaveLength(1);
    expect(list.json().open[0]).toMatchObject({ buyer: { name: 'Fatou Test' }, isNew: true });
    const dash = await app.inject({
      method: 'GET',
      url: '/v1/me/producer/dashboard',
      headers: producer,
    });
    expect(dash.json().counts.offers).toBe(1);
    // un autre producteur ne la voit pas
    expect(
      (await app.inject({ method: 'GET', url: `/v1/me/producer/offers/${id}`, headers: buyer }))
        .statusCode,
    ).toBe(404);
    const counter = await app.inject({
      method: 'POST',
      url: `/v1/me/producer/offers/${id}/counter`,
      headers: producer,
      payload: { pricePerKg: 325 },
    });
    expect(counter.json()).toMatchObject({
      status: 'countered',
      currentPricePerKg: 325,
      currentBy: 'producer',
      turn: 'buyer',
    });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/me/producer/offers/${id}/counter`,
          headers: producer,
          payload: { pricePerKg: 320 },
        })
      ).json().error,
    ).toBe('not_your_turn');
    // l'acheteur accepte la contre-offre
    const acc = await app.inject({
      method: 'POST',
      url: `/v1/me/offers/${id}/accept`,
      headers: buyer,
    });
    expect(acc.json()).toMatchObject({ status: 'accepted', turn: null });
    expect(acc.json().messages.map((m: { kind: string }) => m.kind)).toEqual([
      'offer',
      'counter',
      'accept',
    ]);
    expect(offersRepo.locks).toHaveLength(1);
    expect(offersRepo.locks[0]).toMatchObject({ productId, qtyKg: 500, pricePerKg: 325 });
    // clôturée : plus d'action possible
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/me/producer/offers/${id}/refuse`,
          headers: producer,
        })
      ).json().error,
    ).toBe('closed');
  });

  it('refus producteur et annulation acheteur', async () => {
    const app = await appP;
    const o1r = await app.inject({
      method: 'POST',
      url: '/v1/me/offers',
      headers: buyer,
      payload: { productId, qtyKg: 100, pricePerKg: 200 },
    });
    expect(o1r.statusCode, o1r.body).toBe(201);
    const o1 = o1r.json();
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/me/producer/offers/${o1.id}/refuse`,
          headers: producer,
        })
      ).json().status,
    ).toBe('refused');
    const o2 = (
      await app.inject({
        method: 'POST',
        url: '/v1/me/offers',
        headers: buyer,
        payload: { productId, qtyKg: 100, pricePerKg: 200 },
      })
    ).json();
    expect(
      (
        await app.inject({ method: 'POST', url: `/v1/me/offers/${o2.id}/cancel`, headers: buyer })
      ).json().status,
    ).toBe('cancelled');
    const mine = await app.inject({ method: 'GET', url: '/v1/me/offers', headers: buyer });
    expect(
      mine
        .json()
        .items.map((o: { status: string }) => o.status)
        .sort(),
    ).toEqual(['accepted', 'cancelled', 'refused']);
  });
});
