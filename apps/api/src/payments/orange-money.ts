import { timingSafeEqual } from 'node:crypto';
import type { CheckoutInput, CheckoutSession, PaymentProvider, WebhookEvent } from './provider.js';

export const SONATEL_BASE_URL = {
  sandbox: 'https://api.sandbox.orange-sonatel.com',
  production: 'https://api.orange-sonatel.com',
} as const;

export interface SonatelConfig {
  apiKey: string;
  apiSecret: string;
  /** Code marchand Orange Money (6 chiffres, champ `code` du QR). */
  merchantCode: string;
  /** Nom affiché à l'acheteur dans Max it / Orange Money. */
  merchantName?: string;
  baseUrl?: string;
  /** URL HTTPS publique de notre webhook, envoyée en `X-Callback-Url` (Sonatel refuse le HTTP). */
  callbackUrl?: string;
  /**
   * Secret partagé d'un callback marchand enregistré via `POST /api/notification/v1/merchantcallback` :
   * Sonatel le renvoie dans `Authorization: Basic {apiKey}`. Facultatif : chaque notification est de
   * toute façon revérifiée auprès de l'API.
   */
  callbackApiKey?: string;
  /** Durée de validité du QR / deep link, en secondes (86 400 max). */
  validitySeconds?: number;
  fetch?: typeof fetch;
  now?: () => number;
}

const providerError = (msg: string) =>
  Object.assign(new Error(msg), { statusCode: 502, code: 'payment_provider' });

/** Statuts de transaction Sonatel (`GET /api/eWallet/v1/transactions`). */
type SonatelStatus =
  | 'ACCEPTED'
  | 'CANCELLED'
  | 'FAILED'
  | 'INITIATED'
  | 'PENDING'
  | 'PRE_INITIATED'
  | 'REJECTED'
  | 'SUCCESS';
interface SonatelTransaction {
  transactionId?: string;
  reference?: string;
  type?: string;
  status?: SonatelStatus;
  amount?: { value?: number; unit?: string };
  partner?: { idType?: string; id?: string };
}

/**
 * Orange Money Sénégal, API Sonatel v1.1 (spécification OpenAPI du portail, 2026-10-22) — US-ACH-013.
 *
 * - Jeton OAuth2 `client_credentials` : `POST /oauth/v1/token`, mis en cache jusqu'à `expires_in`.
 * - Paiement : `POST /api/eWallet/v4/qrcode` → `qrId` + `deepLinks.MAXIT` ; notre identifiant de
 *   paiement part en `reference` et revient dans la notification.
 * - Notification : POST sur `X-Callback-Url`, « au moins une fois », éventuellement dans le désordre.
 *   L'algorithme de `X-Sonatel-Signature` n'étant pas documenté, le corps n'est jamais cru tel quel :
 *   la transaction est relue via `GET /api/eWallet/v1/transactions?transactionId=…` (source de vérité
 *   selon Sonatel) et doit être un paiement marchand, sur notre code, avec notre référence.
 */
export class SonatelOrangeMoneyProvider implements PaymentProvider {
  readonly name = 'orange_money' as const;
  private token: { value: string; expiresAt: number } | null = null;
  private readonly baseUrl: string;
  private readonly fetch: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly cfg: SonatelConfig) {
    this.baseUrl = cfg.baseUrl ?? SONATEL_BASE_URL.sandbox;
    this.fetch = cfg.fetch ?? fetch;
    this.now = cfg.now ?? Date.now;
    if (cfg.callbackUrl && !cfg.callbackUrl.startsWith('https://'))
      throw new Error('Orange Money : le callback doit être une URL HTTPS publique');
  }

  private async accessToken(): Promise<string> {
    // marge de 60 s pour ne pas envoyer un jeton qui expire en route
    if (this.token && this.token.expiresAt - 60_000 > this.now()) return this.token.value;
    const res = await this.fetch(`${this.baseUrl}/oauth/v1/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: this.cfg.apiKey,
        client_secret: this.cfg.apiSecret,
      }).toString(),
    });
    if (!res.ok) throw providerError(`orange money token ${res.status}`);
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) throw providerError('orange money token: réponse sans access_token');
    this.token = {
      value: data.access_token,
      expiresAt: this.now() + (data.expires_in ?? 300) * 1000,
    };
    return this.token.value;
  }

  async createCheckout(input: CheckoutInput): Promise<CheckoutSession> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${await this.accessToken()}`,
      'Content-Type': 'application/json',
    };
    if (this.cfg.callbackUrl) headers['X-Callback-Url'] = this.cfg.callbackUrl;
    const res = await this.fetch(`${this.baseUrl}/api/eWallet/v4/qrcode`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        code: this.cfg.merchantCode,
        name: this.cfg.merchantName ?? 'BAZILA',
        amount: { unit: 'XOF', value: input.amountFcfa },
        validity: this.cfg.validitySeconds ?? 900,
        callbackSuccessUrl: input.successUrl,
        callbackCancelUrl: input.errorUrl,
        // renvoyée telle quelle dans la notification : rattache la transaction à ce paiement
        reference: input.paymentId,
        metadata: { orderReference: input.reference },
        // un QR = un paiement : empêche de payer deux fois la même session
        restrictions: { isSingleUse: true },
      }),
    });
    if (!res.ok) throw providerError(`orange money qrcode ${res.status}`);
    const data = (await res.json()) as {
      qrId?: string;
      deepLink?: string;
      deepLinks?: { OM?: string; MAXIT?: string };
    };
    const launchUrl = data.deepLinks?.MAXIT ?? data.deepLinks?.OM ?? data.deepLink;
    if (!data.qrId || !launchUrl) throw providerError('orange money qrcode: réponse incomplète');
    return { providerRef: data.qrId, launchUrl };
  }

  /** Relit une transaction auprès de Sonatel (source de vérité). */
  private async findTransaction(transactionId: string): Promise<SonatelTransaction | null> {
    const url = new URL(`${this.baseUrl}/api/eWallet/v1/transactions`);
    url.searchParams.set('transactionId', transactionId);
    const res = await this.fetch(url.toString(), {
      headers: { Authorization: `Bearer ${await this.accessToken()}` },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw providerError(`orange money transactions ${res.status}`);
    const list = (await res.json()) as SonatelTransaction[];
    return (Array.isArray(list) ? list : []).find((t) => t.transactionId === transactionId) ?? null;
  }

  private authorized(headers: Record<string, string | string[] | undefined>): boolean {
    if (!this.cfg.callbackApiKey) return true;
    const h = headers['authorization'];
    const got = Buffer.from((Array.isArray(h) ? h[0] : h) ?? '');
    const want = Buffer.from(`Basic ${this.cfg.callbackApiKey}`);
    return got.length === want.length && timingSafeEqual(got, want);
  }

  async parseWebhook(
    headers: Record<string, string | string[] | undefined>,
    rawBody: string,
  ): Promise<WebhookEvent | null> {
    if (!this.authorized(headers)) return null;
    let body: { transactionId?: unknown; type?: unknown };
    try {
      body = JSON.parse(rawBody) as typeof body;
    } catch {
      return null;
    }
    if (typeof body.transactionId !== 'string' || body.type !== 'MERCHANT_PAYMENT') return null;
    const tx = await this.findTransaction(body.transactionId);
    if (!tx || tx.type !== 'MERCHANT_PAYMENT' || !tx.reference) return null;
    if (tx.partner?.id && tx.partner.id !== this.cfg.merchantCode) return null;
    const status =
      tx.status === 'SUCCESS'
        ? ('succeeded' as const)
        : tx.status === 'FAILED' || tx.status === 'REJECTED'
          ? ('failed' as const)
          : tx.status === 'CANCELLED'
            ? ('cancelled' as const)
            : null;
    // statut pas encore final côté API : on fait réessayer Sonatel plutôt que de perdre l'événement
    if (!status) throw providerError(`orange money: transaction ${tx.status ?? 'inconnue'}`);
    return {
      paymentId: tx.reference,
      ...(typeof tx.amount?.value === 'number' ? { amountFcfa: tx.amount.value } : {}),
      status,
    };
  }
}
