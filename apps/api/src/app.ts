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
import type { Env } from './env.js';
import { healthRoutes } from './routes/health.js';

export interface AppOptions {
  env: Env;
  logger?: boolean | object;
}

export async function buildApp({ env, logger = true }: AppOptions) {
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

  await app.register(healthRoutes, { prefix: '/v1' });

  return app;
}
