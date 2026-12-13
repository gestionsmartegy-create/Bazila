import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryAdminRepo } from '../admin/repo.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { MemoryStaffCredentialsRepo } from '../auth/staff-credentials.js';
import { signAccessToken, signOnboardingToken } from '../auth/tokens.js';
import {
  base32Decode,
  base32Encode,
  decryptSecret,
  encryptSecret,
  hotp,
  totpStep,
  verifyTotp,
} from '../auth/totp.js';
import { MemoryNotificationsRepo } from '../notifications/repo.js';
import { MemoryUsersRepo } from '../users/repo.js';
import { hashPassword } from './staff-auth.js';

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
const PASSWORD = 'correct horse battery staple';

describe('TOTP (RFC 6238)', () => {
  it('vecteurs de test de la RFC (SHA-1, 6 chiffres)', () => {
    // Secret ASCII « 12345678901234567890 » de l'annexe B de la RFC 6238.
    const secret = base32Encode(Buffer.from('12345678901234567890'));
    expect(base32Decode(secret).toString()).toBe('12345678901234567890');
    expect(hotp(secret, Math.floor(59 / 30))).toBe('287082');
    expect(hotp(secret, Math.floor(1111111109 / 30))).toBe('081804');
    expect(hotp(secret, Math.floor(1234567890 / 30))).toBe('005924');
    expect(hotp(secret, Math.floor(2000000000 / 30))).toBe('279037');
  });

  it('tolère ±1 pas, refuse les pas déjà utilisés', () => {
    const secret = base32Encode(Buffer.from('12345678901234567890'));
    const now = 1_700_000_000_000;
    const step = totpStep(now);
    expect(verifyTotp(secret, hotp(secret, step - 1), null, now)).toBe(step - 1);
    expect(verifyTotp(secret, hotp(secret, step + 2), null, now)).toBeNull();
    expect(verifyTotp(secret, hotp(secret, step), step, now)).toBeNull();
  });

  it('chiffre les secrets au repos (et refuse une autre clé)', () => {
    const enc = encryptSecret('JBSWY3DPEHPK3PXP', 'cle-a-cle-a-cle-a-cle-a-cle-a-cle-a');
    expect(enc).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptSecret(enc, 'cle-a-cle-a-cle-a-cle-a-cle-a-cle-a')).toBe('JBSWY3DPEHPK3PXP');
    expect(() => decryptSecret(enc, 'cle-b-cle-b-cle-b-cle-b-cle-b-cle-b')).toThrow();
  });
});

describe("connexion de l'équipe : email + mot de passe + 2FA (API-WEB-017)", () => {
  const users = new MemoryUsersRepo();
  const admin = new MemoryAdminRepo();
  const credentials = new MemoryStaffCredentialsRepo();
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async () => {} },
    usersRepo: users,
    adminRepo: admin,
    storage: null,
    sessionStore: new MemorySessionStore(),
    staffCredentialsRepo: credentials,
    notificationsRepo: new MemoryNotificationsRepo(),
    email: { send: async (to, subject, text) => void emails.push({ to, subject, text }) },
  });
  const emails: { to: string; subject: string; text: string }[] = [];
  const ids: Record<string, string> = {};
  /** Secret TOTP du collaborateur, tel que lu dans le QR code (ce que fait l'application). */
  let awaSecret = '';
  let recoveryCodes: string[] = [];

  const login = async (email: string, password: string) =>
    (await appP).inject({
      method: 'POST',
      url: '/v1/auth/staff/password-login',
      payload: { email, password },
    });
  const totp = async (challengeToken: string, code: string) =>
    (await appP).inject({
      method: 'POST',
      url: '/v1/auth/staff/totp',
      payload: { challengeToken, code },
    });

  beforeAll(async () => {
    const app = await appP;
    await app.ready();
    const reg = async (key: string, phone: string, extra?: string) => {
      const r = await app.inject({
        method: 'POST',
        url: '/v1/register',
        headers: {
          authorization: `Bearer ${await signOnboardingToken({ phone, isNewUser: true }, env.JWT_SECRET)}`,
        },
        payload: { firstName: key, lastName: 'Test', language: 'fr', role: 'acheteur' },
      });
      ids[key] = r.json().user.id as string;
      if (extra) await users.addRole(ids[key]!, extra as never);
      await credentials.setPassword(
        ids[key]!,
        `${key.toLowerCase()}@bazila.sn`,
        await hashPassword(PASSWORD),
        true,
      );
    };
    await reg('Awa', '+221776000001', 'admin');
    await reg('Moussa', '+221776000002', 'support');
    await reg('Fatou', '+221776000003'); // acheteuse : jamais d'accès
  });
  afterAll(async () => (await appP).close());

  it('refuse un email inconnu ou un mauvais mot de passe, sans dire lequel', async () => {
    const unknown = await login('inconnu@bazila.sn', PASSWORD);
    expect(unknown.statusCode).toBe(401);
    expect(unknown.json().error).toBe('invalid_credentials');
    const wrong = await login('awa@bazila.sn', 'mauvais mot de passe');
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json()).toMatchObject({ error: 'invalid_credentials', attemptsLeft: 4 });
  });

  it("réservée à l'équipe et aux comptes actifs", async () => {
    const buyer = await login('fatou@bazila.sn', PASSWORD);
    expect(buyer.statusCode).toBe(403);
    expect(buyer.json()).toEqual({ error: 'staff_only' });
    await users.setSuspended(ids.Moussa!, true);
    expect((await login('moussa@bazila.sn', PASSWORD)).json()).toEqual({ error: 'suspended' });
    await users.setSuspended(ids.Moussa!, false);
  });

  it('premier accès : QR code, confirmation par un premier code, 10 codes de secours', async () => {
    // L'email est insensible à la casse et aux espaces.
    const r = await login('  Awa@Bazila.SN ', PASSWORD);
    expect(r.statusCode).toBe(200);
    const body = r.json();
    expect(body.step).toBe('totp_setup');
    expect(body.qrSvg).toContain('<svg');
    expect(body.otpauthUrl).toMatch(/^otpauth:\/\/totp\/BAZILA/);
    awaSecret = body.secret;

    // Le secret proposé est chiffré en base, jamais stocké en clair.
    const stored = await credentials.findByUserId(ids.Awa!);
    expect(stored?.totpPendingSecret).toBeTruthy();
    expect(stored?.totpPendingSecret).not.toContain(awaSecret);

    expect((await totp(body.challengeToken, '000000')).json().error).toBe('invalid_code');
    const ok = await totp(body.challengeToken, hotp(awaSecret, totpStep()));
    expect(ok.statusCode).toBe(200);
    expect(ok.json().accessToken).toBeTruthy();
    expect(ok.headers['set-cookie']).toBeUndefined(); // aucun compte mémorisé sur le poste
    recoveryCodes = ok.json().recoveryCodes;
    expect(recoveryCodes).toHaveLength(10);
    expect(recoveryCodes[0]).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);

    // Le jeton ouvre bien l'administration.
    const me = await (
      await appP
    ).inject({
      method: 'GET',
      url: '/v1/admin/me',
      headers: { authorization: `Bearer ${ok.json().accessToken}` },
    });
    expect(me.json().role).toBe('admin');
    expect(admin.audit.some((a) => a.action === 'staff_2fa_enabled' && a.adminId === ids.Awa)).toBe(
      true,
    );
    expect(
      admin.audit.some(
        (a) => a.action === 'staff_login' && a.adminId === ids.Awa && a.details?.includes('totp'),
      ),
    ).toBe(true);
    // Le jeton d'enrôlement ne resservira pas.
    expect((await totp(body.challengeToken, hotp(awaSecret, totpStep() + 1))).json().error).toBe(
      'challenge_expired',
    );
  });

  it('accès suivants : code de l’application, un même code ne sert pas deux fois', async () => {
    const r = await login('awa@bazila.sn', PASSWORD);
    expect(r.json()).toEqual({ step: 'totp', challengeToken: expect.any(String) });
    const token = r.json().challengeToken as string;
    // Le code déjà utilisé à l'enrôlement (même pas de 30 s) est refusé.
    expect((await totp(token, hotp(awaSecret, totpStep()))).json().error).toBe('invalid_code');
    const ok = await totp(token, hotp(awaSecret, totpStep() + 1));
    expect(ok.statusCode).toBe(200);
    expect(ok.json().recoveryCodes).toBeUndefined();
  });

  it('code de secours : accepté une seule fois', async () => {
    const token = (await login('awa@bazila.sn', PASSWORD)).json().challengeToken as string;
    const code = recoveryCodes[3]!.toLowerCase(); // casse indifférente
    expect((await totp(token, code)).statusCode).toBe(200);
    expect((await credentials.findByUserId(ids.Awa!))?.recoveryCodes).toHaveLength(9);
    expect((await totp(token, code)).json().error).toBe('invalid_code');
  });

  it('jeton de défi falsifié ou absent : refusé', async () => {
    expect((await totp('pas-un-jeton', '123456')).json().error).toBe('challenge_expired');
  });

  it('verrouillage après 5 échecs', async () => {
    const token = (await login('moussa@bazila.sn', PASSWORD)).json().challengeToken as string;
    for (let i = 0; i < 4; i++) expect((await totp(token, 'AAAAA-AAAAA')).statusCode).toBe(401);
    const locked = await totp(token, 'AAAAA-AAAAA');
    expect(locked.statusCode).toBe(423);
    expect(locked.json().error).toBe('locked');

    for (let i = 0; i < 4; i++) await login('moussa@bazila.sn', 'mauvais');
    expect((await login('moussa@bazila.sn', 'mauvais')).statusCode).toBe(423);
    // Même avec le bon mot de passe, il faut attendre la fin du blocage.
    expect((await login('moussa@bazila.sn', PASSWORD)).statusCode).toBe(423);
  });
  it('invitation par email : lien d’activation à usage unique, puis réinitialisation de la 2FA', async () => {
    const app = await appP;
    await users.addRole(ids.Fatou!, 'super_admin');
    const sa = {
      authorization: `Bearer ${await signAccessToken({ userId: ids.Fatou!, roles: ['super_admin'] }, env.JWT_SECRET)}`,
    };
    const inv = await app.inject({
      method: 'POST',
      url: '/v1/admin/team/invite',
      headers: sa,
      payload: {
        phone: '+221776000009',
        email: 'Binta@Bazila.sn',
        role: 'support',
        firstName: 'Binta',
      },
    });
    expect(inv.statusCode).toBe(201);
    expect(inv.json()).toMatchObject({
      access: { email: 'binta@bazila.sn', totpEnabled: false },
      protection: 'Activation en attente',
      expiresInHours: 72,
    });
    expect(inv.json().emailSent).toBe(true);
    // Le lien part par email (Resend en production), le même que celui affiché au Super Admin.
    expect(emails.at(-1)).toMatchObject({
      to: 'binta@bazila.sn',
      subject: 'Votre accès à la BAZILA Control Room',
    });
    expect(emails.at(-1)!.text).toContain(inv.json().setupUrl);
    const token = new URL(inv.json().setupUrl).searchParams.get('activation')!;
    // Email déjà pris par un autre collaborateur : refusé.
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/admin/team/invite',
          headers: sa,
          payload: { phone: '+221776000010', email: 'awa@bazila.sn', role: 'support' },
        })
      ).json(),
    ).toEqual({ error: 'email_taken' });
    // Avant activation, aucun mot de passe ne fonctionne.
    expect((await login('binta@bazila.sn', PASSWORD)).statusCode).toBe(401);
    const short = await app.inject({
      method: 'POST',
      url: '/v1/auth/staff/setup-password',
      payload: { token, password: 'court' },
    });
    expect(short.statusCode).toBe(400);
    const set = await app.inject({
      method: 'POST',
      url: '/v1/auth/staff/setup-password',
      payload: { token, password: PASSWORD },
    });
    expect(set.json()).toEqual({ email: 'binta@bazila.sn' });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/auth/staff/setup-password',
          payload: { token, password: 'un autre mot de passe' },
        })
      ).json(),
    ).toEqual({ error: 'link_used' });
    const first = await login('binta@bazila.sn', PASSWORD);
    expect(first.json().step).toBe('totp_setup');
    const ok = await totp(first.json().challengeToken, hotp(first.json().secret, totpStep()));
    expect(ok.statusCode).toBe(200);

    // Téléphone perdu : 2FA réinitialisée par le Super Admin, mot de passe conservé.
    const bintaId = ok.json().userId as string;
    const team = (await app.inject({ method: 'GET', url: '/v1/admin/team', headers: sa })).json();
    expect(team.members.find((m: { id: string }) => m.id === bintaId)).toMatchObject({
      protection: 'Mot de passe + 2FA',
      access: { totpEnabled: true, recoveryCodesLeft: 10 },
    });
    const reset = await app.inject({
      method: 'POST',
      url: `/v1/admin/team/${bintaId}/reset-2fa`,
      headers: sa,
      payload: {},
    });
    expect(reset.json().access.totpEnabled).toBe(false);
    expect((await login('binta@bazila.sn', PASSWORD)).json().step).toBe('totp_setup');

    // Mot de passe oublié : nouveau lien, la 2FA peut être conservée ; un admin n'y a pas accès.
    const awa = {
      authorization: `Bearer ${await signAccessToken({ userId: ids.Awa!, roles: ['admin'] }, env.JWT_SECRET)}`,
    };
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/admin/team/${bintaId}/access`,
          headers: awa,
          payload: {},
        })
      ).statusCode,
    ).toBe(403);
    const again = await app.inject({
      method: 'POST',
      url: `/v1/admin/team/${bintaId}/access`,
      headers: sa,
      payload: {},
    });
    expect(again.json().setupUrl).toContain('activation=');
    expect(admin.audit.some((a) => a.action === 'staff_access_link')).toBe(true);
  });
  it('2FA exigée ou non par compte, réglée par un Super Admin sans supprimer le compte', async () => {
    const app = await appP;
    await users.addRole(ids.Fatou!, 'super_admin');
    const sa = {
      authorization: `Bearer ${await signAccessToken({ userId: ids.Fatou!, roles: ['super_admin'] }, env.JWT_SECRET)}`,
    };
    const set2fa = (id: string, required: boolean, headers = sa) =>
      app.inject({
        method: 'PUT',
        url: `/v1/admin/team/${id}/2fa-required`,
        headers,
        payload: { required },
      });

    // Désactivée : connexion par mot de passe seul, application d'authentification effacée.
    const off = await set2fa(ids.Awa!, false);
    expect(off.statusCode).toBe(200);
    expect(off.json()).toMatchObject({
      protection: 'Mot de passe seul',
      access: { totpRequired: false, totpEnabled: false },
    });
    const direct = await login('awa@bazila.sn', PASSWORD);
    expect(direct.json()).toMatchObject({ step: 'done', userId: ids.Awa });
    expect(typeof direct.json().accessToken).toBe('string');
    expect(admin.audit.some((a) => a.action === 'staff_2fa_required')).toBe(true);

    // Un admin ne peut pas le régler ; personne ne règle sa propre 2FA.
    const awa = {
      authorization: `Bearer ${await signAccessToken({ userId: ids.Awa!, roles: ['admin'] }, env.JWT_SECRET)}`,
    };
    expect((await set2fa(ids.Awa!, true, awa)).statusCode).toBe(403);
    expect((await set2fa(ids.Fatou!, false)).json()).toEqual({ error: 'self' });

    // Réactivée : nouveau QR code à la prochaine connexion.
    expect((await set2fa(ids.Awa!, true)).json().access.totpRequired).toBe(true);
    expect((await login('awa@bazila.sn', PASSWORD)).json().step).toBe('totp_setup');

    // À la création : case « Exiger la 2FA », pour tous les rôles.
    const inv = await app.inject({
      method: 'POST',
      url: '/v1/admin/team/invite',
      headers: sa,
      payload: {
        phone: '+221776000011',
        email: 'ibou@bazila.sn',
        role: 'admin',
        require2fa: false,
      },
    });
    expect(inv.json()).toMatchObject({
      protection: 'Mot de passe seul',
      access: { totpRequired: false },
    });
    const boss = await app.inject({
      method: 'POST',
      url: '/v1/admin/team/invite',
      headers: sa,
      payload: {
        phone: '+221776000012',
        email: 'khady@bazila.sn',
        role: 'super_admin',
        require2fa: false,
      },
    });
    // Un Super Admin aussi peut être sans 2FA, puis la retrouver.
    expect(boss.json().access.totpRequired).toBe(false);
    expect((await set2fa(boss.json().id, true)).json().access.totpRequired).toBe(true);
    expect((await set2fa(boss.json().id, false)).json().access.totpRequired).toBe(false);
  });
  it('mot de passe oublié : email de réinitialisation, réponse identique pour un inconnu', async () => {
    const app = await appP;
    const forgot = (email: string) =>
      app.inject({ method: 'POST', url: '/v1/auth/staff/forgot-password', payload: { email } });
    const before = emails.length;
    expect((await forgot('personne@bazila.sn')).json()).toEqual({ ok: true });
    expect(emails.length).toBe(before);
    expect((await forgot('Moussa@bazila.sn')).statusCode).toBe(202);
    expect(emails.length).toBe(before + 1);
    const mail = emails.at(-1)!;
    expect(mail).toMatchObject({ to: 'moussa@bazila.sn' });
    expect(mail.subject).toMatch(/Réinitialisation/);
    // Une seconde demande rapprochée n'envoie rien de plus.
    await forgot('moussa@bazila.sn');
    expect(emails.length).toBe(before + 1);
    // Le mot de passe actuel reste valable tant que le lien n'a pas servi.
    const token = new URL(mail.text.match(/https?:\/\/\S+/)![0]).searchParams.get('activation')!;
    const reset = await app.inject({
      method: 'POST',
      url: '/v1/auth/staff/setup-password',
      payload: { token, password: 'nouveau mot de passe solide' },
    });
    expect(reset.json()).toEqual({ email: 'moussa@bazila.sn' });
  });
});
