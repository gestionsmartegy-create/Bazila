import { z } from 'zod';

/** Une variable présente mais vide dans `.env` (`CLE=`) compte comme absente. */
const blank = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), schema);

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().url().optional(),
  API_PUBLIC_URL: z.string().url().default('http://localhost:3001'),
  PWA_PUBLIC_URL: z.string().url().default('http://localhost:5173'),
  /** Origine de l'administration web (apps/admin, API-WEB-001). Absente : seule la PWA est autorisée. */
  ADMIN_PUBLIC_URL: z.string().url().optional(),
  /** Origines du site vitrine (formulaires publics d'assistance et de suppression), séparées par des virgules. */
  VITRINE_ORIGINS: z
    .string()
    .default('https://bazila.sn,https://www.bazila.sn,https://vitrine-bazila.2-24-110-184.sslip.io')
    .transform((v) =>
      v
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  /** Origines des apps Android et iOS (Capacitor, API-MOB-002), séparées par des virgules. */
  NATIVE_APP_ORIGINS: z
    .string()
    .default('capacitor://localhost,https://localhost')
    .transform((v) =>
      v
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  SMS_PROVIDER: z.enum(['console', 'orange', 'africastalking']).default('console'),
  /** Africa's Talking (SMS_PROVIDER=africastalking) : nom d'utilisateur de l'application (« sandbox » en test). */
  AFRICASTALKING_USERNAME: blank(z.string().optional()),
  AFRICASTALKING_API_KEY: blank(z.string().optional()),
  /** Nom d'expéditeur validé par Africa's Talking (ex. BAZILA) ; sinon leur numéro par défaut. */
  AFRICASTALKING_SENDER_ID: blank(z.string().max(11).optional()),
  /**
   * Emails transactionnels : `console` (logs), `smtp` (boîte OVH noreply@bazila.sn) ou `resend`.
   */
  EMAIL_PROVIDER: z.enum(['console', 'smtp', 'resend']).default('console'),
  /** SMTP OVH : smtp.mail.ovh.net, port 465 (TLS) ; identifiant = adresse email complète. */
  SMTP_HOST: z.string().default('smtp.mail.ovh.net'),
  SMTP_PORT: z.coerce.number().int().positive().default(465),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  /** Expéditeur, sur un domaine vérifié dans Resend. */
  EMAIL_FROM: z.string().default('BAZILA <noreply@bazila.sn>'),
  /** Adresse de réponse facultative (ex. support@bazila.sn). */
  EMAIL_REPLY_TO: z.preprocess((v) => (v === '' ? undefined : v), z.string().email().optional()),
  /** Équipe de contrôle : destinataire par défaut des reçus envoyés depuis la Control Room. */
  CONTROL_EMAIL: z.preprocess((v) => (v === '' ? undefined : v), z.string().email().optional()),
  /** Secret HMAC pour hacher les codes OTP. Obligatoire hors développement/test. */
  OTP_PEPPER: z.string().min(32).default('dev-only-pepper-dev-only-pepper-dev-only'),
  /** Secret des jetons JWT (HS256). Obligatoire hors développement/test. */
  JWT_SECRET: z.string().min(32).default('dev-only-jwt-secret-dev-only-jwt-secret'),
  /** En staging, le code OTP est renvoyé dans la réponse pour tester sans SMS. Jamais en production. */
  OTP_EXPOSE_CODE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /**
   * Compte de revue des stores : numéro E.164 dont le code SMS est fixe (STORE_REVIEW_OTP, 6 chiffres)
   * et n'est jamais envoyé. Les deux ensemble ou aucun.
   */
  STORE_REVIEW_PHONE: blank(
    z
      .string()
      .regex(/^\+221[0-9]{9}$/)
      .optional(),
  ),
  STORE_REVIEW_OTP: blank(
    z
      .string()
      .regex(/^[0-9]{6}$/)
      .optional(),
  ),
  /** Stockage S3-compatible (Garage). Optionnel en dev : sans lui, l'upload d'avatar renvoie 503. */
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().default('garage'),
  S3_BUCKET: z.string().default('bazila'),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  /** Jours de validité d'un appareil mémorisé. */
  REMEMBER_DAYS: z.coerce.number().int().positive().default(30),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  /**
   * Wave : `mock` = simulateur (dev/staging) ; `wave` = Wave Business (clés obligatoires).
   * Orange Money a son propre réglage, `ORANGE_MONEY_PROVIDER`.
   */
  WAVE_PROVIDER: z.enum(['mock', 'wave']).default('mock'),
  /** Clé API Wave Business (portail → Developer → API keys). */
  WAVE_API_KEY: blank(z.string().optional()),
  /** Secret du webhook Wave (`wave_sn_WHS_…`), affiché une seule fois à sa création. */
  WAVE_WEBHOOK_SECRET: blank(z.string().optional()),
  /** Secret de signature des requêtes (`wave_sn_AKS_…`) : seulement si la clé API a été créée avec signature. */
  WAVE_SIGNING_SECRET: blank(z.string().optional()),
  /**
   * Orange Money (US-ACH-013) : absent ou `off` = affiché « Bientôt disponible » ; `mock` = simulateur ;
   * `sonatel` = API Sonatel (clés, code marchand et environnement ci-dessous).
   */
  ORANGE_MONEY_PROVIDER: blank(z.enum(['off', 'mock', 'sonatel']).optional()),
  /** Accès API Sonatel (clé API / clé secrète de l'application du portail développeur). */
  ORANGE_MONEY_API_KEY: blank(z.string().optional()),
  ORANGE_MONEY_API_SECRET: blank(z.string().optional()),
  /** Code marchand Orange Money (champ `code` du QR de paiement). */
  ORANGE_MONEY_MERCHANT_CODE: blank(
    z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
  ),
  ORANGE_MONEY_ENV: blank(z.enum(['sandbox', 'production']).optional()),
  /**
   * Secret partagé si un callback marchand est enregistré chez Sonatel (`Authorization: Basic …`).
   * Facultatif : chaque notification est revérifiée auprès de l'API Sonatel.
   */
  ORANGE_MONEY_CALLBACK_API_KEY: blank(z.string().min(16).optional()),
});

export type Env = z.infer<typeof Env>;
// Ancien nom de WAVE_PROVIDER (avant Orange Money), encore lu s'il est seul
export const env: Env = Env.parse({
  ...process.env,
  WAVE_PROVIDER: process.env.WAVE_PROVIDER || process.env.PAYMENT_PROVIDER || undefined,
});

if (
  env.ORANGE_MONEY_PROVIDER === 'sonatel' &&
  (!env.ORANGE_MONEY_API_KEY || !env.ORANGE_MONEY_API_SECRET || !env.ORANGE_MONEY_MERCHANT_CODE)
)
  throw new Error(
    'ORANGE_MONEY_PROVIDER=sonatel exige ORANGE_MONEY_API_KEY, ORANGE_MONEY_API_SECRET et ORANGE_MONEY_MERCHANT_CODE',
  );

if (!env.STORE_REVIEW_PHONE !== !env.STORE_REVIEW_OTP)
  throw new Error('STORE_REVIEW_PHONE et STORE_REVIEW_OTP vont ensemble');

if (
  env.SMS_PROVIDER === 'africastalking' &&
  (!env.AFRICASTALKING_USERNAME || !env.AFRICASTALKING_API_KEY)
)
  throw new Error(
    'SMS_PROVIDER=africastalking exige AFRICASTALKING_USERNAME et AFRICASTALKING_API_KEY',
  );

if (env.WAVE_PROVIDER === 'wave' && (!env.WAVE_API_KEY || !env.WAVE_WEBHOOK_SECRET))
  throw new Error('WAVE_PROVIDER=wave exige WAVE_API_KEY et WAVE_WEBHOOK_SECRET');

if (env.EMAIL_PROVIDER === 'resend' && !env.RESEND_API_KEY)
  throw new Error('RESEND_API_KEY est obligatoire avec EMAIL_PROVIDER=resend');
if (env.EMAIL_PROVIDER === 'smtp' && (!env.SMTP_USER || !env.SMTP_PASSWORD))
  throw new Error('SMTP_USER et SMTP_PASSWORD sont obligatoires avec EMAIL_PROVIDER=smtp');

if (env.NODE_ENV === 'production') {
  if (env.OTP_PEPPER.startsWith('dev-only') || env.JWT_SECRET.startsWith('dev-only')) {
    throw new Error('OTP_PEPPER et JWT_SECRET doivent être définis en production');
  }
  if (env.OTP_EXPOSE_CODE) throw new Error('OTP_EXPOSE_CODE est interdit en production');
  if (env.WAVE_PROVIDER === 'mock')
    throw new Error('WAVE_PROVIDER=mock est interdit en production');
  if (!env.WAVE_API_KEY || !env.WAVE_WEBHOOK_SECRET)
    throw new Error('WAVE_API_KEY et WAVE_WEBHOOK_SECRET sont obligatoires en production');
  if (env.ORANGE_MONEY_PROVIDER === 'mock')
    throw new Error('ORANGE_MONEY_PROVIDER=mock est interdit en production');
  if (env.ORANGE_MONEY_PROVIDER === 'sonatel') {
    if (env.ORANGE_MONEY_ENV !== 'production')
      throw new Error('ORANGE_MONEY_ENV=production est obligatoire en production');
    if (!env.API_PUBLIC_URL.startsWith('https://'))
      throw new Error(
        'API_PUBLIC_URL doit être en HTTPS : Sonatel n’envoie les confirmations Orange Money qu’en HTTPS',
      );
  }
  if (env.SMS_PROVIDER === 'console')
    throw new Error(
      'SMS_PROVIDER=console est interdit en production (les codes OTP seraient journalisés)',
    );
  if (env.EMAIL_PROVIDER === 'console')
    throw new Error(
      'EMAIL_PROVIDER=console est interdit en production (les liens d’accès seraient journalisés)',
    );
}
