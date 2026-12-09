import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryCatalogRepo, normalize, type ProductRecord } from '../catalog/repo.js';
import { MemoryBlocksRepo } from '../moderation/repo.js';
import { MemoryStorage } from '../storage/s3.js';
import { MemorySupportRepo } from '../support/repo.js';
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
};

const users = new MemoryUsersRepo();
const catalog = new MemoryCatalogRepo();
const support = new MemorySupportRepo();
const blocks = new MemoryBlocksRepo();

const product = (id: string, name: string, p: ProductRecord['producer']): ProductRecord => ({
  id,
  producerId: p.id,
  name,
  searchName: normalize(name),
  category: 'legumes',
  description: null,
  pricePerKg: 500,
  quantityKg: 100,
  minOrderKg: 1,
  deliveryAvailable: true,
  pickupAvailable: true,
  deliveryDelay: '24–48h',
  photoKeys: [],
  status: 'active',
  ratingAvgX10: null,
  ratingCount: 0,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  producer: p,
});

describe('signalement et blocage (règle App Store 1.2)', () => {
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async () => {} },
    usersRepo: users,
    catalogRepo: catalog,
    supportRepo: support,
    blocksRepo: blocks,
    storage: new MemoryStorage(),
  });
  let auth: { authorization: string };
  let modouId: string;
  let awaId: string;

  beforeAll(async () => {
    const app = await appP;
    await app.ready();
    const mk = async (phone: string, firstName: string) => {
      const u = await users.create({
        phone,
        firstName,
        lastName: 'Producteur',
        language: 'fr',
        roles: ['producteur'],
      });
      return {
        id: u.id,
        firstName,
        lastName: 'Producteur',
        region: 'dakar' as const,
        commune: null,
        isCertified: false,
        isVerified: false,
        memberSince: new Date('2024-01-01'),
        avatarKey: null,
      };
    };
    const modou = await mk('+221770000101', 'Modou');
    const awa = await mk('+221770000102', 'Awa');
    modouId = modou.id;
    awaId = awa.id;
    catalog.products.push(
      product('p1', 'Tomates', modou),
      product('p2', 'Oignons', awa),
      product('p3', 'Piments', modou),
    );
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
    auth = { authorization: `Bearer ${reg.json().accessToken}` };
  });
  afterAll(async () => (await appP).close());

  const names = async (headers?: { authorization: string }) =>
    (
      await (
        await appP
      ).inject({
        method: 'GET',
        url: '/v1/catalog/products',
        ...(headers ? { headers } : {}),
      })
    )
      .json()
      .items.map((i: { name: string }) => i.name)
      .sort();

  it('signaler une annonce crée un ticket prioritaire sur le producteur', async () => {
    const app = await appP;
    const res = await app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: auth,
      payload: { target: 'product', id: 'p1', reason: 'scam', details: 'Prix irréaliste' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().reference).toMatch(/^SUP-\d+$/);
    const t = support.tickets.at(-1)!;
    expect(t.userId).toBe(modouId);
    expect(t.priority).toBe('haute');
    expect(t.request).toContain('[Signalement] Arnaque ou fraude');
    expect(t.request).toContain('« Tomates »');
    expect(t.request).toContain('Prix irréaliste');
  });

  it('refuse un signalement sans connexion, sur une cible inconnue ou sur soi-même', async () => {
    const app = await appP;
    const post = (payload: object, headers?: object) =>
      app.inject({ method: 'POST', url: '/v1/reports', payload, ...(headers ? { headers } : {}) });
    expect((await post({ target: 'product', id: 'p1', reason: 'scam' })).statusCode).toBe(401);
    expect((await post({ target: 'product', id: 'nope', reason: 'scam' }, auth)).statusCode).toBe(
      404,
    );
    expect((await post({ target: 'user', id: awaId, reason: 'nope' }, auth)).statusCode).toBe(400);
    const me = (await app.inject({ method: 'GET', url: '/v1/me', headers: auth })).json();
    expect((await post({ target: 'user', id: me.id, reason: 'other' }, auth)).statusCode).toBe(409);
  });

  it('bloquer un producteur masque ses annonces, débloquer les fait revenir', async () => {
    const app = await appP;
    expect(await names(auth)).toEqual(['Oignons', 'Piments', 'Tomates']);
    const put = await app.inject({ method: 'PUT', url: `/v1/me/blocks/${modouId}`, headers: auth });
    expect(put.statusCode).toBe(204);
    expect(await names(auth)).toEqual(['Oignons']);
    // les autres utilisateurs ne sont pas concernés
    expect(await names()).toEqual(['Oignons', 'Piments', 'Tomates']);
    const count = await app.inject({
      method: 'GET',
      url: '/v1/catalog/products/count',
      headers: auth,
    });
    expect(count.json().total).toBe(1);
    const detail = await app.inject({
      method: 'GET',
      url: '/v1/catalog/products/p1',
      headers: auth,
    });
    expect(detail.json().producer.blockedByMe).toBe(true);
    const list = await app.inject({ method: 'GET', url: '/v1/me/blocks', headers: auth });
    expect(list.json().items).toEqual([
      { userId: modouId, name: 'Modou Producteur', blockedAt: expect.any(String) },
    ]);
    const del = await app.inject({
      method: 'DELETE',
      url: `/v1/me/blocks/${modouId}`,
      headers: auth,
    });
    expect(del.statusCode).toBe(204);
    expect(await names(auth)).toEqual(['Oignons', 'Piments', 'Tomates']);
  });

  it('ne bloque ni soi-même ni un compte inconnu', async () => {
    const app = await appP;
    const me = (await app.inject({ method: 'GET', url: '/v1/me', headers: auth })).json();
    expect(
      (await app.inject({ method: 'PUT', url: `/v1/me/blocks/${me.id}`, headers: auth }))
        .statusCode,
    ).toBe(409);
    expect(
      (await app.inject({ method: 'PUT', url: '/v1/me/blocks/inconnu', headers: auth })).statusCode,
    ).toBe(404);
  });
});
