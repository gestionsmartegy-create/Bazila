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
  prod('p3', 'Riz local', 400, 500),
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

describe('livraison par zone (frais fixe, plafond 20 kg, hors zone)', () => {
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
      { phone: '+221771234568', isNewUser: true },
      env.JWT_SECRET,
    );
    const reg = await app.inject({
      method: 'POST',
      url: '/v1/register',
      headers: { authorization: `Bearer ${onb}` },
      payload: { firstName: 'Awa', lastName: 'Sarr', language: 'fr', role: 'acheteur' },
    });
    auth = { authorization: `Bearer ${reg.json().accessToken}` };
  });
  afterAll(async () => (await appP).close());

  const useAddress = async (region: string | null, department: string | null) => {
    const app = await appP;
    const a = await app.inject({
      method: 'POST',
      url: '/v1/me/addresses',
      headers: auth,
      payload: { label: 'Test', line: 'Rue 1, quartier test', region, department },
    });
    expect(a.statusCode, a.body).toBe(201);
    return (
      await app.inject({
        method: 'PATCH',
        url: '/v1/me/cart',
        headers: auth,
        payload: { mode: 'delivery', addressId: a.json().id },
      })
    ).json();
  };
  const setQty = async (qtyKg: number) =>
    (
      await (
        await appP
      ).inject({
        method: 'PUT',
        url: '/v1/me/cart/items/p3',
        headers: auth,
        payload: { qtyKg },
      })
    ).json();
  const checkout = async () =>
    (await appP).inject({
      method: 'POST',
      url: '/v1/me/orders/checkout',
      headers: auth,
      payload: { method: 'cash_on_delivery' },
    });

  it('frais fixe selon le département : Dakar 2 000, banlieue 3 000', async () => {
    await setQty(10);
    let cart = await useAddress('dakar', 'Dakar');
    expect(cart.delivery).toMatchObject({
      status: 'zone',
      zoneName: 'Dakar intra-muros',
      feeFcfa: 2000,
      maxKg: 20,
      weightKg: 10,
    });
    expect(cart.summary).toMatchObject({ subtotal: 4000, deliveryFee: 2000, total: 6000 });
    cart = await useAddress('dakar', 'Pikine');
    expect(cart.delivery).toMatchObject({ status: 'zone', zoneName: 'Banlieue', feeFcfa: 3000 });
    expect(cart.summary.total).toBe(7000);
  });

  it('au-delà de 20 kg : frais à convenir, hors total, commande possible', async () => {
    await useAddress('dakar', 'Dakar');
    const cart = await setQty(21);
    expect(cart.delivery).toMatchObject({ status: 'over_weight', feeFcfa: 0 });
    expect(cart.summary).toMatchObject({ deliveryFee: 0, total: 21 * 400 });
    expect((await setQty(20)).delivery.status).toBe('zone'); // 20 kg pile : frais fixe
  });

  it('hors zone avec kiosque dans la région : livraison par le franchisé', async () => {
    await setQty(5);
    const cart = await useAddress('thies', 'Mbour');
    expect(cart.delivery).toMatchObject({ status: 'franchise', zoneName: null, feeFcfa: 2000 });
  });

  it('hors zone sans kiosque : adresse pas encore prise en charge, commande refusée', async () => {
    await setQty(5);
    const cart = await useAddress('tambacounda', 'Tambacounda');
    expect(cart.delivery).toMatchObject({ status: 'not_served', feeFcfa: 0 });
    expect(cart.summary.deliveryFee).toBe(0);
    const r = await checkout();
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toBe('delivery_not_served');
  });

  it('adresse sans département (ancienne adresse) : à compléter avant de commander', async () => {
    await setQty(5);
    const cart = await useAddress(null, null);
    expect(cart.delivery.status).toBe('address_incomplete');
    const r = await checkout();
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('address_incomplete');
  });

  it('le département doit appartenir à la région ; changer de région efface le département', async () => {
    const app = await appP;
    const bad = await app.inject({
      method: 'POST',
      url: '/v1/me/addresses',
      headers: auth,
      payload: { label: 'X', line: 'Rue 2, test', region: 'thies', department: 'Pikine' },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBe('department_mismatch');
    const cart = await useAddress('dakar', 'Rufisque');
    const moved = await app.inject({
      method: 'PATCH',
      url: `/v1/me/addresses/${cart.address.id}`,
      headers: auth,
      payload: { region: 'thies' },
    });
    expect(moved.json()).toMatchObject({ region: 'thies', department: null });
  });

  it('le retrait au kiosque reste sans frais de livraison', async () => {
    const app = await appP;
    await setQty(30);
    const cart = (
      await app.inject({
        method: 'PATCH',
        url: '/v1/me/cart',
        headers: auth,
        payload: { mode: 'pickup', kioskId: 'k1' },
      })
    ).json();
    expect(cart.delivery).toBeNull();
    expect(cart.summary.deliveryFee).toBe(0);
  });
});
