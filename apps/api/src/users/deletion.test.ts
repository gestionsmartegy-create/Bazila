import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { OtpService } from '../auth/otp-service.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemoryStorage } from '../storage/s3.js';
import { DELETION_GRACE_MS, purgeDeletedAccounts } from './deletion.js';
import { DELETED_PHONE_PREFIX, MemoryUsersRepo } from './repo.js';

describe('Effacement des comptes après le délai de grâce', () => {
  it('efface seulement les demandes de plus de 30 jours, avec leurs fichiers', async () => {
    const users = new MemoryUsersRepo();
    const storage = new MemoryStorage();
    const old = await users.create({
      phone: '+221770000501',
      firstName: 'Awa',
      lastName: 'Ndiaye',
      language: 'fr',
      roles: ['producteur', 'acheteur'],
    });
    const recent = await users.create({
      phone: '+221770000502',
      firstName: 'Pape',
      lastName: 'Diop',
      language: 'fr',
      roles: ['acheteur'],
    });
    const now = new Date('2026-12-08T10:00:00Z');
    await storage.put('avatars/a.jpg', Buffer.from('x'), 'image/jpeg');
    await storage.put('kyc/id.jpg', Buffer.from('x'), 'image/jpeg');
    await users.update(old.id, {
      avatarKey: 'avatars/a.jpg',
      email: 'awa@example.com',
      deletionRequestedAt: new Date(now.getTime() - DELETION_GRACE_MS - 1000),
    });
    await users.setPinHash(old.id, 'hash');
    await users.addKycDocument({
      userId: old.id,
      type: 'cni_front',
      objectKey: 'kyc/id.jpg',
      contentType: 'image/jpeg',
    });
    await users.update(recent.id, { deletionRequestedAt: new Date(now.getTime() - 86_400_000) });

    expect(await purgeDeletedAccounts({ users, storage }, now)).toBe(1);

    const gone = (await users.findById(old.id))!;
    expect(gone).toMatchObject({
      phone: `${DELETED_PHONE_PREFIX}${old.id}`,
      firstName: 'Compte',
      lastName: 'supprimé',
      email: null,
      avatarKey: null,
      pinHash: null,
      isSuspended: true,
      roles: [],
    });
    expect(await users.findByPhone('+221770000501')).toBeNull();
    expect(await users.listKycDocuments(old.id)).toEqual([]);
    expect(await storage.get('avatars/a.jpg')).toBeNull();
    expect(await storage.get('kyc/id.jpg')).toBeNull();
    expect((await users.findById(recent.id))!.phone).toBe('+221770000502');

    // Deuxième passage : rien de plus à effacer
    expect(await purgeDeletedAccounts({ users, storage }, now)).toBe(0);
  });
});

describe('Numéro de revue des stores', () => {
  const sent: string[] = [];
  const otp = new OtpService({
    store: new MemoryOtpStore(),
    sms: { send: async (to: string) => void sent.push(to) },
    pepper: 'test-pepper-test-pepper-test-pepper-test',
    webOtpDomain: 'localhost',
    review: { phone: '+221770000999', code: '246810' },
  });

  it('accepte le code fixe sans envoyer de SMS ni limiter les renvois', async () => {
    for (let i = 0; i < 5; i++) expect((await otp.request('+221770000999')).ok).toBe(true);
    expect(sent).toEqual([]);
    expect(await otp.verify('+221770000999', '246810')).toEqual({ ok: true });
  });

  it('ne change rien pour les autres numéros', async () => {
    await otp.request('+221770000111');
    expect(sent).toEqual(['+221770000111']);
    expect((await otp.verify('+221770000111', '246810')).ok).toBe(false);
  });

  it("est branché sur l'API via STORE_REVIEW_PHONE et STORE_REVIEW_OTP", async () => {
    const app = await buildApp({
      env: {
        NODE_ENV: 'test',
        PORT: 0,
        HOST: '127.0.0.1',
        API_PUBLIC_URL: 'http://localhost:3001',
        PWA_PUBLIC_URL: 'http://localhost:5173',
        SMS_PROVIDER: 'console',
        LOG_LEVEL: 'error',
        OTP_PEPPER: 'test-pepper-test-pepper-test-pepper-test',
        JWT_SECRET: 'test-jwt-secret-test-jwt-secret-test-jwt',
        OTP_EXPOSE_CODE: false,
        S3_REGION: 'garage',
        S3_BUCKET: 'bazila',
        REMEMBER_DAYS: 30,
        STORE_REVIEW_PHONE: '+221770000999',
        STORE_REVIEW_OTP: '246810',
      } as never,
      logger: false,
      otpStore: new MemoryOtpStore(),
      sms: { send: async () => void sent.push('api') },
      usersRepo: new MemoryUsersRepo(),
    });
    const phone = '+221770000999';
    const req = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/request',
      payload: { phone },
    });
    expect(req.statusCode).toBe(200);
    const ver = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { phone, code: '246810' },
    });
    expect(ver.statusCode).toBe(200);
    expect(sent).not.toContain('api');
    await app.close();
  });
});
