import { z } from 'zod';

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().url().optional(),
  API_PUBLIC_URL: z.string().url().default('http://localhost:3001'),
  PWA_PUBLIC_URL: z.string().url().default('http://localhost:5173'),
  /** Origine de l'administration web (apps/admin, API-WEB-001). Absente : seule la PWA est autorisée. */
  ADMIN_PUBLIC_URL: z.string().url().optional(),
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
  SMS_PROVIDER: z.enum(['console', 'orange']).default('console'),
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
  /** Stockage S3-compatible (Garage). Optionnel en dev : sans lui, l'upload d'avatar renvoie 503. */
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().default('garage'),
  S3_BUCKET: z.string().default('bazila'),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  /** Jours de validité d'un appareil mémorisé. */
  REMEMBER_DAYS: z.coerce.number().int().positive().default(30),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  /** Encaisseur : `mock` (simulateur, dev/staging) ou `wave` (Wave Business, clés obligatoires). */
  PAYMENT_PROVIDER: z.enum(['mock', 'wave']).default('mock'),
  WAVE_API_KEY: z.string().optional(),
  WAVE_WEBHOOK_SECRET: z.string().optional(),
});

export type Env = z.infer<typeof Env>;
export const env: Env = Env.parse(process.env);

if (env.EMAIL_PROVIDER === 'resend' && !env.RESEND_API_KEY)
  throw new Error('RESEND_API_KEY est obligatoire avec EMAIL_PROVIDER=resend');
if (env.EMAIL_PROVIDER === 'smtp' && (!env.SMTP_USER || !env.SMTP_PASSWORD))
  throw new Error('SMTP_USER et SMTP_PASSWORD sont obligatoires avec EMAIL_PROVIDER=smtp');

if (env.NODE_ENV === 'production') {
  if (env.OTP_PEPPER.startsWith('dev-only') || env.JWT_SECRET.startsWith('dev-only')) {
    throw new Error('OTP_PEPPER et JWT_SECRET doivent être définis en production');
  }
  if (env.OTP_EXPOSE_CODE) throw new Error('OTP_EXPOSE_CODE est interdit en production');
  if (env.PAYMENT_PROVIDER === 'mock')
    throw new Error('PAYMENT_PROVIDER=mock est interdit en production');
  if (!env.WAVE_API_KEY || !env.WAVE_WEBHOOK_SECRET)
    throw new Error('WAVE_API_KEY et WAVE_WEBHOOK_SECRET sont obligatoires en production');
  if (env.SMS_PROVIDER === 'console')
    throw new Error(
      'SMS_PROVIDER=console est interdit en production (les codes OTP seraient journalisés)',
    );
  if (env.EMAIL_PROVIDER === 'console')
    throw new Error(
      'EMAIL_PROVIDER=console est interdit en production (les liens d’accès seraient journalisés)',
    );
}
