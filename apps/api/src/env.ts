import { z } from 'zod';

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().url().optional(),
  API_PUBLIC_URL: z.string().url().default('http://localhost:3001'),
  PWA_PUBLIC_URL: z.string().url().default('http://localhost:5173'),
  SMS_PROVIDER: z.enum(['console', 'orange']).default('console'),
  /** Secret HMAC pour hacher les codes OTP. Obligatoire hors développement/test. */
  OTP_PEPPER: z.string().min(32).default('dev-only-pepper-dev-only-pepper-dev-only'),
  /** Secret des jetons JWT (HS256). Obligatoire hors développement/test. */
  JWT_SECRET: z.string().min(32).default('dev-only-jwt-secret-dev-only-jwt-secret'),
  /** En staging, le code OTP est renvoyé dans la réponse pour tester sans SMS. Jamais en production. */
  OTP_EXPOSE_CODE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
});

export type Env = z.infer<typeof Env>;
export const env: Env = Env.parse(process.env);

if (env.NODE_ENV === 'production') {
  if (env.OTP_PEPPER.startsWith('dev-only') || env.JWT_SECRET.startsWith('dev-only')) {
    throw new Error('OTP_PEPPER et JWT_SECRET doivent être définis en production');
  }
  if (env.OTP_EXPOSE_CODE) throw new Error('OTP_EXPOSE_CODE est interdit en production');
}
