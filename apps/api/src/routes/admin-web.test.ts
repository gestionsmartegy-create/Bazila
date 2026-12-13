import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryAdminRepo } from '../admin/repo.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { hashPin } from '../auth/pin.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryNotificationsRepo } from '../notifications/repo.js';
import { MemoryUsersRepo } from '../users/repo.js';

const env = {
  NODE_ENV: 'test' as const,
  PORT: 0,
  HOST: '127.0.0.1',
  API_PUBLIC_URL: 'http://localhost:3001',
  PWA_PUBLIC_URL: 'http://localhost:5173',
  ADMIN_PUBLIC_URL: 'http://localhost:5174',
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

describe('administration web : socle (API-WEB-001/002/005/014)', () => {
  const users = new MemoryUsersRepo();
  const admin = new MemoryAdminRepo();
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async () => {} },
    usersRepo: users,
    adminRepo: admin,
    storage: null,
    sessionStore: new MemorySessionStore(),
    notificationsRepo: new MemoryNotificationsRepo(),
  });
  const ids: Record<string, string> = {};
  const auth: Record<string, Record<string, string>> = {};
  const onb = (phone: string) =>
    signOnboardingToken({ phone, isNewUser: false }, env.JWT_SECRET).then((t) => ({
      authorization: `Bearer ${t}`,
    }));

  beforeAll(async () => {
    const app = await appP;
    await app.ready();
    const reg = async (key: string, phone: string, role: string, extra?: string) => {
      const r = await app.inject({
        method: 'POST',
        url: '/v1/register',
        headers: await onb(phone).then(async () => ({
          authorization: `Bearer ${await signOnboardingToken({ phone, isNewUser: true }, env.JWT_SECRET)}`,
        })),
        payload: { firstName: key, lastName: 'Test', language: 'fr', role },
      });
      const id = r.json().user.id as string;
      ids[key] = id;
      auth[key] = { authorization: `Bearer ${r.json().accessToken}` };
      await users.setPinHash(id, await hashPin(PIN));
      if (extra) await users.addRole(id, extra as never);
    };
    await reg('Awa', '+221775000001', 'acheteur', 'super_admin');
    await reg('Ousmane', '+221775000002', 'acheteur', 'admin');
    await reg('Moussa', '+221775000003', 'acheteur', 'support');
    await reg('Fatou', '+221775000004', 'acheteur');
    await reg('Ndar', '+221775000005', 'franchise');
  });
  afterAll(async () => (await appP).close());

  it("CORS : l'origine de l'administration web est acceptée, une origine inconnue non", async () => {
    const app = await appP;
    const pre = (origin: string) =>
      app.inject({
        method: 'OPTIONS',
        url: '/v1/admin/me',
        headers: { origin, 'access-control-request-method': 'GET' },
      });
    expect((await pre('http://localhost:5174')).headers['access-control-allow-origin']).toBe(
      'http://localhost:5174',
    );
    expect(
      (await pre('https://evil.example')).headers['access-control-allow-origin'],
    ).toBeUndefined();
  });

  it("connexion de l'équipe : OTP vérifié (jeton d'onboarding) + PIN, réservée à l'équipe", async () => {
    const app = await appP;
    const login = async (phone: string, pin: string, headers?: Record<string, string>) =>
      app.inject({
        method: 'POST',
        url: '/v1/auth/staff/login',
        headers: headers ?? (await onb(phone)),
        payload: { pin },
      });
    // sans OTP (pas de jeton d'onboarding) : refusé
    expect((await login('+221775000002', PIN, {})).statusCode).toBe(401);
    // un jeton d'accès ne remplace pas l'OTP
    expect((await login('+221775000002', PIN, auth.Ousmane)).statusCode).toBe(401);
    expect((await login('+221775000002', '000111')).json()).toMatchObject({ error: 'invalid_pin' });
    // une acheteuse avec le bon PIN : pas de l'équipe
    const buyer = await login('+221775000004', PIN);
    expect(buyer.statusCode).toBe(403);
    expect(buyer.json()).toEqual({ error: 'staff_only' });
    const ok = await login('+221775000002', PIN);
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['set-cookie']).toBeUndefined(); // aucun compte mémorisé sur le poste
    expect(admin.audit.some((a) => a.action === 'staff_login' && a.adminId === ids.Ousmane)).toBe(
      true,
    );
    // compte suspendu
    await users.setSuspended(ids.Moussa!, true);
    expect((await login('+221775000003', PIN)).json()).toEqual({ error: 'suspended' });
    await users.setSuspended(ids.Moussa!, false);
  });

  it('permissions appliquées côté serveur : rôle, habilitation, hors équipe', async () => {
    const app = await appP;
    const me = async (who: string) =>
      (await app.inject({ method: 'GET', url: '/v1/admin/me', headers: auth[who] })).json();
    expect((await me('Awa')).role).toBe('super_admin');
    expect((await me('Awa')).permissions).toContain('roles.manage');
    const ousmane = await me('Ousmane');
    expect(ousmane.permissions).toContain('kyc.decide');
    expect(ousmane.permissions).not.toContain('payouts.approve');
    await users.setGrant(ids.Ousmane!, 'payouts.approve', true, ids.Awa!);
    expect((await me('Ousmane')).permissions).toContain('payouts.approve');
    // le support n'accède ni à la vue d'ensemble ni au KYC
    const sup = await app.inject({
      method: 'GET',
      url: '/v1/admin/overview',
      headers: auth.Moussa,
    });
    expect(sup.statusCode).toBe(403);
    expect(sup.json()).toMatchObject({ error: 'forbidden', permission: 'dashboard.view' });
    expect(
      (await app.inject({ method: 'GET', url: '/v1/admin/me', headers: auth.Fatou })).json(),
    ).toEqual({ error: 'staff_only' });
    // la garde admin existante accepte le Super Admin
    expect(
      (await app.inject({ method: 'GET', url: '/v1/admin/dashboard', headers: auth.Awa }))
        .statusCode,
    ).toBe(200);
  });

  it('interrupteurs de permissions : ajouter ou retirer, appliqué côté serveur', async () => {
    const app = await appP;
    const me = async (who: string) =>
      (await app.inject({ method: 'GET', url: '/v1/admin/me', headers: auth[who] })).json();
    const toggle = (id: string, permission: string, on: boolean, who = 'Awa') =>
      app.inject({
        method: 'PUT',
        url: `/v1/admin/team/${id}/permissions`,
        headers: auth[who],
        payload: { permission, on },
      });
    // Retirer au support une permission de son rôle : l'accès est vraiment bloqué.
    const off = await toggle(ids.Moussa!, 'orders.view', false);
    expect(off.statusCode).toBe(200);
    expect(off.json().permissions).not.toContain('orders.view');
    expect((await me('Moussa')).permissions).not.toContain('orders.view');
    // Lui accorder une permission que son rôle n'a pas : la vue d'ensemble s'ouvre.
    await toggle(ids.Moussa!, 'dashboard.view', true);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/admin/overview', headers: auth.Moussa }))
        .statusCode,
    ).not.toBe(403);
    // Revenir en arrière rend l'état du rôle, sans ligne en trop.
    await toggle(ids.Moussa!, 'orders.view', true);
    await toggle(ids.Moussa!, 'dashboard.view', false);
    expect((await me('Moussa')).permissions).toContain('orders.view');
    expect((await me('Moussa')).permissions).not.toContain('dashboard.view');
    expect(await users.listGrants(ids.Moussa!)).toEqual([]);
    // Garde-fous : réservé au Super Admin, pas sur soi, un Super Admin garde tout,
    // la gestion de l'équipe n'est pas un interrupteur.
    expect((await toggle(ids.Moussa!, 'orders.view', false, 'Ousmane')).statusCode).toBe(403);
    expect((await toggle(ids.Awa!, 'orders.view', false)).json()).toEqual({ error: 'self' });
    expect((await toggle(ids.Moussa!, 'roles.manage', true)).statusCode).toBe(400);
  });

  it('KYC : risque élevé et second contrôle par un autre membre de l’équipe', async () => {
    const app = await appP;
    const old = new Date(Date.now() - 3 * 86_400_000);
    await users.update(ids.Ndar!, { kycStatus: 'pending', kycSubmittedAt: old });
    const queue = await app.inject({
      method: 'GET',
      url: '/v1/admin/kyc-queue?tab=risque',
      headers: auth.Ousmane,
    });
    const row = queue.json().items.find((r: { userId: string }) => r.userId === ids.Ndar);
    expect(row.risk).toBe('eleve'); // franchisé, pièces manquantes, attente > 24 h
    expect(row.reference).toMatch(/^KYC-[0-9A-F]+$/);

    await app.inject({
      method: 'PUT',
      url: '/v1/admin/settings',
      headers: auth.Awa,
      payload: { kycDualControlHighRisk: true },
    });
    const approve = (who: string) =>
      app.inject({ method: 'POST', url: `/v1/admin/kyc/${ids.Ndar}/approve`, headers: auth[who] });
    const first = await approve('Ousmane');
    expect(first.statusCode).toBe(202);
    expect(first.json()).toMatchObject({ secondReview: true, kycStatus: 'pending' });
    expect((await approve('Ousmane')).json()).toEqual({ error: 'same_approver' });
    const review = await app.inject({
      method: 'GET',
      url: `/v1/admin/kyc/${ids.Ndar}/review`,
      headers: auth.Awa,
    });
    expect(review.json().firstApproval.adminId).toBe(ids.Ousmane);
    const second = await approve('Awa');
    expect(second.statusCode).toBe(200);
    expect(second.json().kycStatus).toBe('approved');
  });

  it('KYC : demander un complément renvoie le dossier à l’utilisateur', async () => {
    const app = await appP;
    await users.update(ids.Fatou!, { kycStatus: 'pending', kycSubmittedAt: new Date() });
    const r = await app.inject({
      method: 'POST',
      url: `/v1/admin/kyc/${ids.Fatou}/request-info`,
      headers: auth.Ousmane,
      payload: {
        document: 'selfie',
        message: 'Le selfie est flou, reprenez-le en pleine lumière.',
      },
    });
    expect(r.json()).toEqual({ userId: ids.Fatou, status: 'a_completer' });
    expect((await users.findById(ids.Fatou!))!.kycRejectionReason).toMatch(/^Complément demandé/);
  });

  it('paramètres : nouvelles règles et historique des changements', async () => {
    const app = await appP;
    await app.inject({
      method: 'PUT',
      url: '/v1/admin/settings',
      headers: auth.Awa,
      payload: { payoutDualApprovalThresholdFcfa: 750_000 },
    });
    const h = await app.inject({
      method: 'GET',
      url: '/v1/admin/settings/history',
      headers: auth.Ousmane,
    });
    const last = h.json().items[0];
    expect(last).toMatchObject({
      key: 'payoutDualApprovalThresholdFcfa',
      newValue: 750_000,
      changedBy: 'Awa Test',
    });
  });

  it('utilisateurs paginés et recherche ; le support voit les numéros masqués', async () => {
    const app = await appP;
    const page = await app.inject({
      method: 'GET',
      url: '/v1/admin/users/page?pageSize=5&role=staff',
      headers: auth.Ousmane,
    });
    expect(page.json().total).toBe(3);
    expect(page.json().counts.newToday).toBeGreaterThanOrEqual(5);
    const s = await app.inject({
      method: 'GET',
      url: '/v1/admin/search?q=fatou',
      headers: auth.Moussa,
    });
    expect(s.json().users[0].phone).not.toContain('775000004');
    expect(s.json().kyc).toEqual([]); // pas de permission KYC pour le support
  });
});
