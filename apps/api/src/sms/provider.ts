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
  send(to: string, subject: string, body: string, html?: string): Promise<void>;
}

/** Dev / staging : l'email est écrit dans les logs. */
export class ConsoleEmailProvider implements EmailProvider {
  constructor(private readonly log: FastifyBaseLogger) {}
  async send(to: string, subject: string, body: string) {
    this.log.info({ to, subject, body }, 'EMAIL (console)');
  }
}

/**
 * Envoi par Resend (https://resend.com), API HTTP sans dépendance. L'expéditeur doit appartenir à
 * un domaine vérifié dans Resend (enregistrements DNS SPF/DKIM sur bazila.sn).
 */
export class ResendEmailProvider implements EmailProvider {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly log: FastifyBaseLogger,
    private readonly replyTo?: string,
  ) {}
  async send(to: string, subject: string, body: string, html?: string) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: this.from,
        to: [to],
        subject,
        text: body,
        ...(html ? { html } : {}),
        ...(this.replyTo ? { reply_to: this.replyTo } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      // Le détail de Resend aide au diagnostic (domaine non vérifié, clé invalide) ; jamais la clé.
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      this.log.error({ status: res.status, detail, subject }, 'Resend : envoi refusé');
      throw new Error(`email_failed:${res.status}`);
    }
  }
}

/**
 * Message OTP au format WebOTP : la dernière ligne « @domaine #code » permet le remplissage
 * automatique sur Android Chrome (US-ONB-004). `domain` = hôte de la PWA, sans schéma.
 */
export function otpMessage(code: string, domain: string, ttlMinutes: number): string {
  return `Votre code BAZILA : ${code}\nValable ${ttlMinutes} min. Ne le partagez jamais.\n\n@${domain} #${code}`;
}
