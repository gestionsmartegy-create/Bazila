import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';

const env = {
  NODE_ENV: 'test' as const,
  PORT: 0,
  HOST: '127.0.0.1',
  API_PUBLIC_URL: 'http://localhost:3001',
  PWA_PUBLIC_URL: 'http://localhost:5173',
  SMS_PROVIDER: 'console' as const,
  LOG_LEVEL: 'error' as const,
};

describe('GET /v1/health', () => {
  const appPromise = buildApp({ env, logger: false });
  beforeAll(async () => (await appPromise).ready());
  afterAll(async () => (await appPromise).close());

  it('répond ok avec la version', async () => {
    const app = await appPromise;
    const res = await app.inject({ method: 'GET', url: '/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', service: 'bazila-api' });
  });
});

describe('en-têtes', () => {
  it('limite l’embarquement des ressources au même site (PWA et API partagent le domaine)', async () => {
    const app = await buildApp({ env: { ...env }, logger: false });
    await app.ready();
    const res = await app.inject({ method: 'GET', url: '/v1/health' });
    expect(res.headers['cross-origin-resource-policy']).toBe('same-site');
    await app.close();
  });
});
