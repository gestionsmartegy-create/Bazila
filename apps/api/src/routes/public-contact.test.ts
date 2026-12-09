import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemoryStorage } from '../storage/s3.js';
import { MemorySupportRepo } from '../support/repo.js';
import { MemoryUsersRepo } from '../users/repo.js';

const env = {
  NODE_ENV: 'test' as const,
  PORT: 0,
  HOST: '127.0.0.1',
  API_PUBLIC_URL: 'http://localhost:3001',
  PWA_PUBLIC_URL: 'http://localhost:5173',
  VITRINE_ORIGINS: ['https://bazila.sn'],
  SMS_PROVIDER: 'console' as const,
  LOG_LEVEL: 'error' as const,
  OTP_PEPPER: 'test-pepper-test-pepper-test-pepper-test',
  JWT_SECRET: 'test-jwt-secret-test-jwt-secret-test-jwt',
  OTP_EXPOSE_CODE: true,
  S3_REGION: 'garage',
  S3_BUCKET: 'bazila',
};

let ip = 0;
/** Une adresse par requête : la limite de débit (5 par quart d’heure) est testée à part. */
const from = () => `10.0.0.${++ip}`;

describe('formulaires publics du site vitrine', () => {
  const support = new MemorySupportRepo();
  const users = new MemoryUsersRepo();
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async () => {} },
    usersRepo: users,
    supportRepo: support,
    storage: new MemoryStorage(),
  });
  beforeAll(async () => (await appP).ready());
  afterAll(async () => (await appP).close());

  it('crée un ticket d’assistance depuis le site', async () => {
    const app = await appP;
    const res = await app.inject({
      method: 'POST',
      url: '/v1/public/contact',
      remoteAddress: from(),
      headers: { origin: 'https://bazila.sn' },
      payload: {
        kind: 'support',
        email: 'Awa@Exemple.sn',
        message: 'Je n’arrive pas à me connecter.',
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.headers['access-control-allow-origin']).toBe('https://bazila.sn');
    expect(res.json().reference).toMatch(/^SUP-\d+$/);
    const t = support.tickets.at(-1)!;
    expect(t.control).toBe('info');
    expect(t.request).toContain('awa@exemple.sn');
    expect(t.request).toContain('Je n’arrive pas');
  });

  it('rattache une demande de suppression au compte du numéro saisi', async () => {
    const app = await appP;
    const u = await users.create({
      phone: '+221771234567',
      firstName: 'Modou',
      lastName: 'Diallo',
      language: 'fr',
      roles: ['acheteur'],
    });
    const res = await app.inject({
      method: 'POST',
      url: '/v1/public/contact',
      remoteAddress: from(),
      payload: {
        kind: 'deletion',
        email: 'modou@exemple.sn',
        phone: '77 123 45 67',
        confirm: true,
      },
    });
    expect(res.statusCode).toBe(201);
    const t = support.tickets.at(-1)!;
    expect(t.userId).toBe(u.id);
    expect(t.contactPhone).toBeNull();
    expect(t.control).toBe('identite');
    expect(t.priority).toBe('haute');
  });

  it('garde le numéro quand aucun compte ne correspond', async () => {
    const app = await appP;
    await app.inject({
      method: 'POST',
      url: '/v1/public/contact',
      remoteAddress: from(),
      payload: {
        kind: 'deletion',
        email: 'x@exemple.sn',
        phone: '+221 78 000 00 01',
        confirm: true,
      },
    });
    expect(support.tickets.at(-1)!.contactPhone).toBe('+221780000001');
  });

  it('refuse une demande incomplète', async () => {
    const app = await appP;
    const bad = [
      { kind: 'deletion', email: 'x@exemple.sn', phone: '771234567' },
      { kind: 'deletion', email: 'x@exemple.sn', phone: '12', confirm: true },
      { kind: 'support', email: 'pas-un-email', message: 'Bonjour, j’ai une question.' },
      { kind: 'support', email: 'x@exemple.sn', message: 'court' },
    ];
    for (const payload of bad) {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/public/contact',
        remoteAddress: from(),
        payload,
      });
      expect(res.statusCode).toBe(400);
    }
  });

  it('n’enregistre rien quand le champ piège est rempli', async () => {
    const app = await appP;
    const before = support.tickets.length;
    const res = await app.inject({
      method: 'POST',
      url: '/v1/public/contact',
      remoteAddress: from(),
      payload: {
        kind: 'support',
        email: 'bot@spam.sn',
        message: 'Achetez nos produits miracle.',
        website: 'http://spam',
      },
    });
    expect(res.statusCode).toBe(201);
    expect(support.tickets.length).toBe(before);
  });

  it('limite à 5 envois par quart d’heure et par adresse', async () => {
    const app = await appP;
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/public/contact',
        remoteAddress: '10.9.9.9',
        payload: { kind: 'support', email: 'x@exemple.sn', message: 'Question numéro ' + i },
      });
      codes.push(res.statusCode);
    }
    expect(codes).toEqual([201, 201, 201, 201, 201, 429]);
  });
});
