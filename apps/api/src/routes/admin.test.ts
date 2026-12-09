import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryCartRepo } from '../cart/repo.js';
import { MemoryCatalogRepo } from '../catalog/repo.js';
import { MemoryNotificationsRepo } from '../notifications/repo.js';
import { MemoryProducerRepo } from '../producer/repo.memory.js';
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
const users = new MemoryUsersRepo();
const catalog = new MemoryCatalogRepo([]);
const sessions = new MemorySessionStore();
const inbox = new MemoryNotificationsRepo();
const producerRepo = new MemoryProducerRepo(catalog, users, [
  {
    productName: 'Tomates',
    searchName: 'tomates',
    category: 'legumes',
    pricePerKg: 380,
    trendPct: 8,
    source: 'Marché Sandaga, Dakar',
    updatedAt: new Date(),
  },
]);
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

describe('back-office admin (US-ADM-001/003/005/006)', () => {
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async () => {} },
    usersRepo: users,
    storage: new MemoryStorage(),
    sessionStore: sessions,
    catalogRepo: catalog,
    cartRepo: new MemoryCartRepo(),
    producerRepo,
    notificationsRepo: inbox,
  });
  let superAdmin: Record<string, string> = {};
  let superAdminId = '';
  let admin: Record<string, string> = {},
    producer: Record<string, string> = {},
    buyer: Record<string, string> = {},
    producerId = '',
    buyerId = '';
  beforeAll(async () => {
    const app = await appP;
    await app.ready();
    const reg = async (phone: string, first: string, role: string) => {
      const onb = await signOnboardingToken({ phone, isNewUser: true }, env.JWT_SECRET);
      const r = await app.inject({
        method: 'POST',
        url: '/v1/register',
        headers: { authorization: `Bearer ${onb}` },
        payload: { firstName: first, lastName: 'Test', language: 'fr', role },
      });
      return {
        auth: { authorization: `Bearer ${r.json().accessToken}` },
        id: r.json().user.id as string,
      };
    };
    const a = await reg('+221774000001', 'Admin', 'acheteur');
    await users.addRole(a.id, 'admin');
    admin = a.auth;
    const sa = await reg('+221774000009', 'Super', 'acheteur');
    await users.addRole(sa.id, 'super_admin');
    superAdmin = sa.auth;
    superAdminId = sa.id;
    const p = await reg('+221774000002', 'Oumar', 'producteur');
    producer = p.auth;
    producerId = p.id;
    const b = await reg('+221774000003', 'Mariama', 'acheteur');
    buyer = b.auth;
    buyerId = b.id;
  });
  afterAll(async () => (await appP).close());

  it('refuse les non-admins (403) et les anonymes (401)', async () => {
    const app = await appP;
    expect((await app.inject({ method: 'GET', url: '/v1/admin/dashboard' })).statusCode).toBe(401);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/admin/dashboard', headers: producer }))
        .statusCode,
    ).toBe(403);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/admin/users', headers: buyer })).statusCode,
    ).toBe(403);
    const ok = await app.inject({ method: 'GET', url: '/v1/admin/dashboard', headers: admin });
    expect(ok.headers['cache-control']).toBe('private, no-store');
  });

  it('file KYC : dossier soumis → prioritaire → approbation notifiée et journalisée', async () => {
    const app = await appP;
    // le producteur dépose une CNI + selfie puis soumet
    for (const type of ['cni_front', 'cni_back', 'selfie', 'farm']) {
      const boundary = 'b';
      const body = Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="type"\r\n\r\n${type}\r\n--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="x.png"\r\nContent-Type: image/png\r\n\r\n`,
        ),
        png,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);
      const r = await app.inject({
        method: 'POST',
        url: '/v1/me/kyc/documents',
        headers: { ...producer, 'content-type': `multipart/form-data; boundary=${boundary}` },
        payload: body,
      });
      expect(r.statusCode, r.body).toBe(201);
    }
    expect(
      (await app.inject({ method: 'POST', url: '/v1/me/kyc/submit', headers: producer }))
        .statusCode,
    ).toBeLessThan(300);
    const queue = await app.inject({ method: 'GET', url: '/v1/admin/kyc', headers: admin });
    expect(queue.json().counts.pending).toBe(1);
    expect(queue.json().items[0]).toMatchObject({
      user: { name: 'Oumar Test', roles: ['producteur'] },
      priority: true,
      docTypes: ['cni_front', 'cni_back', 'selfie', 'farm'],
    });
    const dash = await app.inject({ method: 'GET', url: '/v1/admin/dashboard', headers: admin });
    expect(dash.json().counts).toMatchObject({ producers: 1, buyers: 3, pendingKyc: 1 }); // 3 acheteurs : Admin, Super, Mariama
    expect(dash.json().pendingValidations[0]).toMatchObject({ kind: 'kyc', id: producerId });
    // dossier + image accessible à l'admin
    const detail = await app.inject({
      method: 'GET',
      url: `/v1/admin/kyc/${producerId}`,
      headers: admin,
    });
    expect(detail.json().documents).toHaveLength(4);
    const img = await app.inject({
      method: 'GET',
      url: detail.json().documents[0].url,
      headers: admin,
    });
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(
      (await app.inject({ method: 'GET', url: detail.json().documents[0].url, headers: buyer }))
        .statusCode,
    ).toBe(403);
    // refus avec motif → statut rejeté + notification ; puis re-soumission et approbation
    const rej = await app.inject({
      method: 'POST',
      url: `/v1/admin/kyc/${producerId}/reject`,
      headers: admin,
      payload: { reason: 'illisible', details: 'CNI recto floue' },
    });
    expect(rej.json()).toMatchObject({
      kycStatus: 'rejected',
      kycRejectionReason: 'Photo illisible ou floue — CNI recto floue',
    });
    let inb = (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: producer })).json();
    expect(inb.items[0]).toMatchObject({
      type: 'kyc',
      title: 'Dossier à reprendre',
      link: '/profile/kyc',
    });
    // Un dossier refusé ne se valide pas sans nouvelle soumission.
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/admin/kyc/${producerId}/approve`,
          headers: admin,
        })
      ).json().error,
    ).toBe('not_pending');
    await users.update(producerId, { kycStatus: 'pending' }); // l'utilisateur renvoie ses pièces
    const appr = await app.inject({
      method: 'POST',
      url: `/v1/admin/kyc/${producerId}/approve`,
      headers: admin,
    });
    expect(appr.json().kycStatus).toBe('approved');
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me', headers: producer })).json().kycStatus,
    ).toBe('approved');
    inb = (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: producer })).json();
    expect(inb.items[0].title).toBe('Identité vérifiée ✓');
    const hist = (
      await app.inject({ method: 'GET', url: `/v1/admin/kyc/${producerId}`, headers: admin })
    ).json().history;
    expect(hist.map((h: { action: string }) => h.action)).toEqual(['kyc_approved', 'kyc_rejected']);
    expect(
      (
        await app.inject({ method: 'GET', url: '/v1/admin/kyc?status=approved', headers: admin })
      ).json().items,
    ).toHaveLength(1);
  });

  it('utilisateurs : recherche, fiche, suspension (connexion refusée), rôles, demande franchisé', async () => {
    const app = await appP;
    const search = await app.inject({
      method: 'GET',
      url: '/v1/admin/users?q=mariama',
      headers: admin,
    });
    expect(search.json().items.map((u: { id: string }) => u.id)).toEqual([buyerId]);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/admin/users?q=4000003', headers: admin })).json()
        .items,
    ).toHaveLength(1);
    const fiche = await app.inject({
      method: 'GET',
      url: `/v1/admin/users/${buyerId}`,
      headers: admin,
    });
    expect(fiche.json().user).toMatchObject({
      name: 'Mariama Test',
      roles: ['acheteur'],
      isSuspended: false,
    });
    // demande franchisé → approbation ajoute le rôle et notifie
    await app.inject({
      method: 'POST',
      url: '/v1/me/franchise-request',
      headers: buyer,
      payload: { message: 'Kiosque à Thiès' },
    });
    const reqs = await app.inject({
      method: 'GET',
      url: '/v1/admin/franchise-requests',
      headers: admin,
    });
    expect(reqs.json().items[0]).toMatchObject({
      status: 'pending',
      message: 'Kiosque à Thiès',
      user: { id: buyerId },
    });
    const ok = await app.inject({
      method: 'POST',
      url: `/v1/admin/franchise-requests/${reqs.json().items[0].id}/approve`,
      headers: admin,
    });
    expect(ok.json().status).toBe('approved');
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me', headers: buyer })).json().roles,
    ).toEqual(['acheteur', 'franchise']);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: buyer })).json().items[0]
        .title,
    ).toContain('Bienvenue chez les franchisés');
    // rôle agent
    const role = await app.inject({
      method: 'POST',
      url: `/v1/admin/users/${buyerId}/roles`,
      headers: admin,
      payload: { role: 'agent', action: 'add' },
    });
    expect(role.json().roles).toContain('agent');
    // suspension : fiche à jour, connexion PIN refusée, un admin ne peut pas se suspendre lui-même
    const susp = await app.inject({
      method: 'POST',
      url: `/v1/admin/users/${buyerId}/suspend`,
      headers: admin,
      payload: { reason: 'abus' },
    });
    expect(susp.json().isSuspended).toBe(true);
    const me = (await app.inject({ method: 'GET', url: '/v1/me', headers: admin })).json();
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/admin/users/${me.id}/suspend`,
          headers: admin,
          payload: {},
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/admin/users/${buyerId}/reactivate`,
          headers: admin,
        })
      ).json().isSuspended,
    ).toBe(false);
    const hist = (
      await app.inject({ method: 'GET', url: `/v1/admin/users/${buyerId}`, headers: admin })
    ).json().history;
    expect(hist.map((h: { action: string }) => h.action)).toEqual([
      'user_reactivated',
      'user_suspended',
      'role_added',
      'franchise_approved',
    ]);
    // demande de suppression reçue par le site : même délai de grâce que dans l'application
    const del = await app.inject({
      method: 'POST',
      url: `/v1/admin/users/${buyerId}/request-deletion`,
      headers: admin,
      payload: { ticket: 'SUP-9001' },
    });
    expect(del.statusCode).toBe(200);
    expect((await users.findById(buyerId))!.deletionRequestedAt).toBeInstanceOf(Date);
    await users.update(buyerId, { deletionRequestedAt: null });
  });

  it('paramètres : surcharge persistée et lue par /settings/public ; prix du marché avec tendance', async () => {
    const app = await appP;
    expect(
      (await app.inject({ method: 'GET', url: '/v1/settings/public' })).json().deliveryFeeFcfa,
    ).toBe(1500);
    // Les règles métier sont réservées au Super Admin.
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/v1/admin/settings',
          headers: admin,
          payload: { deliveryFeeFcfa: 2000 },
        })
      ).statusCode,
    ).toBe(403);
    const put = await app.inject({
      method: 'PUT',
      url: '/v1/admin/settings',
      headers: superAdmin,
      payload: { deliveryFeeFcfa: 2000, offerExpiryMinutes: 180 },
    });
    expect(put.json().current).toMatchObject({
      deliveryFeeFcfa: 2000,
      offerExpiryMinutes: 180,
      producerCommissionPercent: 5,
    });
    expect(
      (await app.inject({ method: 'GET', url: '/v1/settings/public' })).json().deliveryFeeFcfa,
    ).toBe(2000);
    // Un enregistrement partiel ne remet pas les autres règles à leur valeur par défaut.
    const one = await app.inject({
      method: 'PUT',
      url: '/v1/admin/settings',
      headers: superAdmin,
      payload: { kycDualControlHighRisk: false },
    });
    expect(one.json().current).toMatchObject({ deliveryFeeFcfa: 2000, offerExpiryMinutes: 180 });
    // Le seuil de double approbation des retraits reste borné.
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/v1/admin/settings',
          headers: superAdmin,
          payload: { payoutDualApprovalThresholdFcfa: 900_000_000 },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/v1/admin/settings',
          headers: superAdmin,
          payload: { deliveryFeeFcfa: -5 },
        })
      ).statusCode,
    ).toBe(400);
    const price = await app.inject({
      method: 'PUT',
      url: '/v1/admin/market-prices',
      headers: superAdmin,
      payload: { productName: 'Tomates', category: 'legumes', pricePerKg: 418 },
    });
    expect(price.json()).toMatchObject({ searchName: 'tomates', pricePerKg: 418, trendPct: 10 });
    expect(
      (await app.inject({ method: 'GET', url: '/v1/market/prices', headers: producer })).json()
        .items[0],
    ).toMatchObject({ productName: 'Tomates', pricePerKg: 418 });
    const added = await app.inject({
      method: 'PUT',
      url: '/v1/admin/market-prices',
      headers: superAdmin,
      payload: {
        productName: 'Gombo',
        category: 'legumes',
        pricePerKg: 600,
        source: 'Marché Tilène, Dakar',
      },
    });
    expect(added.json()).toMatchObject({
      searchName: 'gombo',
      trendPct: 0,
      source: 'Marché Tilène, Dakar',
    });
  });
  it('permissions précises : support en lecture, admin sans prise sur un Super Admin', async () => {
    const app = await appP;
    const onb = await signOnboardingToken(
      { phone: '+221774000010', isNewUser: true },
      env.JWT_SECRET,
    );
    const sr = await app.inject({
      method: 'POST',
      url: '/v1/register',
      headers: { authorization: `Bearer ${onb}` },
      payload: { firstName: 'Moussa', lastName: 'Support', language: 'fr', role: 'acheteur' },
    });
    await users.addRole(sr.json().user.id, 'support');
    const support = { authorization: `Bearer ${sr.json().accessToken}` };
    // Le support consulte une fiche (users.view) mais n'agit pas dessus (users.manage).
    expect(
      (await app.inject({ method: 'GET', url: `/v1/admin/users/${buyerId}`, headers: support }))
        .statusCode,
    ).toBe(200);
    const sus = await app.inject({
      method: 'POST',
      url: `/v1/admin/users/${buyerId}/suspend`,
      headers: support,
      payload: {},
    });
    expect(sus.json()).toMatchObject({ error: 'forbidden', permission: 'users.manage' });
    // Ni KYC, ni litiges, ni paramètres pour le support.
    for (const url of ['/v1/admin/kyc', '/v1/admin/disputes', '/v1/admin/settings'])
      expect((await app.inject({ method: 'GET', url, headers: support })).statusCode).toBe(403);
    // Un admin ne suspend pas un Super Admin.
    const up = await app.inject({
      method: 'POST',
      url: `/v1/admin/users/${superAdminId}/suspend`,
      headers: admin,
      payload: {},
    });
    expect(up.statusCode).toBe(403);
    expect(up.json()).toEqual({ error: 'higher_role' });
  });
});
