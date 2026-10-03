import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryCatalogRepo } from '../catalog/repo.js';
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
const producerRepo = new MemoryProducerRepo(catalog, users, [
  {
    productName: 'Tomates',
    searchName: 'tomates',
    category: 'legumes',
    pricePerKg: 380,
    trendPct: 8,
    source: 'Marché Sandaga, Dakar',
    updatedAt: new Date(),
  },
]);
const png = Buffer.from('89504e470d0a1a0a', 'hex');
const multipart = () => {
  const b = 'xB';
  return {
    body: Buffer.concat([
      Buffer.from(
        `--${b}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`,
      ),
      png,
      Buffer.from(`\r\n--${b}--\r\n`),
    ]),
    type: `multipart/form-data; boundary=${b}`,
  };
};

describe('producteur (US-PROD-001..006)', () => {
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async () => {} },
    usersRepo: users,
    storage: new MemoryStorage(),
    sessionStore: new MemorySessionStore(),
    catalogRepo: catalog,
    producerRepo,
  });
  let auth: Record<string, string> = {};
  let buyerAuth: Record<string, string> = {};
  beforeAll(async () => {
    const app = await appP;
    await app.ready();
    const onb = await signOnboardingToken(
      { phone: '+221771234567', isNewUser: true },
      env.JWT_SECRET,
    );
    const reg = await app.inject({
      method: 'POST',
      url: '/v1/register',
      headers: { authorization: `Bearer ${onb}` },
      payload: { firstName: 'Modou', lastName: 'Diallo', language: 'wo', role: 'producteur' },
    });
    auth = { authorization: `Bearer ${reg.json().accessToken}` };
    const onb2 = await signOnboardingToken(
      { phone: '+221771234568', isNewUser: true },
      env.JWT_SECRET,
    );
    const reg2 = await app.inject({
      method: 'POST',
      url: '/v1/register',
      headers: { authorization: `Bearer ${onb2}` },
      payload: { firstName: 'Fatou', lastName: 'Ndiaye', language: 'fr', role: 'acheteur' },
    });
    buyerAuth = { authorization: `Bearer ${reg2.json().accessToken}` };
  });
  afterAll(async () => (await appP).close());

  it('tableau de bord vide pour un nouveau producteur ; refusé à un acheteur', async () => {
    const app = await appP;
    const d = await app.inject({ method: 'GET', url: '/v1/me/producer/dashboard', headers: auth });
    expect(d.json()).toMatchObject({ isEmpty: true, counts: { active: 0, drafts: 0 } });
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/producer/dashboard', headers: buyerAuth }))
        .statusCode,
    ).toBe(403);
  });

  it('crée un brouillon, le complète en 3 étapes et le publie dans le catalogue', async () => {
    const app = await appP;
    const draft = await app.inject({
      method: 'POST',
      url: '/v1/me/producer/products',
      headers: auth,
      payload: { name: 'Tomates fraîches', category: 'legumes' },
    });
    expect(draft.statusCode).toBe(201);
    const id = draft.json().id;
    expect(draft.json()).toMatchObject({
      status: 'draft',
      completeness: 0,
      missing: ['photo', 'quantity', 'price'],
    });
    // publication refusée tant que c'est incomplet
    const early = await app.inject({
      method: 'POST',
      url: `/v1/me/producer/products/${id}/publish`,
      headers: auth,
    });
    expect(early.statusCode).toBe(400);
    expect(early.json().missing).toEqual(['photo', 'quantity', 'price']);
    // photo
    const m = multipart();
    const photo = await app.inject({
      method: 'POST',
      url: `/v1/me/producer/products/${id}/photos`,
      headers: { ...auth, 'content-type': m.type },
      payload: m.body,
    });
    expect(photo.statusCode).toBe(201);
    expect(photo.json().photoUrls).toHaveLength(1);
    expect(photo.json().completeness).toBe(40);
    // suggestion de prix
    const sug = await app.inject({
      method: 'GET',
      url: '/v1/me/producer/market/suggest?name=Tomates%20fra%C3%AEches',
      headers: auth,
    });
    expect(sug.json()).toMatchObject({ productName: 'Tomates', pricePerKg: 380 });
    // quantité & prix
    const upd = await app.inject({
      method: 'PATCH',
      url: `/v1/me/producer/products/${id}`,
      headers: auth,
      payload: { quantityKg: 50, pricePerKg: 500 },
    });
    expect(upd.json()).toMatchObject({ completeness: 100, missing: [] });
    // récapitulatif : commission 5 %
    const sum = await app.inject({
      method: 'GET',
      url: `/v1/me/producer/products/${id}/summary`,
      headers: auth,
    });
    expect(sum.json()).toMatchObject({
      gross: 25000,
      commission: 1250,
      net: 23750,
      commissionPercent: 5,
    });
    // brouillon invisible du catalogue, publié visible
    expect(
      (await app.inject({ method: 'GET', url: `/v1/catalog/products/${id}` })).statusCode,
    ).toBe(404);
    const pub = await app.inject({
      method: 'POST',
      url: `/v1/me/producer/products/${id}/publish`,
      headers: auth,
    });
    expect(pub.json().status).toBe('active');
    const cat = await app.inject({ method: 'GET', url: `/v1/catalog/products/${id}` });
    expect(cat.json()).toMatchObject({ name: 'Tomates fraîches', pricePerKg: 500, quantityKg: 50 });
    expect(cat.json().photoUrls[0]).toBe(`/v1/catalog/products/${id}/photos/0`);
    const img = await app.inject({ method: 'GET', url: cat.json().photoUrls[0] });
    expect(img.statusCode).toBe(200);
    // liste, pause, archive, republication
    const list = await app.inject({
      method: 'GET',
      url: '/v1/me/producer/products',
      headers: auth,
    });
    expect(list.json().active).toHaveLength(1);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/me/producer/products/${id}/pause`,
          headers: auth,
        })
      ).json().status,
    ).toBe('paused');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/me/producer/products/${id}/archive`,
          headers: auth,
        })
      ).json().status,
    ).toBe('archived');
    const re = await app.inject({
      method: 'POST',
      url: `/v1/me/producer/products/${id}/republish`,
      headers: auth,
    });
    expect(re.statusCode).toBe(201);
    expect(re.json()).toMatchObject({ status: 'draft', pricePerKg: 500, quantityKg: 0 });
    expect(re.json().photoUrls).toHaveLength(1);
    // un autre utilisateur ne voit pas mes produits
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/me/producer/products/${id}`,
          headers: buyerAuth,
        })
      ).statusCode,
    ).toBe(404);
  });
});
