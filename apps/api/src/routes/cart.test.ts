import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryCartRepo } from '../cart/repo.js';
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
const producer: ProductRecord['producer'] = {
  id: 'u-modou',
  firstName: 'Modou',
  lastName: 'Diallo',
  region: 'dakar',
  commune: 'Niayes',
  isCertified: true,
  isVerified: true,
  memberSince: new Date('2022-01-01'),
  avatarKey: null,
};
const prod = (id: string, name: string, price: number, qty: number): ProductRecord => ({
  id,
  producerId: producer.id,
  name,
  searchName: normalize(name),
  category: 'legumes',
  description: null,
  pricePerKg: price,
  quantityKg: qty,
  minOrderKg: 1,
  deliveryAvailable: true,
  pickupAvailable: true,
  deliveryDelay: '24–48h',
  photoKeys: [],
  status: 'active',
  ratingAvgX10: null,
  ratingCount: 0,
  createdAt: new Date(),
  producer,
});
const catalog = new MemoryCatalogRepo([
  prod('p1', 'Tomates fraîches', 500, 100),
  prod('p2', 'Oignons violets', 350, 3),
]);
const cartRepo = new MemoryCartRepo([
  {
    id: 'k1',
    name: 'Kiosque Parcelles',
    address: 'Rue 10',
    commune: 'Parcelles',
    region: 'dakar',
    lat: 14.7646,
    lng: -17.4254,
    openingHours: '7h–20h',
    phone: null,
    isActive: true,
  },
  {
    id: 'k2',
    name: 'Kiosque Thiès',
    address: 'Marché',
    commune: 'Thiès',
    region: 'thies',
    lat: 14.7886,
    lng: -16.9246,
    openingHours: '7h–20h',
    phone: null,
    isActive: true,
  },
]);

describe('panier et adresses (US-ACH-005/006)', () => {
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async () => {} },
    usersRepo: new MemoryUsersRepo(),
    storage: new MemoryStorage(),
    sessionStore: new MemorySessionStore(),
    catalogRepo: catalog,
    cartRepo,
  });
  let auth: Record<string, string> = {};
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
      payload: { firstName: 'Fatou', lastName: 'Ndiaye', language: 'fr', role: 'acheteur' },
    });
    auth = { authorization: `Bearer ${reg.json().accessToken}` };
  });
  afterAll(async () => (await appP).close());

  it('kiosques triés par distance', async () => {
    const app = await appP;
    const res = await app.inject({ method: 'GET', url: '/v1/kiosks?lat=14.76&lng=-17.42' });
    expect(res.json().items.map((k: { id: string }) => k.id)).toEqual(['k1', 'k2']);
    expect(res.json().items[0].distanceKm).toBeLessThan(2);
  });

  it('adresses : création (première = défaut), promotion, suppression', async () => {
    const app = await appP;
    const a1 = await app.inject({
      method: 'POST',
      url: '/v1/me/addresses',
      headers: auth,
      payload: {
        label: 'Maison',
        type: 'home',
        line: 'Villa 12, Cité Keur Gorgui, Dakar',
        region: 'dakar',
        department: 'Dakar',
      },
    });
    expect(a1.statusCode).toBe(201);
    expect(a1.json().isDefault).toBe(true);
    const a2 = await app.inject({
      method: 'POST',
      url: '/v1/me/addresses',
      headers: auth,
      payload: {
        label: 'Bureau',
        type: 'office',
        line: 'Immeuble Fahd, Plateau, Dakar',
        contactPhone: '+221771234567',
      },
    });
    expect(a2.json().isDefault).toBe(false);
    const bad = await app.inject({
      method: 'POST',
      url: '/v1/me/addresses',
      headers: auth,
      payload: { label: 'X', line: 'abc' },
    });
    expect(bad.statusCode).toBe(400);
    // Choisir une adresse qui n'est pas celle par défaut pour la livraison
    const picked = await app.inject({
      method: 'PATCH',
      url: '/v1/me/cart',
      headers: auth,
      payload: { mode: 'delivery', addressId: a2.json().id },
    });
    expect(picked.statusCode).toBe(200);
    expect(picked.json().address.label).toBe('Bureau');
    const reread = (await app.inject({ method: 'GET', url: '/v1/me/cart', headers: auth })).json();
    expect(reread.address.label).toBe('Bureau');
    await app.inject({
      method: 'POST',
      url: `/v1/me/addresses/${a2.json().id}/default`,
      headers: auth,
    });
    let list = (await app.inject({ method: 'GET', url: '/v1/me/addresses', headers: auth })).json()
      .items;
    expect(list.map((a: { label: string; isDefault: boolean }) => [a.label, a.isDefault])).toEqual([
      ['Bureau', true],
      ['Maison', false],
    ]);
    await app.inject({ method: 'DELETE', url: `/v1/me/addresses/${a2.json().id}`, headers: auth });
    list = (await app.inject({ method: 'GET', url: '/v1/me/addresses', headers: auth })).json()
      .items;
    expect(list).toHaveLength(1);
    expect(list[0].isDefault).toBe(true); // la suivante est promue
  });

  it('panier : lignes, plafonnement, mode de réception, fusion, total', async () => {
    const app = await appP;
    let cart = (
      await app.inject({
        method: 'PUT',
        url: '/v1/me/cart/items/p1',
        headers: auth,
        payload: { qtyKg: 5 },
      })
    ).json();
    expect(cart.summary).toMatchObject({
      subtotal: 2500,
      deliveryFee: 2000,
      total: 4500,
      itemCount: 5,
    });
    expect(cart.address.label).toBe('Maison'); // adresse par défaut proposée
    cart = (
      await app.inject({
        method: 'PUT',
        url: '/v1/me/cart/items/p2',
        headers: auth,
        payload: { qtyKg: 10 },
      })
    ).json();
    const l2 = cart.lines.find((l: { product: { id: string } }) => l.product.id === 'p2');
    expect(l2.capped).toBe(true); // 10 demandés, 3 disponibles : total calculé sur 3
    expect(cart.summary.subtotal).toBe(2500 + 3 * 350);
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/v1/me/cart/items/nope',
          headers: auth,
          payload: { qtyKg: 1 },
        })
      ).statusCode,
    ).toBe(404);
    cart = (
      await app.inject({
        method: 'PATCH',
        url: '/v1/me/cart',
        headers: auth,
        payload: { mode: 'pickup', kioskId: 'k1' },
      })
    ).json();
    expect(cart.summary.deliveryFee).toBe(0);
    expect(cart.kiosk.name).toBe('Kiosque Parcelles');
    cart = (
      await app.inject({
        method: 'POST',
        url: '/v1/me/cart/merge',
        headers: auth,
        payload: { items: [{ productId: 'p1', qtyKg: 2 }] },
      })
    ).json();
    expect(cart.lines.find((l: { product: { id: string } }) => l.product.id === 'p1').qtyKg).toBe(
      7,
    );
    cart = (
      await app.inject({
        method: 'PUT',
        url: '/v1/me/cart/items/p2',
        headers: auth,
        payload: { qtyKg: 0 },
      })
    ).json();
    expect(cart.lines).toHaveLength(1);
    expect(
      (await app.inject({ method: 'DELETE', url: '/v1/me/cart', headers: auth })).statusCode,
    ).toBe(204);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/cart', headers: auth })).json().lines,
    ).toHaveLength(0);
  });
});
