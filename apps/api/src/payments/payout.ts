/** Virement sortant vers un numéro mobile (US-PROD-011). Wave Payout au réel, simulateur en dev/staging. */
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
  constructor(
    private readonly apiKey: string,
    private readonly baseUrl = 'https://api.wave.com',
  ) {}
  async send(input: { withdrawalId: string; amountFcfa: number; phone: string }) {
    const res = await fetch(`${this.baseUrl}/v1/payout`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': input.withdrawalId,
      },
      body: JSON.stringify({
        currency: 'XOF',
        receive_amount: String(input.amountFcfa),
        mobile: input.phone,
        client_reference: input.withdrawalId,
      }),
    });
    if (!res.ok)
      throw Object.assign(new Error(`wave payout ${res.status}`), {
        statusCode: 502,
        code: 'payout_provider',
      });
    const data = (await res.json()) as { id: string; status: string };
    return {
      providerRef: data.id,
      status:
        data.status === 'succeeded'
          ? ('done' as const)
          : data.status === 'failed'
            ? ('failed' as const)
            : ('pending' as const),
    };
  }
}
