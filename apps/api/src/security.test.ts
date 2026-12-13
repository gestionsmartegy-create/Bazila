import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { MemoryOtpStore } from './auth/otp-store.js';
import { MemorySessionStore } from './auth/session-store.js';
import { MemoryStorage } from './storage/s3.js';
import { MemoryUsersRepo } from './users/repo.js';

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

/**
 * Routes volontairement publiques. Toute nouvelle route doit soit porter un garde (accessGuard / onboardingGuard),
 * soit être ajoutée ici avec une justification. Le test échoue sinon.
 */
const PUBLIC_ROUTES: Record<string, string> = {
  'GET /v1/health': 'supervision',
  'GET /v1/settings/public': 'paramètres non sensibles',
  'POST /v1/public/contact': 'formulaires du site vitrine (limite de débit, champ piège)',
  'POST /v1/auth/otp/request': 'début du parcours (rate-limité)',
  'POST /v1/auth/otp/verify': 'début du parcours (rate-limité)',
  'POST /v1/auth/account-lookup': 'nouvel appareil (rate-limité, données masquées)',
  'GET /v1/auth/session': 'comptes mémorisés : identifiés par le cookie d’appareil HttpOnly',
  'POST /v1/auth/forget': 'oubli des comptes de l’appareil courant (cookie)',
  'POST /v1/auth/pin/login': 'connexion (rate-limitée, verrouillage après 5 échecs)',
  'POST /v1/auth/staff/password-login':
    'connexion équipe (rate-limitée, verrouillage après 5 échecs, 2FA ensuite)',
  'POST /v1/auth/staff/totp':
    'second facteur : jeton de défi signé (5 min), verrouillage après 5 échecs',
  'POST /v1/auth/staff/forgot-password':
    'lien de réinitialisation par email ; réponse identique pour un email inconnu, rate-limité',
  'POST /v1/auth/staff/setup-password': 'lien d’activation signé (72 h, usage unique), rate-limité',
  'POST /v1/auth/passkey/login/options': 'défi WebAuthn signé',
  'POST /v1/auth/passkey/login/verify': 'vérification WebAuthn',
  'GET /v1/avatars/:userId': 'avatar public par identifiant aléatoire',
  'GET /v1/catalog/products': 'catalogue public',
  'GET /v1/catalog/products/count': 'catalogue public',
  'GET /v1/catalog/categories': 'catalogue public',
  'GET /v1/catalog/promotions': 'promotions publiques (accueil)',
  'GET /v1/catalog/products/:id': 'catalogue public',
  'GET /v1/catalog/products/:id/photos/:index': 'photos produit publiques',
  'GET /v1/kiosks': 'points de retrait publics',
  'POST /v1/payments/wave/webhook': 'webhook Wave : signature HMAC vérifiée, rate-limité',
  'GET /v1/public/cash-confirm/:token':
    'lien SMS de confirmation de réception : jeton HMAC, résumé sans donnée personnelle, rate-limité',
  'POST /v1/public/cash-confirm/:token':
    'confirmation de réception par l’acheteur via le lien SMS signé, rate-limité',
};

describe('sécurité des routes', () => {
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

  it('toute route non listée comme publique porte un garde d’authentification', async () => {
    const app = await appP;
    const unguarded = app.routeInventory
      .filter((r) => !r.guard && !PUBLIC_ROUTES[`${r.method} ${r.url}`])
      .map((r) => `${r.method} ${r.url}`);
    expect(unguarded, `routes sans garde ni justification : ${unguarded.join(', ')}`).toEqual([]);
    const stale = Object.keys(PUBLIC_ROUTES).filter(
      (k) => !app.routeInventory.some((r) => `${r.method} ${r.url}` === k),
    );
    expect(stale, 'entrées publiques obsolètes').toEqual([]);
  });

  it('les routes gardées répondent 401 sans jeton, jamais 500', async () => {
    const app = await appP;
    for (const r of app.routeInventory.filter((x) => x.guard)) {
      const url = r.url.replace(/:[a-zA-Z]+/g, '00000000-0000-0000-0000-000000000000');
      const res = await app.inject({
        method: r.method as 'GET',
        url,
        payload: r.method === 'GET' || r.method === 'DELETE' ? undefined : {},
      });
      expect(res.statusCode, `${r.method} ${r.url}`).toBe(401);
    }
  });

  it('un corps invalide donne 400 structuré, sans 500 ni détail interne', async () => {
    const app = await appP;
    for (const r of app.routeInventory.filter(
      (x) => !x.guard && ['POST', 'PUT', 'PATCH'].includes(x.method),
    )) {
      const res = await app.inject({
        method: r.method as 'POST',
        url: r.url,
        payload: { bogus: true },
      });
      expect(res.statusCode, `${r.method} ${r.url}`).toBeLessThan(500);
      expect(res.body).not.toMatch(/at .*\.(ts|js):\d+/);
    }
    const bad = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { bogus: true },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBe('validation');
  });
});
