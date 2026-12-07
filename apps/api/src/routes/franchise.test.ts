import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryCartRepo } from '../cart/repo.js';
import { MemoryCatalogRepo, normalize, type ProductRecord } from '../catalog/repo.js';
import { MemoryFranchiseRepo } from '../franchise/repo.js';
import { MemoryNotificationsRepo } from '../notifications/repo.js';
import { MemoryProducerRepo } from '../producer/repo.memory.js';
import { MemoryStorage } from '../storage/s3.js';
import { MemoryUsersRepo } from '../users/repo.js';
import { kioskLabel } from './franchise.js';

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
const now = new Date('2026-10-04T08:00:00Z');
const producerRepo = new MemoryProducerRepo(catalog, users, [
  {
    productName: 'Tomates',
    searchName: 'tomates',
    category: 'legumes',
    pricePerKg: 380,
    trendPct: 8,
    source: 'Marché Sandaga, Dakar',
    updatedAt: now,
  },
]);
const franchiseRepo = new MemoryFranchiseRepo([
  {
    id: 'k1',
    name: 'Kiosque Parcelles',
    address: 'Unité 12',
    commune: 'Parcelles Assainies',
    region: 'dakar',
    lat: 14.7,
    lng: -17.4,
    openingHours: '7h–20h',
    phone: null,
    isActive: true,
    franchiseeId: 'u2',
  },
]);
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

describe('franchisé : kiosque, suroffre, label (US-FRA-001 socle, US-FRA-005, US-FRA-006)', () => {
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
    franchiseRepo,
    notificationsRepo: new MemoryNotificationsRepo(),
  });
  let producer: Record<string, string> = {},
    franchise: Record<string, string> = {},
    admin: Record<string, string> = {},
    franchiseId = '';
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
    const p = await reg('+221775000001', 'Modou', 'producteur');
    producer = p.auth;
    const f = await reg('+221775000002', 'Fatou', 'franchise');
    franchise = f.auth;
    franchiseId = f.id;
    const a = await reg('+221775000003', 'Admin', 'acheteur');
    await users.addRole(a.id, 'admin');
    await users.addRole(a.id, 'super_admin'); // règles métier : Super Admin seulement
    admin = a.auth;
    const mk = (id: string, name: string, qty: number, commune: string): ProductRecord => ({
      id,
      producerId: p.id,
      name,
      searchName: normalize(name),
      category: 'legumes',
      description: null,
      pricePerKg: 350,
      quantityKg: qty,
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
        commune,
        isCertified: false,
        isVerified: false,
        memberSince: now,
        avatarKey: null,
      },
    });
    catalog.products.push(
      mk('p1', 'Tomates fraîches', 4000, 'Niayes'),
      mk('p2', 'Tomates cerises', 1500, 'Niayes'),
      mk('p3', 'Oignons violets', 800, 'Thiès'),
    );
  });
  afterAll(async () => (await appP).close());

  it('signale une suroffre quand le volume actif dépasse le seuil, et la lève sous le seuil', async () => {
    const app = await appP;
    const r = await app.inject({ method: 'GET', url: '/v1/market/prices', headers: franchise });
    expect(r.statusCode).toBe(200);
    expect(r.json().oversupply).toMatchObject({
      productName: 'Tomates',
      key: 'tomates',
      region: 'Niayes',
      totalKg: 5500,
      thresholdKg: 5000,
    });
    // seuil relevé par l'admin → plus de suroffre
    await app.inject({
      method: 'PUT',
      url: '/v1/admin/settings',
      headers: admin,
      payload: { oversupplyThresholdKg: 6000 },
    });
    expect(
      (await app.inject({ method: 'GET', url: '/v1/market/prices', headers: franchise })).json()
        .oversupply,
    ).toBeNull();
    await app.inject({
      method: 'PUT',
      url: '/v1/admin/settings',
      headers: admin,
      payload: { oversupplyThresholdKg: 5000 },
    });
  });

  it('expose le kiosque rattaché au franchisé et refuse les autres rôles', async () => {
    const app = await appP;
    franchiseRepo.kiosks[0]!.franchiseeId = franchiseId;
    const r = await app.inject({
      method: 'GET',
      url: '/v1/me/franchise/kiosk',
      headers: franchise,
    });
    expect(r.json().kiosk).toMatchObject({
      name: 'Kiosque Parcelles',
      commune: 'Parcelles Assainies',
    });
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/franchise/kiosk', headers: producer }))
        .statusCode,
    ).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/v1/me/franchise/label' })).statusCode).toBe(
      401,
    );
  });

  it('label kiosque : photos, visite d’agent (une seule ouverte), validation admin', async () => {
    const app = await appP;
    let l = (
      await app.inject({ method: 'GET', url: '/v1/me/franchise/label', headers: franchise })
    ).json();
    expect(l).toMatchObject({ certified: false, done: 0, total: 5, progressPct: 0 });
    const upload = async (kind: string) => {
      const b = 'b';
      const body = Buffer.concat([
        Buffer.from(
          `--${b}\r\nContent-Disposition: form-data; name="type"\r\n\r\n${kind}\r\n--${b}\r\nContent-Disposition: form-data; name="file"; filename="x.png"\r\nContent-Type: image/png\r\n\r\n`,
        ),
        png,
        Buffer.from(`\r\n--${b}--\r\n`),
      ]);
      return app.inject({
        method: 'POST',
        url: '/v1/me/franchise/label/photos',
        headers: { ...franchise, 'content-type': `multipart/form-data; boundary=${b}` },
        payload: body,
      });
    };
    expect((await upload('kiosk')).statusCode).toBe(201);
    l = (await upload('display')).json();
    expect(
      l.steps.filter((s: { done: boolean }) => s.done).map((s: { key: string }) => s.key),
    ).toEqual(['kiosk_photo', 'display_photo']);
    expect(l.progressPct).toBe(40);
    const v = await app.inject({
      method: 'POST',
      url: '/v1/me/franchise/visit-request',
      headers: franchise,
      payload: { slot: 'Mardi matin' },
    });
    expect(v.statusCode).toBe(201);
    expect(v.json().visitRequest).toMatchObject({ slot: 'Mardi matin' });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/franchise/visit-request',
          headers: franchise,
          payload: { slot: 'Jeudi' },
        })
      ).statusCode,
    ).toBe(409);
    // l'admin voit la demande puis la marque effectuée ; puis certifie le kiosque
    const dash = (
      await app.inject({ method: 'GET', url: '/v1/admin/dashboard', headers: admin })
    ).json();
    expect(dash.pendingValidations.some((p: { kind: string }) => p.kind === 'visit')).toBe(true);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/admin/visit-requests/${v.json().visitRequest.id}/done`,
          headers: admin,
        })
      ).json().status,
    ).toBe('done');
    l = (
      await app.inject({ method: 'GET', url: '/v1/me/franchise/label', headers: franchise })
    ).json();
    expect(l.steps.find((s: { key: string }) => s.key === 'agent_visit').done).toBe(true);
    expect(l.progressPct).toBe(60);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/admin/users/${franchiseId}/certify`,
          headers: admin,
          payload: { certified: true },
        })
      ).json().isCertified,
    ).toBe(true);
    l = (
      await app.inject({ method: 'GET', url: '/v1/me/franchise/label', headers: franchise })
    ).json();
    expect(l).toMatchObject({ certified: true, progressPct: 100 });
    const inbox = (
      await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: franchise })
    ).json();
    expect(inbox.items.map((n: { title: string }) => n.title)).toEqual([
      'Label BAZILA obtenu 🏅',
      'Visite effectuée ✓',
      'Visite demandée',
    ]);
  });

  it('kioskLabel : identité validée par le KYC ou par les deux faces de la CNI', () => {
    const base = { userId: 'u', objectKey: 'k', contentType: 'image/png', createdAt: now };
    const s = kioskLabel({
      docs: [
        { ...base, id: '1', type: 'cni_front' },
        { ...base, id: '2', type: 'cni_back' },
      ],
      kycApproved: false,
      certified: false,
      visits: [],
    });
    expect(s.steps.find((x) => x.key === 'identity')?.done).toBe(true);
    expect(s.progressPct).toBe(20);
  });
});
