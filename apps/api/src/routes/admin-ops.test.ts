import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryAdminRepo } from '../admin/repo.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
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

describe('opérations et gouvernance (API-WEB-009..013)', () => {
  const users = new MemoryUsersRepo();
  const admin = new MemoryAdminRepo();
  const sms: { to: string; text: string }[] = [];
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async (to: string, text: string) => void sms.push({ to, text }) },
    usersRepo: users,
    adminRepo: admin,
    storage: null,
    sessionStore: new MemorySessionStore(),
    notificationsRepo: new MemoryNotificationsRepo(),
  });
  const ids: Record<string, string> = {};
  const auth: Record<string, Record<string, string>> = {};
  const call = async (
    who: string,
    method: 'GET' | 'POST' | 'DELETE',
    url: string,
    payload?: object,
  ) =>
    (await appP).inject({
      method,
      url: `/v1/admin${url}`,
      headers: auth[who],
      ...(payload ? { payload } : {}),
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
    };
    await reg('Awa', '+221778000001', 'acheteur');
    await reg('Ousmane', '+221778000002', 'acheteur');
    await reg('Moussa', '+221778000003', 'acheteur');
    await reg('Mamadou', '+221778000004', 'franchise');
    await users.addRole(ids.Awa!, 'super_admin');
    await users.addRole(ids.Ousmane!, 'admin');
    await users.addRole(ids.Moussa!, 'support');
  });
  afterAll(async () => (await appP).close());

  it("kiosque : dossier → contrôles → activation refusée tant qu'un contrôle manque", async () => {
    const created = await call('Ousmane', 'POST', '/kiosks', {
      name: 'Kiosque Grand-Yoff',
      address: 'Rue GY-12',
      region: 'Dakar',
      operatorPhone: '+221778000004',
    });
    expect(created.statusCode).toBe(201);
    const k = created.json();
    expect(k).toMatchObject({
      status: 'a_valider',
      operator: { name: 'Mamadou Test' },
      canActivate: false,
    });
    // l'admin sans habilitation ne peut pas activer
    expect((await call('Ousmane', 'POST', `/kiosks/${k.id}/activate`)).statusCode).toBe(403);
    await call('Ousmane', 'POST', `/kiosks/${k.id}/checks/pre_dossier`, {
      state: 'ok',
      note: 'Contrat signé',
    });
    await call('Ousmane', 'POST', `/kiosks/${k.id}/checks/audit_terrain`, {
      state: 'ok',
      lat: 14.73,
      lng: -17.45,
    });
    const blocked = await call('Awa', 'POST', `/kiosks/${k.id}/activate`);
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json()).toEqual({ error: 'blocked', missing: ['test_encaissement'] });
    await call('Ousmane', 'POST', `/kiosks/${k.id}/checks/test_encaissement`, {
      state: 'ok',
      note: 'Reçu Wave OK',
    });
    const active = await call('Awa', 'POST', `/kiosks/${k.id}/activate`);
    expect(active.json()).toMatchObject({
      status: 'actif',
      currentControl: 'Suivi renforcé (30 jours)',
    });
    const list = await call('Ousmane', 'GET', '/kiosks?tab=actif');
    expect(
      list.json().coverage.find((c: { region: string }) => c.region === 'Dakar'),
    ).toMatchObject({ active: 1 });
  });

  it("support : réinitialisation sans secret, preuve d'identité exigée, récupération à double contrôle", async () => {
    const t = await call('Moussa', 'POST', '/support/tickets', {
      phone: '+221778000004',
      request: 'Compte verrouillé après plusieurs tentatives',
      control: 'identite',
      priority: 'haute',
    });
    expect(t.json()).toMatchObject({ reference: 'SUP-9001', user: { phone: '+221 77 XXX XX XX' } });
    expect(
      (await call('Moussa', 'POST', `/support/users/${ids.Mamadou}/reset-access`, {})).statusCode,
    ).toBe(400);
    const reset = await call('Moussa', 'POST', `/support/users/${ids.Mamadou}/reset-access`, {
      identityChecked: true,
    });
    expect(reset.json()).toEqual({ userId: ids.Mamadou, done: true });
    expect(sms.at(-1)!.text).toMatch(/Code PIN oublié/);
    expect(JSON.stringify(reset.json())).not.toMatch(/pin|otp|code/i);

    const rec = await call('Moussa', 'POST', '/support/recoveries', {
      userId: ids.Mamadou,
      newPhone: '+221778000099',
      reason: 'Téléphone perdu, identité vérifiée au kiosque',
    });
    expect(rec.statusCode).toBe(201);
    // le support ne confirme pas lui-même ; un admin le fait
    expect(
      (await call('Moussa', 'POST', `/support/recoveries/${rec.json().id}/approve`)).statusCode,
    ).toBe(403);
    const ok = await call('Ousmane', 'POST', `/support/recoveries/${rec.json().id}/approve`);
    expect(ok.json().status).toBe('approuvee');
    expect((await users.findById(ids.Mamadou!))!.phone).toBe('+221778000099');
  });

  it('équipe : invitation, habilitation, revue ; le dernier Super Admin ne peut pas être retiré', async () => {
    expect((await call('Ousmane', 'GET', '/team')).statusCode).toBe(403);
    const inv = await call('Awa', 'POST', '/team/invite', {
      phone: '+221778000010',
      email: 'rokhaya@bazila.sn',
      role: 'support',
      firstName: 'Rokhaya',
    });
    expect(inv.json()).toMatchObject({
      role: 'support',
      protection: 'Activation en attente',
      reviewDue: true,
    });
    // Le lien d'activation part par email ; le SMS prévient seulement le collaborateur.
    expect(inv.json().setupUrl).toMatch(/^http:\/\/localhost:5174\/\?activation=/);
    expect(sms.at(-1)!.text).toMatch(/rokhaya@bazila\.sn/);
    const g = await call('Awa', 'POST', `/team/${ids.Ousmane}/grants`, {
      permission: 'payouts.approve',
      on: true,
    });
    expect(g.json().grants).toEqual(['payouts.approve']);
    const r = await call('Awa', 'POST', `/team/${ids.Ousmane}/review`);
    expect(r.json().reviewDue).toBe(false);
    const team = await call('Awa', 'GET', '/team');
    expect(team.json().counts).toMatchObject({ super_admin: 1, admin: 1, support: 2 });
    expect((await call('Awa', 'DELETE', `/team/${ids.Awa}`)).json()).toEqual({ error: 'self' });
    expect((await call('Awa', 'DELETE', `/team/${inv.json().id}`)).statusCode).toBe(204);
  });

  it('sécurité : récupérations, registre d’audit filtrable ; rapports', async () => {
    await users.setGrant(ids.Ousmane!, 'security.view', true, ids.Awa!);
    const o = await call('Ousmane', 'GET', '/security/overview');
    expect(o.json().kpis).toMatchObject({ staff: 3 });
    const audit = await call('Ousmane', 'GET', '/audit?action=kiosk_');
    expect(audit.json().items.map((a: { action: string }) => a.action)).toContain(
      'kiosk_activated',
    );
    expect((await call('Moussa', 'GET', '/audit')).statusCode).toBe(403);
    const rep = await call('Ousmane', 'GET', '/reports/kiosques');
    expect(rep.json()).toMatchObject({
      title: 'Rapport réseau kiosques',
      columns: expect.arrayContaining(['Kiosque']),
    });
    expect(rep.json().rows[0][0]).toBe('Kiosque Grand-Yoff');
  });
});
