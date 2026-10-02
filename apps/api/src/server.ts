import { buildApp } from './app.js';
import { env } from './env.js';

const app = await buildApp({ env });

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'arrêt en cours');
  await app.close();
  process.exit(0);
};
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

try {
  await app.listen({ port: env.PORT, host: env.HOST });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
