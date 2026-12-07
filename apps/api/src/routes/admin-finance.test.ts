import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryAdminRepo } from '../admin/repo.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryNotificationsRepo } from '../notifications/repo.js';
import { MemoryOrdersRepo } from '../orders/repo.js';
import { MemoryWithdrawalsRepo } from '../revenue/repo.js';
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

describe('finance : commission, soldes attendus par canal et rapprochement', () => {
  const users = new MemoryUsersRepo();
  const orders = new MemoryOrdersRepo();
  const withdrawals = new MemoryWithdrawalsRepo();
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    usersRepo: users,
    adminRepo: new MemoryAdminRepo(),
    ordersRepo: orders,
    withdrawalsRepo: withdrawals,
    storage: null,
    sessionStore: new MemorySessionStore(),
    notificationsRepo: new MemoryNotificationsRepo(),
  });
  const ids: Record<string, string> = {};
  const auth: Record<string, Record<string, string>> = {};
  const sale = async (ref: string, provider: 'wave' | 'orange_money', amount: number) => {
    const commission = Math.round(amount * 0.03);
    const o = await orders.create(
      {
        reference: ref,
        buyerId: ids.Buyer!,
        status: 'delivered',
        mode: 'delivery',
        paymentMethod: provider,
        addressLine: null,
        addressLandmark: null,
        addressLat: null,
        addressLng: null,
        contactPhone: null,
        kioskId: null,
        subtotalFcfa: amount,
        deliveryFeeFcfa: 0,
        totalFcfa: amount,
        commissionFcfa: commission,
        itemCount: 1,
        etaLabel: null,
        agentName: null,
        agentPhone: null,
      },
      [
        {
          productId: null,
          producerId: ids.Prod!,
          productName: 'Oignons',
          category: 'legumes',
          qtyKg: amount / 500,
          unitPricePerKg: 500,
          lineTotalFcfa: amount,
          commissionFcfa: commission,
          negotiated: false,
        },
      ],
    );
    await orders.createPayment({
      orderId: o.id,
      provider,
      providerRef: `${ref}-pay`,
      status: 'succeeded',
      amountFcfa: amount,
      launchUrl: null,
    });
    await orders.update(o.id, { deliveredAt: new Date() });
  };

  beforeAll(async () => {
    const app = await appP;
    await app.ready();
    const reg = async (key: string, phone: string, role: string) => {
      const onb = await signOnboardingToken({ phone, isNewUser: true }, env.JWT_SECRET);
      const r = await app.inject({
        method: 'POST',
        url: '/v1/register',
        headers: { authorization: `Bearer ${onb}` },
        payload: { firstName: key, lastName: 'Test', language: 'fr', role },
      });
      ids[key] = r.json().user.id;
      auth[key] = { authorization: `Bearer ${r.json().accessToken}` };
    };
    await reg('Prod', '+221776100001', 'producteur');
    await reg('Buyer', '+221776100002', 'acheteur');
    await reg('Admin', '+221776100003', 'acheteur');
    await reg('Support', '+221776100004', 'acheteur');
    await users.addRole(ids.Admin!, 'super_admin');
    await users.addRole(ids.Support!, 'support');
    await app.inject({
      method: 'PUT',
      url: '/v1/admin/settings',
      headers: auth.Admin,
      payload: { producerCommissionPercent: 3 },
    });
    await sale('BZ-1', 'wave', 100_000);
    await sale('BZ-2', 'orange_money', 50_000);
    await withdrawals.create({
      userId: ids.Prod!,
      amountFcfa: 30_000,
      feeFcfa: 0,
      destinationKind: 'wave',
      destinationPhone: '+221776100001',
      status: 'done',
    });
  });
  afterAll(async () => (await appP).close());

  it('calcule la commission BAZILA, les soldes attendus et ce que représentent les fonds', async () => {
    const r = await (
      await appP
    ).inject({
      method: 'GET',
      url: '/v1/admin/finance?period=30j&refresh=1',
      headers: auth.Admin,
    });
    expect(r.statusCode).toBe(200);
    const d = r.json();
    expect(d.commissionPercent).toBe(3);
    expect(d.commission.gmvFcfa).toBe(150_000);
    expect(d.commission.commissionFcfa).toBe(4_500);
    const wave = d.accounts.find((a: { channel: string }) => a.channel === 'wave');
    const om = d.accounts.find((a: { channel: string }) => a.channel === 'orange_money');
    expect(wave).toMatchObject({
      collectedFcfa: 100_000,
      paidOutFcfa: 30_000,
      expectedFcfa: 70_000,
    });
    expect(om).toMatchObject({ collectedFcfa: 50_000, expectedFcfa: 50_000, gapFcfa: null });
    // 120 000 détenus = 115 500 dus au producteur (145 500 nets − 30 000 retirés) + 4 500 de commission
    expect(d.holdings).toMatchObject({
      heldFcfa: 120_000,
      dueToProducersFcfa: 115_500,
      commissionFcfa: 4_500,
      unexplainedFcfa: 0,
    });
  });

  it('un relevé déclaré fait apparaître l’écart ; le support ne peut pas en saisir', async () => {
    const app = await appP;
    const denied = await app.inject({
      method: 'POST',
      url: '/v1/admin/finance/statements',
      headers: auth.Support,
      payload: { provider: 'orange_money', balanceFcfa: 1, asOf: '2026-12-05' },
    });
    expect(denied.statusCode).toBe(403);
    const ok = await app.inject({
      method: 'POST',
      url: '/v1/admin/finance/statements',
      headers: auth.Admin,
      payload: { provider: 'orange_money', balanceFcfa: 47_500, asOf: '2026-12-05', note: 'test' },
    });
    expect(ok.statusCode).toBe(201);
    const d = (
      await app.inject({ method: 'GET', url: '/v1/admin/finance', headers: auth.Admin })
    ).json();
    const om = d.accounts.find((a: { channel: string }) => a.channel === 'orange_money');
    expect(om.statement.balanceFcfa).toBe(47_500);
    expect(om.gapFcfa).toBe(-2_500);
  });
});
