import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryCartRepo } from '../cart/repo.js';
import { MemoryCatalogRepo, normalize } from '../catalog/repo.js';
import { MemoryFranchiseRepo } from '../franchise/repo.js';
import { MemoryNotificationsRepo } from '../notifications/repo.js';
import { MemoryOrdersRepo } from '../orders/repo.js';
import { SonatelOrangeMoneyProvider } from '../payments/orange-money.js';
import type { PaymentProvider } from '../payments/provider.js';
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
  ORANGE_MONEY_PROVIDER: 'mock' as const,
};
const kiosk = {
  id: 'k1',
  name: 'Kiosque BAZILA Parcelles',
  address: 'Rue 10',
  commune: 'Parcelles Assainies',
  region: 'dakar' as const,
  lat: 14.76,
  lng: -17.42,
  openingHours: '7h–20h',
  phone: '+221770000201',
  isActive: true,
};

/** App isolée : acheteur connecté, 100 kg de tomates à 500 FCFA/kg, panier de 10 kg en retrait. */
function setup(orangeMoneyProvider?: PaymentProvider) {
  const users = new MemoryUsersRepo();
  const catalog = new MemoryCatalogRepo([]);
  const sent: string[] = [];
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async (_to, m) => void sent.push(m) },
    usersRepo: users,
    storage: new MemoryStorage(),
    sessionStore: new MemorySessionStore(),
    catalogRepo: catalog,
    cartRepo: new MemoryCartRepo([kiosk]),
    producerRepo: new MemoryProducerRepo(catalog, users),
    franchiseRepo: new MemoryFranchiseRepo([{ ...kiosk, franchiseeId: null }]),
    ordersRepo: new MemoryOrdersRepo(),
    notificationsRepo: new MemoryNotificationsRepo(),
    ...(orangeMoneyProvider ? { orangeMoneyProvider } : {}),
  });
  const ctx = { appP, catalog, sent, buyer: {} as Record<string, string> };
  const reg = async (phone: string, role: string) => {
    const app = await appP;
    const onb = await signOnboardingToken({ phone, isNewUser: true }, env.JWT_SECRET);
    const r = await app.inject({
      method: 'POST',
      url: '/v1/register',
      headers: { authorization: `Bearer ${onb}` },
      payload: { firstName: 'Test', lastName: 'Test', language: 'fr', role },
    });
    return {
      auth: { authorization: `Bearer ${r.json().accessToken}` },
      id: r.json().user.id as string,
    };
  };
  beforeAll(async () => {
    const app = await appP;
    await app.ready();
    ctx.buyer = (await reg('+221776100001', 'acheteur')).auth;
    const producerId = (await reg('+221776100002', 'producteur')).id;
    catalog.products.push({
      id: 'p1',
      producerId,
      name: 'Tomates fraîches',
      searchName: normalize('Tomates fraîches'),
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
      createdAt: new Date(),
      producer: {
        id: producerId,
        firstName: 'Modou',
        lastName: 'Test',
        region: 'dakar',
        commune: 'Niayes',
        isCertified: false,
        isVerified: false,
        memberSince: new Date(),
        avatarKey: null,
      },
    });
    await app.inject({
      method: 'POST',
      url: '/v1/me/cart/merge',
      headers: ctx.buyer,
      payload: { items: [{ productId: 'p1', qtyKg: 10 }] },
    });
    await app.inject({
      method: 'PATCH',
      url: '/v1/me/cart',
      headers: ctx.buyer,
      payload: { mode: 'pickup', kioskId: 'k1' },
    });
  });
  afterAll(async () => (await appP).close());
  return ctx;
}

const checkoutOrangeMoney = async (ctx: ReturnType<typeof setup>) => {
  const app = await ctx.appP;
  const r = await app.inject({
    method: 'POST',
    url: '/v1/me/orders/checkout',
    headers: ctx.buyer,
    payload: { method: 'orange_money' },
  });
  expect(r.statusCode, r.body).toBe(201);
  return r.json() as {
    order: { id: string; reference: string; status: string; paymentMethod: string };
    launchUrl: string;
    paymentId: string;
  };
};
const orderNotes = async (ctx: ReturnType<typeof setup>, id: string) =>
  (
    await (await ctx.appP).inject({ method: 'GET', url: `/v1/me/orders/${id}`, headers: ctx.buyer })
  ).json() as { status: string; events: { status: string; note: string | null }[] };

describe('Orange Money simulé (US-ACH-013)', () => {
  const ctx = setup();

  it('expose Orange Money dans les moyens disponibles', async () => {
    const s = await (await ctx.appP).inject({ method: 'GET', url: '/v1/settings/public' });
    expect(s.json().paymentMethods).toEqual(['wave', 'orange_money', 'cash_on_delivery']);
  });

  it('session Orange Money, confirmation, stock décrémenté, SMS', async () => {
    const app = await ctx.appP;
    const { order: o, launchUrl, paymentId } = await checkoutOrangeMoney(ctx);
    expect(o.status).toBe('pending_payment');
    expect(o.paymentMethod).toBe('orange_money');
    expect(launchUrl).toBe(`http://localhost:5173/pay/mock/${paymentId}`);
    const mock = await app.inject({
      method: 'GET',
      url: `/v1/payments/mock/${paymentId}`,
      headers: ctx.buyer,
    });
    expect(mock.json()).toMatchObject({ method: 'orange_money', amountFcfa: 5000 });
    const ok = await app.inject({
      method: 'POST',
      url: `/v1/payments/mock/${paymentId}/settle`,
      headers: ctx.buyer,
      payload: { outcome: 'succeeded' },
    });
    expect(ok.json().status).toBe('confirmed');
    expect((await ctx.catalog.findById('p1'))!.quantityKg).toBe(90);
    expect(ctx.sent.some((m) => m.includes(`commande ${o.reference} confirmée`))).toBe(true);
    expect((await orderNotes(ctx, o.id)).events).toContainEqual(
      expect.objectContaining({ status: 'confirmed', note: 'Paiement Orange Money reçu' }),
    );
  });
});

describe('Orange Money via Sonatel : notification revérifiée auprès de l’API', () => {
  /** Faux Sonatel : mémorise la référence du QR créé et sert la transaction correspondante. */
  const sonatel = { reference: '', status: 'SUCCESS', amount: 5000, lookups: 0 };
  const fakeFetch = (async (url: string, init: RequestInit = {}) => {
    if (url.endsWith('/oauth/v1/token'))
      return new Response(JSON.stringify({ access_token: 't', expires_in: 900 }));
    if (url.endsWith('/api/eWallet/v4/qrcode')) {
      sonatel.reference = JSON.parse(String(init.body)).reference;
      return new Response(
        JSON.stringify({
          qrId: `qr_${sonatel.reference}`,
          deepLinks: { MAXIT: 'https://sugu.test/mp/1' },
        }),
      );
    }
    sonatel.lookups++;
    const id = new URL(url).searchParams.get('transactionId');
    return new Response(
      JSON.stringify(
        id === 'MP1'
          ? [
              {
                transactionId: 'MP1',
                reference: sonatel.reference,
                type: 'MERCHANT_PAYMENT',
                status: sonatel.status,
                amount: { value: sonatel.amount, unit: 'XOF' },
                partner: { idType: 'CODE', id: '581234' },
              },
            ]
          : [],
      ),
    );
  }) as unknown as typeof fetch;
  const ctx = setup(
    new SonatelOrangeMoneyProvider({
      apiKey: 'k',
      apiSecret: 's',
      merchantCode: '581234',
      baseUrl: 'https://sonatel.test',
      fetch: fakeFetch,
    }),
  );
  const notify = async (body: object) =>
    (await ctx.appP).inject({
      method: 'POST',
      url: '/v1/payments/orange-money/webhook',
      payload: { type: 'MERCHANT_PAYMENT', transactionId: 'MP1', status: 'SUCCESS', ...body },
    });

  it('un montant différent de la commande ne confirme rien', async () => {
    const { order: o } = await checkoutOrangeMoney(ctx);
    sonatel.amount = 100;
    expect((await notify({})).statusCode).toBe(202);
    expect((await orderNotes(ctx, o.id)).status).toBe('pending_payment');
    sonatel.amount = 5000;
  });

  it('transaction encore en cours chez Sonatel : 503 pour que Sonatel renvoie plus tard', async () => {
    sonatel.status = 'PENDING';
    expect((await notify({})).statusCode).toBe(503);
    sonatel.status = 'SUCCESS';
  });

  it('notification inconnue de Sonatel : rejet définitif (401)', async () => {
    expect((await notify({ transactionId: 'FAUX' })).statusCode).toBe(401);
  });

  it('paiement réussi : commande confirmée une seule fois malgré les renvois', async () => {
    const r1 = await notify({});
    expect(r1.statusCode).toBe(202);
    expect(r1.body).toBe('');
    expect((await notify({})).statusCode).toBe(202); // livraison « au moins une fois »
    const pending = (
      await (await ctx.appP).inject({ method: 'GET', url: '/v1/me/orders', headers: ctx.buyer })
    ).json().items[0] as { id: string };
    const o = await orderNotes(ctx, pending.id);
    expect(o.status).toBe('confirmed');
    expect(o.events.filter((e) => e.status === 'confirmed')).toHaveLength(1);
    expect((await ctx.catalog.findById('p1'))!.quantityKg).toBe(90);
    expect(sonatel.lookups).toBeGreaterThan(0);
  });
});
