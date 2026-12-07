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
  /** `ignored` : notification authentique mais sans effet (événement de test, autre produit). */
  status: 'succeeded' | 'failed' | 'cancelled' | 'ignored';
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
