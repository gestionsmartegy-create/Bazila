import { createHmac, timingSafeEqual } from 'node:crypto';
import type { CheckoutInput, CheckoutSession, PaymentProvider, WebhookEvent } from './provider.js';

export const WAVE_BASE_URL = 'https://api.wave.com';
/** Une notification plus vieille que 5 min est rejetée (rejeu), comme le recommande Wave. */
const MAX_WEBHOOK_AGE_S = 5 * 60;

export interface WaveConfig {
  /** Clé API du Business Portal (Developer → API keys), liée à un seul portefeuille. */
  apiKey: string;
  /** Secret du webhook (`wave_sn_WHS_…`), distinct de la clé API. */
  webhookSecret: string;
  /** Secret de signature des requêtes (`wave_sn_AKS_…`), seulement si la clé a été créée avec signature. */
  signingSecret?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  now?: () => number;
}

const hmacHex = (secret: string, payload: string) =>
  createHmac('sha256', secret).update(payload).digest('hex');

const sameHex = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * En-têtes d'une requête vers l'API Wave. Si la clé exige la signature :
 * `Wave-Signature: t=<secondes>,v1=<HMAC-SHA256(secret, t + corps brut)>`.
 */
export function waveHeaders(
  cfg: Pick<WaveConfig, 'apiKey' | 'signingSecret'>,
  body: string,
  extra: Record<string, string> = {},
  nowMs = Date.now(),
): Record<string, string> {
  const h: Record<string, string> = {
    Authorization: `Bearer ${cfg.apiKey}`,
    'Content-Type': 'application/json',
    ...extra,
  };
  if (cfg.signingSecret) {
    const t = Math.floor(nowMs / 1000).toString();
    h['Wave-Signature'] = `t=${t},v1=${hmacHex(cfg.signingSecret, t + body)}`;
  }
  return h;
}

/**
 * Wave Business Checkout API (https://docs.wave.com/checkout). Montant XOF entier en chaîne,
 * `client_reference` = référence de commande. URLs de retour en HTTPS uniquement.
 * Le statut final vient du webhook, jamais de l'URL de retour.
 */
export class WaveProvider implements PaymentProvider {
  readonly name = 'wave' as const;
  private readonly baseUrl: string;
  private readonly fetch: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly cfg: WaveConfig) {
    this.baseUrl = cfg.baseUrl ?? WAVE_BASE_URL;
    this.fetch = cfg.fetch ?? fetch;
    this.now = cfg.now ?? Date.now;
  }

  async createCheckout(input: CheckoutInput): Promise<CheckoutSession> {
    const body = JSON.stringify({
      amount: String(input.amountFcfa),
      currency: 'XOF',
      client_reference: input.reference,
      success_url: input.successUrl,
      error_url: input.errorUrl,
    });
    const res = await this.fetch(`${this.baseUrl}/v1/checkout/sessions`, {
      method: 'POST',
      headers: waveHeaders(this.cfg, body, { 'Idempotency-Key': input.paymentId }, this.now()),
      body,
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      // Corps d'erreur Wave : { code, message } — jamais la clé
      const err = (await res.text()).slice(0, 200);
      throw Object.assign(new Error(`wave checkout ${res.status}: ${err}`), {
        statusCode: 502,
        code: 'payment_provider',
      });
    }
    const data = (await res.json()) as { id: string; wave_launch_url: string };
    return { providerRef: data.id, launchUrl: data.wave_launch_url };
  }

  /**
   * Deux modes d'authentification selon le réglage du webhook dans le portail :
   * - signature (recommandé) : `Wave-Signature: t=…,v1=…[,v1=…]` (plusieurs v1 pendant une rotation) ;
   * - secret partagé : `Authorization: Bearer <secret>`.
   */
  parseWebhook(
    headers: Record<string, string | string[] | undefined>,
    rawBody: string,
  ): WebhookEvent | null {
    if (!this.authentic(headers, rawBody)) return null;
    let body: {
      type?: string;
      data?: {
        id?: string;
        amount?: string;
        currency?: string;
        payment_status?: string;
      };
    };
    try {
      body = JSON.parse(rawBody);
    } catch {
      return null;
    }
    const d = body.data;
    // Autres événements (test du portail, paiements marchands/B2B) : accusés, sans effet
    if (!d?.id || !body.type?.startsWith('checkout.session.')) return { status: 'ignored' };
    const amount = d.amount !== undefined ? Number(d.amount) : undefined;
    const base = {
      providerRef: d.id,
      ...(amount !== undefined && Number.isFinite(amount) ? { amountFcfa: amount } : {}),
    };
    if (d.currency && d.currency !== 'XOF') return { status: 'ignored' };
    if (body.type === 'checkout.session.completed' && d.payment_status === 'succeeded')
      return { ...base, status: 'succeeded' };
    if (body.type === 'checkout.session.payment_failed') return { ...base, status: 'failed' };
    return { status: 'ignored' };
  }

  private authentic(headers: Record<string, string | string[] | undefined>, rawBody: string) {
    const one = (k: string) => {
      const v = headers[k];
      return Array.isArray(v) ? v[0] : v;
    };
    const sig = one('wave-signature');
    if (sig) {
      let t: string | undefined;
      const v1s: string[] = [];
      for (const kv of sig.split(',')) {
        const i = kv.indexOf('=');
        const k = kv.slice(0, i).trim();
        const v = kv.slice(i + 1).trim();
        if (k === 't') t = v;
        else if (k === 'v1') v1s.push(v);
      }
      if (!t || !/^\d+$/.test(t) || v1s.length === 0) return false;
      if (Math.abs(this.now() / 1000 - Number(t)) > MAX_WEBHOOK_AGE_S) return false;
      const expected = hmacHex(this.cfg.webhookSecret, t + rawBody);
      return v1s.some((v) => sameHex(expected, v));
    }
    const auth = one('authorization');
    if (auth?.startsWith('Bearer ')) {
      const given = auth.slice(7).trim();
      const a = Buffer.from(given);
      const b = Buffer.from(this.cfg.webhookSecret);
      return a.length === b.length && timingSafeEqual(a, b);
    }
    return false;
  }
}
