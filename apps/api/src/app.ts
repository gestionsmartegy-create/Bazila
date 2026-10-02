import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import sensible from '@fastify/sensible';
import Fastify from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { OtpService } from './auth/otp-service.js';
import { DrizzleOtpStore } from './auth/otp-store.drizzle.js';
import { MemoryOtpStore, type OtpStore } from './auth/otp-store.js';
import { createDb, type Db } from './db/client.js';
import type { Env } from './env.js';
import { authRoutes } from './routes/auth.js';
import { healthRoutes } from './routes/health.js';
import { ConsoleSmsProvider, type SmsProvider } from './sms/provider.js';

export interface AppOptions {
  env: Env;
  logger?: boolean | object;
  /** Surcharges pour les tests. */
  otpStore?: OtpStore;
  sms?: SmsProvider;
}

export async function buildApp({ env, logger = true, otpStore, sms }: AppOptions) {
  const app = Fastify({
    logger:
      logger === true
        ? env.NODE_ENV === 'development'
          ? { level: env.LOG_LEVEL, transport: { target: 'pino-pretty' } }
          : { level: env.LOG_LEVEL }
        : logger,
    trustProxy: true,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(sensible);
  await app.register(helmet);
  await app.register(cors, { origin: [env.PWA_PUBLIC_URL], credentials: true });
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });

  const db: Db | null = env.DATABASE_URL ? createDb(env.DATABASE_URL) : null;
  if (!db) app.log.warn('DATABASE_URL absent : OTP en mémoire, aucun utilisateur persisté');

  const otp = new OtpService({
    store: otpStore ?? (db ? new DrizzleOtpStore(db) : new MemoryOtpStore()),
    sms: sms ?? new ConsoleSmsProvider(app.log),
    pepper: env.OTP_PEPPER,
    webOtpDomain: new URL(env.PWA_PUBLIC_URL).host,
    exposeCode: env.OTP_EXPOSE_CODE,
  });

  await app.register(healthRoutes, { prefix: '/v1' });
  await app.register(authRoutes, { prefix: '/v1/auth', otp, db, jwtSecret: env.JWT_SECRET });

  return app;
}
