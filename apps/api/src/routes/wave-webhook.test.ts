import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { WaveProvider } from '../payments/wave.js';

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
  WAVE_PROVIDER: 'mock' as const,
};

describe('webhook Wave (route)', () => {
  it('vérifie la signature sur le corps brut, tel que Wave l’a envoyé', async () => {
    const app = await buildApp({
      env,
      logger: false,
      paymentProvider: new WaveProvider({ apiKey: 'k', webhookSecret: 'whs' }),
    });
    // Espaces et indentation : une re-sérialisation du JSON changerait la signature
    const body = '{\n  "id": "AE_1",\n  "type": "test.test_event",\n  "data": {}\n}';
    const t = Math.floor(Date.now() / 1000).toString();
    const v1 = createHmac('sha256', 'whs')
      .update(t + body)
      .digest('hex');
    const ok = await app.inject({
      method: 'POST',
      url: '/v1/payments/wave/webhook',
      headers: { 'content-type': 'application/json', 'wave-signature': `t=${t},v1=${v1}` },
      payload: body,
    });
    expect(ok.statusCode).toBe(200);
    const bad = await app.inject({
      method: 'POST',
      url: '/v1/payments/wave/webhook',
      headers: {
        'content-type': 'application/json',
        'wave-signature': `t=${t},v1=${'0'.repeat(64)}`,
      },
      payload: body,
    });
    expect(bad.statusCode).toBe(401);
    await app.close();
  });
});
