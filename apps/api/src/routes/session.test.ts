import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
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
  NATIVE_APP_ORIGINS: ['capacitor://localhost', 'https://localhost'],
};
const PHONE = '+221771234567';

describe('PIN et appareil mémorisé (US-AUTH-001/002)', () => {
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async () => {} },
    usersRepo: new MemoryUsersRepo(),
    storage: new MemoryStorage(),
    sessionStore: new MemorySessionStore(),
  });
  beforeAll(async () => (await appP).ready());
  afterAll(async () => (await appP).close());

  it('définit un PIN après l’inscription, mémorise l’appareil, puis se reconnecte par PIN', async () => {
    const app = await appP;
    const onb = await signOnboardingToken({ phone: PHONE, isNewUser: true }, env.JWT_SECRET);
    await app.inject({
      method: 'POST',
      url: '/v1/register',
      headers: { authorization: `Bearer ${onb}` },
      payload: { firstName: 'Modou', lastName: 'Diallo', language: 'wo', role: 'producteur' },
    });

    const weak = await app.inject({
      method: 'POST',
      url: '/v1/auth/pin/set',
      headers: { authorization: `Bearer ${onb}` },
      payload: { pin: '123456' },
    });
    expect(weak.statusCode).toBe(400);

    const set = await app.inject({
      method: 'POST',
      url: '/v1/auth/pin/set',
      headers: { authorization: `Bearer ${onb}` },
      payload: { pin: '482913' },
    });
    expect(set.statusCode).toBe(200);
    const cookie = set.cookies.find((c) => c.name === 'bz_device');
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.path).toBe('/');
    const jar = { cookie: `bz_device=${cookie!.value}` };

    // Bon retour : le compte mémorisé est reconnu
    const session = await app.inject({ method: 'GET', url: '/v1/auth/session', headers: jar });
    expect(session.json().accounts[0]).toMatchObject({
      firstName: 'Modou',
      maskedPhone: '+221 77 XXX XX XX',
      hasPin: true,
      hasPasskey: false,
    });
    const anon = await app.inject({ method: 'GET', url: '/v1/auth/session' });
    expect(anon.json().accounts).toEqual([]);

    // PIN faux puis juste
    const bad = await app.inject({
      method: 'POST',
      url: '/v1/auth/pin/login',
      headers: jar,
      payload: { pin: '000000' },
    });
    expect(bad.statusCode).toBe(401);
    expect(bad.json()).toMatchObject({ error: 'invalid_pin', attemptsLeft: 4 });
    const ok = await app.inject({
      method: 'POST',
      url: '/v1/auth/pin/login',
      headers: jar,
      payload: { pin: '482913' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().accessToken.split('.')).toHaveLength(3);

    // Appareils connectés
    const devices = await app.inject({
      method: 'GET',
      url: '/v1/auth/devices',
      headers: { ...jar, authorization: `Bearer ${ok.json().accessToken}` },
    });
    expect(devices.json()).toHaveLength(1);
    expect(devices.json()[0].current).toBe(true);

    // Ce n'est pas moi
    const forget = await app.inject({ method: 'POST', url: '/v1/auth/forget', headers: jar });
    expect(forget.statusCode).toBe(204);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/auth/session', headers: jar })).json().accounts,
    ).toEqual([]);
  });

  it('mémorise deux comptes sur le même appareil et les oublie un par un (US-AUTH-007)', async () => {
    const app = await appP;
    const onbA = await signOnboardingToken(
      { phone: '+221770000001', isNewUser: true },
      env.JWT_SECRET,
    );
    const onbB = await signOnboardingToken(
      { phone: '+221770000002', isNewUser: true },
      env.JWT_SECRET,
    );
    for (const [onb, first] of [
      [onbA, 'Awa'],
      [onbB, 'Ibou'],
    ] as const) {
      await app.inject({
        method: 'POST',
        url: '/v1/register',
        headers: { authorization: `Bearer ${onb}` },
        payload: { firstName: first, lastName: 'Test', language: 'fr', role: 'acheteur' },
      });
    }
    const a = await app.inject({
      method: 'POST',
      url: '/v1/auth/pin/set',
      headers: { authorization: `Bearer ${onbA}` },
      payload: { pin: '482913' },
    });
    const dev = a.cookies.find((c) => c.name === 'bz_device')!.value;
    const jar = { cookie: `bz_device=${dev}` };
    const b = await app.inject({
      method: 'POST',
      url: '/v1/auth/pin/set',
      headers: { ...jar, authorization: `Bearer ${onbB}` },
      payload: { pin: '739140' },
    });
    expect(b.cookies.find((c) => c.name === 'bz_device')).toBeUndefined(); // même appareil : pas de nouveau cookie
    const s = await app.inject({ method: 'GET', url: '/v1/auth/session', headers: jar });
    expect(s.json().accounts.map((x: { firstName: string }) => x.firstName)).toEqual([
      'Ibou',
      'Awa',
    ]);
    const idA = s.json().accounts[1].userId;
    // connexion ciblée sur le compte A
    const login = await app.inject({
      method: 'POST',
      url: '/v1/auth/pin/login',
      headers: jar,
      payload: { pin: '482913', userId: idA },
    });
    expect(login.statusCode).toBe(200);
    // oublier A seulement
    await app.inject({
      method: 'POST',
      url: '/v1/auth/forget',
      headers: jar,
      payload: { userId: idA },
    });
    const s2 = await app.inject({ method: 'GET', url: '/v1/auth/session', headers: jar });
    expect(s2.json().accounts.map((x: { firstName: string }) => x.firstName)).toEqual(['Ibou']);
    // lookup (US-AUTH-004)
    const look = await app.inject({
      method: 'POST',
      url: '/v1/auth/account-lookup',
      payload: { phone: '+221770000002' },
    });
    expect(look.json()).toMatchObject({ exists: true, hasPin: true, knownDevice: false });
    expect(look.json().lastDevice).not.toBeNull();
    const none = await app.inject({
      method: 'POST',
      url: '/v1/auth/account-lookup',
      payload: { phone: '+221770009999' },
    });
    expect(none.json().exists).toBe(false);
  });

  it('verrouille après 5 PIN faux', async () => {
    const app = await appP;
    for (let i = 0; i < 4; i++)
      await app.inject({
        method: 'POST',
        url: '/v1/auth/pin/login',
        payload: { pin: '111111', phone: PHONE },
      });
    const fifth = await app.inject({
      method: 'POST',
      url: '/v1/auth/pin/login',
      payload: { pin: '111111', phone: PHONE },
    });
    expect(fifth.statusCode).toBe(423);
    const even_right = await app.inject({
      method: 'POST',
      url: '/v1/auth/pin/login',
      payload: { pin: '482913', phone: PHONE },
    });
    expect(even_right.statusCode).toBe(423);
  });

  it('génère des options WebAuthn cohérentes avec la PWA', async () => {
    const app = await appP;
    const res = await app.inject({ method: 'POST', url: '/v1/auth/passkey/login/options' });
    expect(res.statusCode).toBe(200);
    expect(res.json().options.rpId).toBe('localhost');
    expect(res.json().options.userVerification).toBe('required');
    expect(typeof res.json().challengeToken).toBe('string');
  });

  it('reconnaît l’app native par l’en-tête d’appareil, sans cookie (API-MOB-001)', async () => {
    const app = await appP;
    const phone = '+221779998877';
    const onb = await signOnboardingToken({ phone, isNewUser: true }, env.JWT_SECRET);
    await app.inject({
      method: 'POST',
      url: '/v1/register',
      headers: { authorization: `Bearer ${onb}` },
      payload: { firstName: 'Awa', lastName: 'Ndiaye', language: 'fr', role: 'acheteur' },
    });
    const native = { 'x-bazila-device': 'n'.repeat(43) };
    const set = await app.inject({
      method: 'POST',
      url: '/v1/auth/pin/set',
      headers: { authorization: `Bearer ${onb}`, ...native },
      payload: { pin: '482913' },
    });
    expect(set.statusCode).toBe(200);
    expect(set.cookies.find((c) => c.name === 'bz_device')).toBeUndefined();

    const session = await app.inject({ method: 'GET', url: '/v1/auth/session', headers: native });
    expect(session.json().accounts[0]).toMatchObject({ firstName: 'Awa', hasPin: true });
    const login = await app.inject({
      method: 'POST',
      url: '/v1/auth/pin/login',
      headers: native,
      payload: { pin: '482913' },
    });
    expect(login.statusCode).toBe(200);

    // Un en-tête trop court ou mal formé n'identifie aucun appareil
    for (const bad of ['court', `${'n'.repeat(42)}!`]) {
      const r = await app.inject({
        method: 'GET',
        url: '/v1/auth/session',
        headers: { 'x-bazila-device': bad },
      });
      expect(r.json().accounts).toEqual([]);
    }
  });

  it('autorise les origines de l’app native en CORS (API-MOB-002)', async () => {
    const app = await appP;
    for (const origin of ['capacitor://localhost', 'https://localhost']) {
      const r = await app.inject({
        method: 'OPTIONS',
        url: '/v1/auth/session',
        headers: { origin, 'access-control-request-method': 'GET' },
      });
      expect(r.headers['access-control-allow-origin']).toBe(origin);
    }
    const other = await app.inject({
      method: 'OPTIONS',
      url: '/v1/auth/session',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'GET' },
    });
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});
