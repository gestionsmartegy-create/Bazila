import type { FastifyBaseLogger } from 'fastify';

export interface SmsProvider {
  send(to: string, message: string): Promise<void>;
}

/** Dev / staging : le SMS est écrit dans les logs au lieu d'être envoyé. */
export class ConsoleSmsProvider implements SmsProvider {
  constructor(private readonly log: FastifyBaseLogger) {}
  async send(to: string, message: string) {
    this.log.info({ to, message }, 'SMS (console)');
  }
}

export interface EmailProvider {
  send(to: string, subject: string, body: string): Promise<void>;
}

/** Dev / staging : l'email est écrit dans les logs. */
export class ConsoleEmailProvider implements EmailProvider {
  constructor(private readonly log: FastifyBaseLogger) {}
  async send(to: string, subject: string, body: string) {
    this.log.info({ to, subject, body }, 'EMAIL (console)');
  }
}

/**
 * Message OTP au format WebOTP : la dernière ligne « @domaine #code » permet le remplissage
 * automatique sur Android Chrome (US-ONB-004). `domain` = hôte de la PWA, sans schéma.
 */
export function otpMessage(code: string, domain: string, ttlMinutes: number): string {
  return `Votre code BAZILA : ${code}\nValable ${ttlMinutes} min. Ne le partagez jamais.\n\n@${domain} #${code}`;
}
