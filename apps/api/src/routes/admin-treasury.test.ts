import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryAdminRepo } from '../admin/repo.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { hashPin } from '../auth/pin.js';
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
const PIN = '482913';

describe('trésorerie : retraits validés, double approbation, journal (API-WEB-006/007)', () => {
  const users = new MemoryUsersRepo();
  const orders = new MemoryOrdersRepo();
  const withdrawals = new MemoryWithdrawalsRepo();
  const sms: string[] = [];
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async (_to: string, text: string) => void sms.push(text) },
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
  const withdraw = async (amountFcfa: number) =>
    (await appP).inject({
      method: 'POST',
      url: '/v1/me/producer/withdrawals',
      headers: auth.Prod,
      payload: { amountFcfa, pin: PIN },
    });
  const approve = async (who: string, id: string) =>
    (await appP).inject({
      method: 'POST',
      url: `/v1/admin/payouts/${id}/approve`,
      headers: auth[who],
    });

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
      await users.setPinHash(ids[key]!, await hashPin(PIN));
    };
    await reg('Prod', '+221776000001', 'producteur');
    await reg('Awa', '+221776000002', 'acheteur');
    await reg('Ousmane', '+221776000003', 'acheteur');
    await reg('Moussa', '+221776000004', 'acheteur');
    await users.addRole(ids.Awa!, 'admin');
    await users.addRole(ids.Ousmane!, 'admin');
    await users.addRole(ids.Moussa!, 'support');
    // Le producteur est aussi admin habilité : il ne pourra pas approuver son propre retrait
    await users.addRole(ids.Prod!, 'admin');
    for (const who of ['Awa', 'Ousmane', 'Prod'])
      await users.setGrant(ids[who]!, 'payouts.approve', true, null);
    await users.update(ids.Prod!, { kycStatus: 'approved' });
    // Une vente livrée de 2 000 000 FCFA (commission 100 000) payée par Wave
    const o = await orders.create(
      {
        reference: 'BZ-9001',
        buyerId: ids.Moussa!,
        status: 'delivered',
        mode: 'delivery',
        paymentMethod: 'wave',
        addressLine: null,
        addressLandmark: null,
        addressLat: null,
        addressLng: null,
        contactPhone: null,
        kioskId: null,
        subtotalFcfa: 2_000_000,
        deliveryFeeFcfa: 0,
        totalFcfa: 2_000_000,
        commissionFcfa: 100_000,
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
          qtyKg: 5000,
          unitPricePerKg: 400,
          lineTotalFcfa: 2_000_000,
          commissionFcfa: 100_000,
          negotiated: false,
        },
      ],
    );
    const p = await orders.createPayment({
      orderId: o.id,
      provider: 'wave',
      providerRef: 'wave_1',
      status: 'succeeded',
      amountFcfa: 2_000_000,
      launchUrl: null,
    });
    void p;
    await orders.update(o.id, { deliveredAt: new Date() });
  });
  afterAll(async () => (await appP).close());

  it('sous le seuil : une approbation suffit, puis le retrait part', async () => {
    const r = await withdraw(100_000);
    expect(r.json()).toMatchObject({ status: 'pending_review' });
    const list = await (
      await appP
    ).inject({ method: 'GET', url: '/v1/admin/payouts', headers: auth.Awa });
    const row = list.json().items[0];
    expect(row).toMatchObject({
      reference: expect.stringMatching(/^PAY-\d{4}-0001$/),
      control: 'Nouveau bénéficiaire',
    });
    expect(row.destination).toBe('•• 00 01');
    const ok = await approve('Awa', r.json().id);
    expect(ok.json()).toMatchObject({ status: 'done', approvedBy: 'Awa Test' });
    expect(sms.at(-1)).toMatch(/effectué/);
  });

  it('au-delà de 500 000 FCFA : deux approbateurs distincts, jamais soi-même', async () => {
    const r = await withdraw(600_000);
    const id = r.json().id as string;
    expect((await approve('Prod', id)).json()).toEqual({ error: 'own_withdrawal' });
    const first = await approve('Awa', id);
    expect(first.statusCode).toBe(202);
    expect(first.json()).toMatchObject({
      status: 'second_review',
      control: 'Montant élevé',
      firstApproval: { name: 'Awa Test' },
    });
    expect((await approve('Awa', id)).json()).toEqual({ error: 'same_approver' });
    const second = await approve('Ousmane', id);
    expect(second.json()).toMatchObject({ status: 'done', approvedBy: 'Ousmane Test' });
  });

  it('refus motivé : le montant revient sur le solde ; le support ne peut pas décider', async () => {
    const r = await withdraw(50_000);
    const id = r.json().id as string;
    const app = await appP;
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/admin/payouts/${id}/approve`,
          headers: auth.Moussa,
        })
      ).statusCode,
    ).toBe(403);
    const rej = await app.inject({
      method: 'POST',
      url: `/v1/admin/payouts/${id}/reject`,
      headers: auth.Ousmane,
      payload: { reason: 'Numéro de destination différent du compte vérifié.' },
    });
    expect(rej.json()).toMatchObject({ status: 'rejected' });
    const rev = await app.inject({
      method: 'GET',
      url: '/v1/me/producer/revenue',
      headers: auth.Prod,
    });
    // 2 000 000 − 100 000 de commission − 100 000 − 600 000 retirés = 1 200 000
    expect(rev.json().balanceFcfa).toBe(1_200_000);
  });

  it('journal des transactions : encaissement Wave, commission, filtres et envoi au contrôle refusé hors « À vérifier »', async () => {
    const app = await appP;
    const t = await app.inject({
      method: 'GET',
      url: '/v1/admin/transactions?period=tout',
      headers: auth.Awa,
    });
    const body = t.json();
    expect(body.byFlux.encaissement).toMatchObject({ count: 1, amountFcfa: 2_000_000 });
    expect(body.byFlux.commission).toMatchObject({ count: 1, amountFcfa: 100_000 });
    expect(body.kpis.successRatePct).toBe(100);
    const enc = body.items.find((x: { flux: string }) => x.flux === 'encaissement');
    const detail = await app.inject({
      method: 'GET',
      url: `/v1/admin/transactions/${encodeURIComponent(enc.id)}`,
      headers: auth.Awa,
    });
    expect(detail.json().proofs).toMatchObject({ amountMatches: true, providerRef: 'wave_1' });
    const review = await app.inject({
      method: 'POST',
      url: `/v1/admin/transactions/${encodeURIComponent(enc.id)}/review`,
      headers: auth.Awa,
      payload: {},
    });
    expect(review.json()).toEqual({ error: 'not_to_verify' });
  });
  it('deux validations simultanées : un seul décaissement', async () => {
    const r = await withdraw(20_000);
    const id = r.json().id as string;
    const before = sms.length;
    const [a, b] = await Promise.all([approve('Awa', id), approve('Ousmane', id)]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);
    expect((a.statusCode === 409 ? a : b).json()).toEqual({ error: 'not_in_review' });
    expect(sms.slice(before).filter((m) => /effectué/.test(m))).toHaveLength(1);
  });
});
