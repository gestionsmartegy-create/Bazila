import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryCartRepo } from '../cart/repo.js';
import { MemoryCatalogRepo, normalize, type ProductRecord } from '../catalog/repo.js';
import { MemoryNotificationsRepo } from '../notifications/repo.js';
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
const inbox = new MemoryNotificationsRepo();

describe('centre de notifications (US-NOTIF-001)', () => {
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
    offersRepo: new MemoryOffersRepo(),
    notificationsRepo: inbox,
  });
  let buyer: Record<string, string> = {},
    producer: Record<string, string> = {},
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
    const b = await reg('+221773000001', 'Fatou', 'acheteur');
    const p = await reg('+221773000002', 'Modou', 'producteur');
    buyer = b.auth;
    producer = p.auth;
    const prod: ProductRecord = {
      id: 'p1',
      producerId: p.id,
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
    productId = prod.id;
  });
  afterAll(async () => (await appP).close());

  it('la négociation alimente la boîte de réception des deux parties avec un lien vers le fil', async () => {
    const app = await appP;
    const o = (
      await app.inject({
        method: 'POST',
        url: '/v1/me/offers',
        headers: buyer,
        payload: { productId, qtyKg: 500, pricePerKg: 300 },
      })
    ).json();
    let inb = (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: producer })).json();
    expect(inb.unread).toBe(1);
    expect(inb.items[0]).toMatchObject({
      type: 'offer',
      title: 'Nouvelle offre',
      body: 'Fatou Test propose 300 FCFA/kg pour 500 kg de Tomates fraîches.',
      link: `/producer/offers/${o.id}`,
      read: false,
    });
    // l'acheteur n'a rien reçu pour sa propre action
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/inbox/unread', headers: buyer })).json()
        .unread,
    ).toBe(0);
    await app.inject({
      method: 'POST',
      url: `/v1/me/producer/offers/${o.id}/counter`,
      headers: producer,
      payload: { pricePerKg: 325 },
    });
    inb = (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: buyer })).json();
    expect(inb.items[0]).toMatchObject({ title: 'Contre-offre', link: `/offers/${o.id}` });
    await app.inject({ method: 'POST', url: `/v1/me/offers/${o.id}/accept`, headers: buyer });
    inb = (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: producer })).json();
    expect(inb.unread).toBe(2);
    expect(inb.items[0].title).toBe('Offre acceptée');
  });

  it('marque une notification puis toutes comme lues, sans toucher celles des autres', async () => {
    const app = await appP;
    const inb = (
      await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: producer })
    ).json();
    const first = inb.items[0].id;
    expect(
      (await app.inject({ method: 'POST', url: `/v1/me/inbox/${first}/read`, headers: buyer }))
        .statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({ method: 'POST', url: `/v1/me/inbox/${first}/read`, headers: producer })
      ).json().read,
    ).toBe(true);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/inbox/unread', headers: producer })).json()
        .unread,
    ).toBe(1);
    expect(
      (await app.inject({ method: 'POST', url: '/v1/me/inbox/read-all', headers: producer })).json()
        .marked,
    ).toBe(1);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/inbox/unread', headers: producer })).json()
        .unread,
    ).toBe(0);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/inbox/unread', headers: buyer })).json()
        .unread,
    ).toBe(1);
    expect((await app.inject({ method: 'GET', url: '/v1/me/inbox' })).statusCode).toBe(401);
  });
});
