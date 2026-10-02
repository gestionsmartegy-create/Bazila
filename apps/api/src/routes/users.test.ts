import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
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
};

describe('profil (US-ONB-005)', () => {
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async () => {} },
    usersRepo: new MemoryUsersRepo(),
    storage: new MemoryStorage(),
  });
  beforeAll(async () => (await appP).ready());
  afterAll(async () => (await appP).close());

  it('refuse sans jeton d’onboarding', async () => {
    const app = await appP;
    const res = await app.inject({
      method: 'POST',
      url: '/v1/register',
      payload: { firstName: 'Modou', lastName: 'Diallo', language: 'wo', role: 'producteur' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('crée le profil, renvoie un jeton d’accès, puis /me et l’avatar', async () => {
    const app = await appP;
    const token = await signOnboardingToken(
      { phone: '+221771234567', isNewUser: true },
      env.JWT_SECRET,
    );
    const auth = { authorization: `Bearer ${token}` };
    const bad = await app.inject({
      method: 'POST',
      url: '/v1/register',
      headers: auth,
      payload: { firstName: 'M', lastName: 'Diallo', language: 'wo', role: 'producteur' },
    });
    expect(bad.statusCode).toBe(400);
    const res = await app.inject({
      method: 'POST',
      url: '/v1/register',
      headers: auth,
      payload: { firstName: ' Modou ', lastName: 'Diallo', language: 'wo', role: 'producteur' },
    });
    expect(res.statusCode).toBe(201);
    const { user, accessToken } = res.json();
    expect(user).toMatchObject({
      firstName: 'Modou',
      language: 'wo',
      roles: ['producteur'],
      avatarUrl: null,
    });
    // doublon
    const dup = await app.inject({
      method: 'POST',
      url: '/v1/register',
      headers: auth,
      payload: { firstName: 'Modou', lastName: 'Diallo', language: 'wo', role: 'producteur' },
    });
    expect(dup.statusCode).toBe(409);
    // /me
    const me = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().phone).toBe('+221771234567');
    // avatar multipart
    const boundary = 'xBoundary';
    const png = Buffer.from('89504e470d0a1a0a', 'hex');
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`,
      ),
      png,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const up = await app.inject({
      method: 'POST',
      url: '/v1/me/avatar',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: body,
    });
    expect(up.statusCode).toBe(201);
    const get = await app.inject({ method: 'GET', url: up.json().avatarUrl });
    expect(get.statusCode).toBe(200);
    expect(get.headers['content-type']).toBe('image/png');
    expect(get.rawPayload.equals(png)).toBe(true);
    // la vérification OTP d'un numéro existant signale isNewUser=false
    const otp = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/request',
      payload: { phone: '+221771234567' },
    });
    const ver = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { phone: '+221771234567', code: otp.json().devCode },
    });
    expect(ver.json().isNewUser).toBe(false);
  });
});
