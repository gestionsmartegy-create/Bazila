import { toGsm7, type SmsProvider } from './provider.js';

export const AFRICASTALKING_SMS_URL = {
  live: 'https://api.africastalking.com/version1/messaging',
  sandbox: 'https://api.sandbox.africastalking.com/version1/messaging',
} as const;

/** Statuts Africa's Talking d'un destinataire accepté : 100 traité, 101 envoyé, 102 en file. */
const ACCEPTED = new Set([100, 101, 102]);

interface Recipient {
  number?: string;
  status?: string;
  statusCode?: number;
}

/**
 * Envoi de SMS par Africa's Talking (`POST /version1/messaging`, formulaire, en-tête `apiKey`).
 * L'application « sandbox » utilise l'hôte sandbox : les SMS n'arrivent que dans leur simulateur.
 */
export class AfricasTalkingSmsProvider implements SmsProvider {
  private readonly url: string;
  private readonly fetch: typeof fetch;

  constructor(
    private readonly cfg: {
      username: string;
      apiKey: string;
      senderId?: string;
      fetch?: typeof fetch;
    },
  ) {
    this.url =
      cfg.username.toLowerCase() === 'sandbox'
        ? AFRICASTALKING_SMS_URL.sandbox
        : AFRICASTALKING_SMS_URL.live;
    this.fetch = cfg.fetch ?? fetch;
  }

  async send(to: string, message: string): Promise<void> {
    const body = new URLSearchParams({ username: this.cfg.username, to, message: toGsm7(message) });
    if (this.cfg.senderId) body.set('from', this.cfg.senderId);
    const res = await this.fetch(this.url, {
      method: 'POST',
      headers: {
        apiKey: this.cfg.apiKey,
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(15_000),
    });
    // Le corps d'erreur peut être du texte (« The supplied authentication is invalid ») : jamais la clé.
    if (res.status !== 201 && res.status !== 200)
      throw new Error(`africastalking sms ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as {
      SMSMessageData?: { Message?: string; Recipients?: Recipient[] };
    };
    const r = data.SMSMessageData?.Recipients?.[0];
    if (!r || !ACCEPTED.has(Number(r.statusCode)))
      throw new Error(
        `africastalking sms refusé: ${r?.status ?? data.SMSMessageData?.Message ?? 'réponse vide'} (${r?.statusCode ?? '-'})`,
      );
  }
}
