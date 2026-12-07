import type { FastifyBaseLogger } from 'fastify';
import nodemailer from 'nodemailer';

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

/** Pièce jointe construite côté serveur (reçu PDF, export). */
export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

export interface EmailProvider {
  send(
    to: string,
    subject: string,
    body: string,
    html?: string,
    attachments?: EmailAttachment[],
  ): Promise<void>;
}

/** Dev / staging : l'email est écrit dans les logs. */
export class ConsoleEmailProvider implements EmailProvider {
  constructor(private readonly log: FastifyBaseLogger) {}
  async send(
    to: string,
    subject: string,
    body: string,
    _html?: string,
    attachments?: EmailAttachment[],
  ) {
    this.log.info(
      {
        to,
        subject,
        body,
        attachments: attachments?.map((a) => `${a.filename} (${a.content.length} o)`),
      },
      'EMAIL (console)',
    );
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
  async send(
    to: string,
    subject: string,
    body: string,
    html?: string,
    attachments?: EmailAttachment[],
  ) {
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
        ...(attachments?.length
          ? {
              attachments: attachments.map((a) => ({
                filename: a.filename,
                content: a.content.toString('base64'),
                content_type: a.contentType,
              })),
            }
          : {}),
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
 * Envoi par SMTP, par exemple la boîte OVH (Zimbra / MX Plan) noreply@bazila.sn : le domaine est déjà
 * autorisé à envoyer (SPF « include:mx.ovh.com »), aucun service tiers ni DNS supplémentaire.
 */
export class SmtpEmailProvider implements EmailProvider {
  private readonly transport;
  constructor(
    cfg: { host: string; port: number; user: string; password: string },
    private readonly from: string,
    private readonly log: FastifyBaseLogger,
    private readonly replyTo?: string,
  ) {
    this.transport = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.port === 465, // 465 : TLS direct ; 587 : STARTTLS
      requireTLS: cfg.port !== 465,
      auth: { user: cfg.user, pass: cfg.password },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      // Messages construits côté serveur uniquement : aucune lecture de fichier ni d'URL.
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  }
  async send(
    to: string,
    subject: string,
    body: string,
    html?: string,
    attachments?: EmailAttachment[],
  ) {
    try {
      await this.transport.sendMail({
        from: this.from,
        to,
        subject,
        text: body,
        ...(html ? { html } : {}),
        ...(this.replyTo ? { replyTo: this.replyTo } : {}),
        ...(attachments?.length
          ? {
              attachments: attachments.map((a) => ({
                filename: a.filename,
                content: a.content,
                contentType: a.contentType,
              })),
            }
          : {}),
      });
    } catch (e) {
      const err = e as { code?: string; responseCode?: number; message?: string };
      this.log.error(
        { code: err.code, responseCode: err.responseCode, subject },
        'SMTP : envoi refusé',
      );
      throw new Error(`email_failed:${err.responseCode ?? err.code ?? 'smtp'}`);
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

const GSM7 =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà^{}\\[~]|€';
const SWAP: Record<string, string> = {
  ' ': ' ',
  ' ': ' ',
  ' ': ' ',
  '’': "'",
  '‘': "'",
  '“': '"',
  '”': '"',
  '–': '-',
  '—': '-',
  '…': '...',
  '·': '-',
  '✓': '',
  ç: 'c',
  â: 'a',
  ê: 'e',
  ë: 'e',
  î: 'i',
  ï: 'i',
  ô: 'o',
  û: 'u',
  À: 'A',
  Â: 'A',
  È: 'E',
  Ê: 'E',
  Î: 'I',
  Ô: 'O',
};

/**
 * Ramène un SMS à l'alphabet GSM 7 bits : un seul caractère hors alphabet (espace insécable de
 * `toLocaleString('fr-FR')`, « ç », « ê »…) fait passer tout le message en Unicode, limité à
 * 70 caractères par SMS au lieu de 160, donc facturé en plusieurs SMS.
 */
export function toGsm7(message: string): string {
  return [...message]
    .map((c) => (GSM7.includes(c) ? c : (SWAP[c] ?? c.normalize('NFD').replace(/[̀-ͯ]/g, ''))))
    .map((c) => (GSM7.includes(c) ? c : ''))
    .join('');
}
