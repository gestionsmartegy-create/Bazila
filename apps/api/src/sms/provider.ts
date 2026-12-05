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
