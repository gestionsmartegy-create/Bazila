/** Virement sortant vers un numéro mobile (US-PROD-011). Wave Payout au réel, simulateur en dev/staging. */
import { WAVE_BASE_URL, waveHeaders } from './wave.js';
export interface PayoutProvider {
  readonly name: 'wave' | 'mock';
  send(input: {
    withdrawalId: string;
    amountFcfa: number;
    phone: string;
  }): Promise<{ providerRef: string; status: 'done' | 'pending' | 'failed' }>;
}
export class MockPayoutProvider implements PayoutProvider {
  readonly name = 'mock' as const;
  async send(input: { withdrawalId: string; amountFcfa: number; phone: string }) {
    return { providerRef: `mockpayout_${input.withdrawalId}`, status: 'done' as const };
  }
}
export class WavePayoutProvider implements PayoutProvider {
  readonly name = 'wave' as const;
  constructor(private readonly cfg: { apiKey: string; signingSecret?: string; baseUrl?: string }) {}
  async send(input: { withdrawalId: string; amountFcfa: number; phone: string }) {
    const body = JSON.stringify({
      currency: 'XOF',
      receive_amount: String(input.amountFcfa),
      mobile: input.phone,
      client_reference: input.withdrawalId,
      payment_reason: 'Retrait BAZILA',
    });
    // Idempotency-Key obligatoire : même clé + même corps = nouvel essai sans double virement
    const res = await fetch(`${this.cfg.baseUrl ?? WAVE_BASE_URL}/v1/payout`, {
      method: 'POST',
      headers: waveHeaders(this.cfg, body, { 'Idempotency-Key': input.withdrawalId }),
      body,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok)
      throw Object.assign(new Error(`wave payout ${res.status}`), {
        statusCode: 502,
        code: 'payout_provider',
      });
    const data = (await res.json()) as { id: string; status: string; payout_error?: unknown };
    return {
      providerRef: data.id,
      status:
        data.status === 'succeeded'
          ? ('done' as const)
          : data.status === 'failed' || data.payout_error
            ? ('failed' as const)
            : ('pending' as const),
    };
  }
}
