import { z } from 'zod';

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().url().optional(),
  API_PUBLIC_URL: z.string().url().default('http://localhost:3001'),
  PWA_PUBLIC_URL: z.string().url().default('http://localhost:5173'),
  SMS_PROVIDER: z.enum(['console', 'orange']).default('console'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
});

export type Env = z.infer<typeof Env>;
export const env: Env = Env.parse(process.env);
