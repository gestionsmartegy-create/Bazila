/**
 * Vérifie l'envoi d'emails avec la configuration courante (EMAIL_PROVIDER, SMTP_*, EMAIL_FROM).
 *
 *   Dev     : pnpm --filter @bazila/api email:test --to vous@exemple.com
 *   Serveur : docker compose exec api node dist/scripts/email-test.js --to vous@exemple.com
 */
import type { FastifyBaseLogger } from 'fastify';
import { parseArgs } from 'node:util';
import { env } from '../env.js';
import { sendAccessEmail } from '../auth/staff-mail.js';
import {
  ConsoleEmailProvider,
  ResendEmailProvider,
  SmtpEmailProvider,
  type EmailProvider,
} from '../sms/provider.js';

const { values } = parseArgs({ options: { to: { type: 'string' } } });
if (!values.to) {
  console.error('Usage : email-test --to adresse@exemple.com');
  process.exit(1);
}
// Journal minimal : seuls info et error servent ici.
const log = {
  info: (o: unknown, m?: string) => console.log(m ?? '', o),
  error: (o: unknown, m?: string) => console.error(m ?? '', o),
} as unknown as FastifyBaseLogger;
const provider: EmailProvider =
  env.EMAIL_PROVIDER === 'smtp' && env.SMTP_USER && env.SMTP_PASSWORD
    ? new SmtpEmailProvider(
        {
          host: env.SMTP_HOST,
          port: env.SMTP_PORT,
          user: env.SMTP_USER,
          password: env.SMTP_PASSWORD,
        },
        env.EMAIL_FROM,
        log,
        env.EMAIL_REPLY_TO,
      )
    : env.EMAIL_PROVIDER === 'resend' && env.RESEND_API_KEY
      ? new ResendEmailProvider(env.RESEND_API_KEY, env.EMAIL_FROM, log, env.EMAIL_REPLY_TO)
      : new ConsoleEmailProvider(log);

try {
  await sendAccessEmail(provider, {
    to: values.to,
    firstName: null,
    url: `${env.ADMIN_PUBLIC_URL ?? 'http://localhost:5174'}/?test=email`,
    hours: 72,
    kind: 'invite',
  });
  console.log(
    `✓ Email de test envoyé à ${values.to} via ${env.EMAIL_PROVIDER} (${env.EMAIL_FROM})`,
  );
  process.exit(0);
} catch (e) {
  console.error(`✗ Échec : ${(e as Error).message}`);
  process.exit(1);
}
