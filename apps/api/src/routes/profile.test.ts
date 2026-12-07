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
};

function multipart(
  fields: Record<string, string>,
  file: { name: string; type: string; data: Buffer },
) {
  const b = 'xB';
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields))
    parts.push(
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`),
    );
  parts.push(
    Buffer.from(
      `--${b}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`,
    ),
    file.data,
    Buffer.from(`\r\n--${b}--\r\n`),
  );
  return { body: Buffer.concat(parts), type: `multipart/form-data; boundary=${b}` };
}

describe('Profil & paramètres (US-PROF-001..006)', () => {
  const repo = new MemoryUsersRepo();
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async () => {} },
    usersRepo: repo,
    storage: new MemoryStorage(),
    sessionStore: new MemorySessionStore(),
  });
  let auth: Record<string, string> = {};
  beforeAll(async () => {
    const app = await appP;
    await app.ready();
    const onb = await signOnboardingToken(
      { phone: '+221771234567', isNewUser: true },
      env.JWT_SECRET,
    );
    const reg = await app.inject({
      method: 'POST',
      url: '/v1/register',
      headers: { authorization: `Bearer ${onb}` },
      payload: { firstName: 'Modou', lastName: 'Diallo', language: 'wo', role: 'producteur' },
    });
    auth = { authorization: `Bearer ${reg.json().accessToken}` };
  });
  afterAll(async () => (await appP).close());

  it('modifie le profil et l’exploitation (PROF-002, PROF-004)', async () => {
    const app = await appP;
    const bad = await app.inject({
      method: 'PATCH',
      url: '/v1/me',
      headers: auth,
      payload: { email: 'pas-un-email' },
    });
    expect(bad.statusCode).toBe(400);
    const ok = await app.inject({
      method: 'PATCH',
      url: '/v1/me',
      headers: auth,
      payload: {
        email: 'modou@gmail.com',
        bio: 'Agriculteur à Niayes',
        region: 'dakar',
        department: 'Rufisque',
        commune: 'Niayes',
        surfaceHa: 3.5,
      },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({
      email: 'modou@gmail.com',
      region: 'dakar',
      department: 'Rufisque',
      surfaceHa: 3.5,
    });
    const stats = await app.inject({ method: 'GET', url: '/v1/me/stats', headers: auth });
    expect(stats.json()).toMatchObject({ sales: 0, rating: null });
  });

  it('gère les préférences de notifications avec le SMS de paiement verrouillé (PROF-005)', async () => {
    const app = await appP;
    const def = await app.inject({ method: 'GET', url: '/v1/me/notifications', headers: auth });
    expect(def.json().events.payment).toEqual({ push: true, sms: true });
    const put = await app.inject({
      method: 'PUT',
      url: '/v1/me/notifications',
      headers: auth,
      payload: {
        enabled: true,
        events: { payment: { push: false, sms: false }, news: { push: false, sms: false } },
      },
    });
    expect(put.json().events.payment).toEqual({ push: false, sms: true });
    expect(put.json().events.news).toEqual({ push: false, sms: false });
  });

  it('téléverse les pièces KYC, refuse la soumission incomplète puis passe en attente (PROF-003)', async () => {
    const app = await appP;
    const png = Buffer.from('89504e470d0a1a0a', 'hex');
    const incomplete = await app.inject({
      method: 'POST',
      url: '/v1/me/kyc/submit',
      headers: auth,
    });
    expect(incomplete.statusCode).toBe(400);
    expect(incomplete.json().missing).toEqual(['cni_front', 'cni_back', 'selfie', 'farm']);
    for (const type of ['cni_front', 'cni_back', 'selfie', 'farm']) {
      const m = multipart({ type }, { name: `${type}.png`, type: 'image/png', data: png });
      const up = await app.inject({
        method: 'POST',
        url: '/v1/me/kyc/documents',
        headers: { ...auth, 'content-type': m.type },
        payload: m.body,
      });
      expect(up.statusCode).toBe(201);
    }
    const kyc = await app.inject({ method: 'GET', url: '/v1/me/kyc', headers: auth });
    expect(kyc.json().documents).toHaveLength(4);
    const img = await app.inject({
      method: 'GET',
      url: kyc.json().documents[0].url,
      headers: auth,
    });
    expect(img.statusCode).toBe(200);
    const submit = await app.inject({ method: 'POST', url: '/v1/me/kyc/submit', headers: auth });
    expect(submit.json()).toEqual({ status: 'pending' });
    const locked = await app.inject({
      method: 'DELETE',
      url: `/v1/me/kyc/documents/${kyc.json().documents[0].id}`,
      headers: auth,
    });
    expect(locked.statusCode).toBe(409);
  });

  it('garde le motif de refus pendant la reprise et indique les photos à refaire (PROF-003)', async () => {
    const app = await appP;
    const me = await app.inject({ method: 'GET', url: '/v1/me', headers: auth });
    await repo.update(me.json().id, {
      kycStatus: 'rejected',
      kycRejectionReason: 'Photo illisible ou floue — reflet sur la carte',
    });
    const before = await app.inject({ method: 'GET', url: '/v1/me/kyc', headers: auth });
    expect(before.json()).toMatchObject({
      status: 'rejected',
      rejectionCode: 'illisible',
      retake: ['cni_front', 'cni_back'],
      withdrawalCapFcfa: 100_000,
    });
    const png = Buffer.from('89504e470d0a1a0a', 'hex');
    const m = multipart({ type: 'cni_front' }, { name: 'a.png', type: 'image/png', data: png });
    const up = await app.inject({
      method: 'POST',
      url: '/v1/me/kyc/documents',
      headers: { ...auth, 'content-type': m.type },
      payload: m.body,
    });
    expect(up.statusCode).toBe(201);
    const after = await app.inject({ method: 'GET', url: '/v1/me/kyc', headers: auth });
    expect(after.json()).toMatchObject({
      status: 'rejected',
      rejectionReason: 'Photo illisible ou floue — reflet sur la carte',
    });
    const resubmit = await app.inject({ method: 'POST', url: '/v1/me/kyc/submit', headers: auth });
    expect(resubmit.json()).toEqual({ status: 'pending' });
    const pending = await app.inject({ method: 'GET', url: '/v1/me/kyc', headers: auth });
    expect(pending.json()).toMatchObject({ rejectionReason: null, retake: [] });
  });

  it('exporte les données et programme la suppression avec rétractation (PROF-006)', async () => {
    const app = await appP;
    const exp = await app.inject({ method: 'GET', url: '/v1/me/export', headers: auth });
    expect(exp.statusCode).toBe(200);
    expect(exp.headers['content-disposition']).toContain('bazila-mes-donnees.json');
    expect(JSON.parse(exp.body).profile.firstName).toBe('Modou');
    const del = await app.inject({ method: 'POST', url: '/v1/me/delete', headers: auth });
    expect(del.statusCode).toBe(200);
    expect(
      new Date(del.json().effectiveAt).getTime() -
        new Date(del.json().deletionRequestedAt).getTime(),
    ).toBe(30 * 86_400_000);
    const cancel = await app.inject({ method: 'POST', url: '/v1/me/delete/cancel', headers: auth });
    expect(cancel.json().deletionRequestedAt).toBeNull();
    const privacy = await app.inject({
      method: 'PATCH',
      url: '/v1/me',
      headers: auth,
      payload: { profileVisibility: 'verified', locationSharing: 'none' },
    });
    expect(privacy.json()).toMatchObject({
      profileVisibility: 'verified',
      locationSharing: 'none',
    });
  });
});
