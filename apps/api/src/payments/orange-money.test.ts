import { describe, expect, it } from 'vitest';
import { SonatelOrangeMoneyProvider, type SonatelConfig } from './orange-money.js';

const input = {
  paymentId: 'pay_1',
  reference: 'BZ-0042',
  amountFcfa: 7500,
  successUrl: 'https://app.bazila.sn/orders/o1/payment?result=success',
  errorUrl: 'https://app.bazila.sn/orders/o1/payment?result=error',
};

type Tx = Record<string, unknown>;
/** Faux Sonatel : jeton, création de QR, recherche de transactions. */
function fakeSonatel(
  opts: { tokenStatus?: number; qrBody?: unknown; transactions?: Tx[]; txStatus?: number } = {},
) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    if (url.endsWith('/oauth/v1/token'))
      return new Response(
        JSON.stringify({ access_token: 'tok_1', token_type: 'bearer', expires_in: 899 }),
        { status: opts.tokenStatus ?? 200 },
      );
    if (url.includes('/api/eWallet/v1/transactions')) {
      const id = new URL(url).searchParams.get('transactionId');
      return new Response(
        JSON.stringify((opts.transactions ?? []).filter((t) => t.transactionId === id)),
        { status: opts.txStatus ?? 200 },
      );
    }
    return new Response(
      JSON.stringify(
        opts.qrBody ?? {
          qrId: 'qr_abc',
          deepLink: 'https://sugu.orange-sonatel.com/mp/qr_abc',
          deepLinks: {
            OM: 'https://sugu.orange-sonatel.com/mp/qr_abc',
            MAXIT: 'https://sugu.orange-sonatel.com/mp/qr_abc',
          },
          qrCode: 'iVBORw0KGgo=',
        },
      ),
      { status: 200 },
    );
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

const tx = (over: Tx = {}): Tx => ({
  transactionId: 'MP261124.1029.C58502',
  reference: 'pay_1',
  type: 'MERCHANT_PAYMENT',
  status: 'SUCCESS',
  amount: { value: 7500, unit: 'XOF' },
  partner: { idType: 'CODE', id: '581234' },
  ...over,
});
const callback = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    amount: { value: 7500, unit: 'XOF' },
    partner: { idType: 'CODE', id: '581234' },
    customer: { idType: 'MSISDN', id: '771234567' },
    reference: 'pay_1',
    type: 'MERCHANT_PAYMENT',
    channel: 'API',
    transactionId: 'MP261124.1029.C58502',
    paymentMethod: 'QRCODE',
    status: 'SUCCESS',
    ...over,
  });
const make = (fetchImpl: typeof fetch, over: Partial<SonatelConfig> = {}) =>
  new SonatelOrangeMoneyProvider({
    apiKey: 'key',
    apiSecret: 'secret',
    merchantCode: '581234',
    baseUrl: 'https://sonatel.test',
    fetch: fetchImpl,
    ...over,
  });

describe('SonatelOrangeMoneyProvider · paiement (US-ACH-013)', () => {
  it('obtient un jeton puis crée un QR à usage unique, référencé par notre identifiant de paiement', async () => {
    const { calls, fetchImpl } = fakeSonatel();
    const p = make(fetchImpl, {
      callbackUrl: 'https://api.bazila.sn/v1/payments/orange-money/webhook',
    });
    expect(await p.createCheckout(input)).toEqual({
      providerRef: 'qr_abc',
      launchUrl: 'https://sugu.orange-sonatel.com/mp/qr_abc',
    });
    expect(calls[0]!.url).toBe('https://sonatel.test/oauth/v1/token');
    expect(Object.fromEntries(new URLSearchParams(String(calls[0]!.init.body)))).toEqual({
      grant_type: 'client_credentials',
      client_id: 'key',
      client_secret: 'secret',
    });
    expect(calls[1]!.url).toBe('https://sonatel.test/api/eWallet/v4/qrcode');
    const h = calls[1]!.init.headers as Record<string, string>;
    expect(h.Authorization).toBe('Bearer tok_1');
    expect(h['X-Callback-Url']).toBe('https://api.bazila.sn/v1/payments/orange-money/webhook');
    expect(JSON.parse(String(calls[1]!.init.body))).toMatchObject({
      code: '581234',
      name: 'BAZILA',
      amount: { unit: 'XOF', value: 7500 },
      reference: 'pay_1',
      metadata: { orderReference: 'BZ-0042' },
      restrictions: { isSingleUse: true },
    });
  });

  it("n'envoie pas de X-Callback-Url sans URL HTTPS, et refuse une URL HTTP", () => {
    expect(() => make(fakeSonatel().fetchImpl, { callbackUrl: 'http://localhost:3001/x' })).toThrow(
      /HTTPS/,
    );
  });

  it('réutilise le jeton tant qu’il est valide, le renouvelle à l’approche de l’expiration', async () => {
    const { calls, fetchImpl } = fakeSonatel();
    let t = 0;
    const p = make(fetchImpl, { now: () => t });
    await p.createCheckout(input);
    t = 600_000;
    await p.createCheckout(input);
    t = 850_000; // à moins de 60 s de l'expiration (899 s)
    await p.createCheckout(input);
    expect(calls.filter((c) => c.url.endsWith('/oauth/v1/token'))).toHaveLength(2);
  });

  it('remonte une erreur 502 payment_provider si Sonatel refuse ou répond sans lien', async () => {
    await expect(
      make(fakeSonatel({ tokenStatus: 401 }).fetchImpl).createCheckout(input),
    ).rejects.toMatchObject({ statusCode: 502, code: 'payment_provider' });
    await expect(
      make(fakeSonatel({ qrBody: { qrId: 'x' } }).fetchImpl).createCheckout(input),
    ).rejects.toMatchObject({ statusCode: 502 });
  });
});

describe('SonatelOrangeMoneyProvider · notification', () => {
  it('confirme un paiement relu chez Sonatel : succès, notre référence, montant encaissé', async () => {
    const { calls, fetchImpl } = fakeSonatel({ transactions: [tx()] });
    expect(await make(fetchImpl).parseWebhook({}, callback())).toEqual({
      paymentId: 'pay_1',
      amountFcfa: 7500,
      status: 'succeeded',
    });
    const lookup = calls.find((c) => c.url.includes('/transactions'))!;
    expect(new URL(lookup.url).searchParams.get('transactionId')).toBe('MP261124.1029.C58502');
  });

  it('se fie à Sonatel et non au corps : un faux SUCCESS sur une transaction échouée reste un échec', async () => {
    const p = make(fakeSonatel({ transactions: [tx({ status: 'FAILED' })] }).fetchImpl);
    expect(await p.parseWebhook({}, callback({ status: 'SUCCESS' }))).toMatchObject({
      status: 'failed',
    });
  });

  it('ignore une transaction inconnue, d’un autre marchand ou d’un autre type, et un corps invalide', async () => {
    expect(await make(fakeSonatel().fetchImpl).parseWebhook({}, callback())).toBeNull();
    const other = make(
      fakeSonatel({ transactions: [tx({ partner: { id: '999999' } })] }).fetchImpl,
    );
    expect(await other.parseWebhook({}, callback())).toBeNull();
    const cashin = make(fakeSonatel({ transactions: [tx({ type: 'CASHIN' })] }).fetchImpl);
    expect(await cashin.parseWebhook({}, callback())).toBeNull();
    expect(await make(fakeSonatel().fetchImpl).parseWebhook({}, 'pas du json')).toBeNull();
    expect(
      await make(fakeSonatel().fetchImpl).parseWebhook({}, callback({ type: 'CASHIN' })),
    ).toBeNull();
  });

  it('fait réessayer Sonatel si la transaction n’est pas encore finale ou si l’API est indisponible', async () => {
    const pending = make(fakeSonatel({ transactions: [tx({ status: 'PENDING' })] }).fetchImpl);
    await expect(pending.parseWebhook({}, callback())).rejects.toThrow();
    const down = make(fakeSonatel({ transactions: [tx()], txStatus: 503 }).fetchImpl);
    await expect(down.parseWebhook({}, callback())).rejects.toThrow();
  });

  it('exige Authorization: Basic {clé} quand un secret de callback est configuré', async () => {
    const p = make(fakeSonatel({ transactions: [tx()] }).fetchImpl, {
      callbackApiKey: 'un-secret-partage-assez-long',
    });
    expect(await p.parseWebhook({}, callback())).toBeNull();
    expect(await p.parseWebhook({ authorization: 'Basic mauvais' }, callback())).toBeNull();
    expect(
      await p.parseWebhook({ authorization: 'Basic un-secret-partage-assez-long' }, callback()),
    ).toMatchObject({ status: 'succeeded' });
  });
});
