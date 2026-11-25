import { createHmac, timingSafeEqual } from 'node:crypto';

export interface CheckoutInput {
  paymentId: string;
  reference: string;
  amountFcfa: number;
  successUrl: string;
  errorUrl: string;
}
export interface CheckoutSession {
  providerRef: string;
  launchUrl: string;
}
export interface WebhookEvent {
  /** Identifiant de session chez l'encaisseur (Wave). */
  providerRef?: string;
  /** Notre identifiant de paiement, renvoyé par l'encaisseur (Orange Money : `reference`). */
  paymentId?: string;
  /** Montant réellement encaissé, s'il est connu : il doit égaler celui du paiement. */
  amountFcfa?: number;
  status: 'succeeded' | 'failed' | 'cancelled';
}

/**
 * Abstraction des encaisseurs (ADR 002) : Wave Business au réel, simulateur en dev/staging,
 * Orange Money (US-ACH-013) puis Free Money derrière le même contrat.
 */
export interface PaymentProvider {
  readonly name: 'wave' | 'orange_money' | 'mock';
  createCheckout(input: CheckoutInput): Promise<CheckoutSession>;
  /**
   * Authentifie la notification et en extrait l'événement ; `null` si elle n'est pas authentique
   * ou ne concerne pas un paiement final. Une exception signale une erreur passagère (à réessayer).
   */
  parseWebhook(
    headers: Record<string, string | string[] | undefined>,
    rawBody: string,
  ): WebhookEvent | null | Promise<WebhookEvent | null>;
}

/** Moyens payés en ligne, chacun servi par son propre encaisseur. */
export type OnlineMethod = 'wave' | 'orange_money' | 'free_money';
/** Encaisseur par moyen : un moyen sans encaisseur est refusé (`method_unavailable`). Wave est toujours présent. */
export type PaymentProviders = { wave: PaymentProvider } & Partial<
  Record<Exclude<OnlineMethod, 'wave'>, PaymentProvider>
>;
export const isOnlineMethod = (m: string): m is OnlineMethod =>
  m === 'wave' || m === 'orange_money' || m === 'free_money';

/** Simulateur : l'URL de lancement ouvre un écran « portefeuille » de la PWA qui confirme ou refuse. */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock' as const;
  constructor(private readonly pwaUrl: string) {}
  async createCheckout(input: CheckoutInput): Promise<CheckoutSession> {
    return {
      providerRef: `mock_${input.paymentId}`,
      launchUrl: `${this.pwaUrl}/pay/mock/${input.paymentId}`,
    };
  }
  parseWebhook(): WebhookEvent | null {
    return null; // le simulateur confirme via une route dédiée, pas par webhook
  }
}

/**
 * Wave Business Checkout API. Montant XOF entier, `client_reference` = référence de commande ;
 * webhook signé HMAC-SHA256 (en-tête `Wave-Signature`: t=…,v1=…).
 */
export class WaveProvider implements PaymentProvider {
  readonly name = 'wave' as const;
  constructor(
    private readonly apiKey: string,
    private readonly webhookSecret: string,
    private readonly baseUrl = 'https://api.wave.com',
  ) {}
  async createCheckout(input: CheckoutInput): Promise<CheckoutSession> {
    const res = await fetch(`${this.baseUrl}/v1/checkout/sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': input.paymentId,
      },
      body: JSON.stringify({
        amount: String(input.amountFcfa),
        currency: 'XOF',
        client_reference: input.reference,
        success_url: input.successUrl,
        error_url: input.errorUrl,
      }),
    });
    if (!res.ok)
      throw Object.assign(new Error(`wave checkout ${res.status}`), {
        statusCode: 502,
        code: 'payment_provider',
      });
    const data = (await res.json()) as { id: string; wave_launch_url: string };
    return { providerRef: data.id, launchUrl: data.wave_launch_url };
  }
  parseWebhook(
    headers: Record<string, string | string[] | undefined>,
    rawBody: string,
  ): WebhookEvent | null {
    const sig = headers['wave-signature'];
    const header = Array.isArray(sig) ? sig[0] : sig;
    if (!header) return null;
    const parts = Object.fromEntries(
      header.split(',').map((kv) => kv.split('=') as [string, string]),
    );
    const t = parts['t'];
    const v1 = parts['v1'];
    if (!t || !v1) return null;
    const expected = createHmac('sha256', this.webhookSecret)
      .update(`${t}${rawBody}`)
      .digest('hex');
    if (expected.length !== v1.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(v1)))
      return null;
    const body = JSON.parse(rawBody) as {
      type: string;
      data: { id: string; payment_status?: string };
    };
    const ref = body.data?.id;
    if (!ref) return null;
    if (body.type === 'checkout.session.completed' || body.data.payment_status === 'succeeded')
      return { providerRef: ref, status: 'succeeded' };
    if (body.type === 'checkout.session.payment_failed')
      return { providerRef: ref, status: 'failed' };
    return { providerRef: ref, status: 'cancelled' };
  }
}
