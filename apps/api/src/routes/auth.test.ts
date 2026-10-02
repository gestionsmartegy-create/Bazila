import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';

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
};

describe('POST /v1/auth/otp/*', () => {
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async () => {} },
  });
  beforeAll(async () => (await appP).ready());
  afterAll(async () => (await appP).close());

  it('rejette un numéro non sénégalais', async () => {
    const app = await appP;
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/request',
      payload: { phone: '+33612345678' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('émet puis vérifie un code et renvoie un jeton d’onboarding', async () => {
    const app = await appP;
    const req = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/request',
      payload: { phone: '77 123 45 67'.replace(/\s/g, '') && '+221771234567' },
    });
    expect(req.statusCode).toBe(200);
    const { devCode, maskedPhone } = req.json();
    expect(maskedPhone).toBe('+221 77 XXX XX XX');
    const bad = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { phone: '+221771234567', code: '000000' },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toMatchObject({ error: 'invalid', attemptsLeft: 4 });
    const ok = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { phone: '+221771234567', code: devCode },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ isNewUser: true });
    expect(ok.json().onboardingToken.split('.')).toHaveLength(3);
  });
});
