import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { WaveProvider, waveHeaders } from './wave.js';

const NOW = 1_700_000_000_000;
const sign = (secret: string, t: string, body: string) =>
  createHmac('sha256', secret)
    .update(t + body)
    .digest('hex');
const event = (type: string, data: object) => JSON.stringify({ id: 'AE_1', type, data });

describe('WaveProvider', () => {
  const w = new WaveProvider({ apiKey: 'key', webhookSecret: 'whs', now: () => NOW });
  const t = String(NOW / 1000);

  it('paiement réussi : signature, montant, référence de session', () => {
    const body = event('checkout.session.completed', {
      id: 'cos-1',
      amount: '2900',
      currency: 'XOF',
      payment_status: 'succeeded',
      checkout_status: 'complete',
    });
    expect(w.parseWebhook({ 'wave-signature': `t=${t},v1=${sign('whs', t, body)}` }, body)).toEqual(
      {
        providerRef: 'cos-1',
        amountFcfa: 2900,
        status: 'succeeded',
      },
    );
  });

  it('rotation : une des signatures v1 suffit', () => {
    const body = event('checkout.session.payment_failed', {
      id: 'cos-2',
      payment_status: 'cancelled',
    });
    const h = `t=${t},v1=${'0'.repeat(64)},v1=${sign('whs', t, body)}`;
    expect(w.parseWebhook({ 'wave-signature': h }, body)).toEqual({
      providerRef: 'cos-2',
      status: 'failed',
    });
  });

  it('refuse une signature fausse, absente ou trop ancienne', () => {
    const body = event('checkout.session.completed', { id: 'cos-1', payment_status: 'succeeded' });
    expect(w.parseWebhook({ 'wave-signature': `t=${t},v1=${'0'.repeat(64)}` }, body)).toBeNull();
    expect(w.parseWebhook({}, body)).toBeNull();
    const old = String(NOW / 1000 - 600);
    expect(
      w.parseWebhook({ 'wave-signature': `t=${old},v1=${sign('whs', old, body)}` }, body),
    ).toBeNull();
  });

  it('secret partagé (Authorization: Bearer)', () => {
    const body = event('checkout.session.completed', { id: 'cos-3', payment_status: 'succeeded' });
    expect(w.parseWebhook({ authorization: 'Bearer whs' }, body)?.status).toBe('succeeded');
    expect(w.parseWebhook({ authorization: 'Bearer autre' }, body)).toBeNull();
  });

  it('événement de test ou d’un autre produit : accusé sans effet', () => {
    const body = event('test.test_event', {});
    expect(w.parseWebhook({ 'wave-signature': `t=${t},v1=${sign('whs', t, body)}` }, body)).toEqual(
      {
        status: 'ignored',
      },
    );
  });

  it('crée la session avec signature de requête si configurée', async () => {
    let sent: { url: string; init: RequestInit } | undefined;
    const p = new WaveProvider({
      apiKey: 'key',
      webhookSecret: 'whs',
      signingSecret: 'aks',
      now: () => NOW,
      fetch: (async (url: string, init: RequestInit) => {
        sent = { url, init };
        return new Response(
          JSON.stringify({ id: 'cos-9', wave_launch_url: 'https://pay.wave.com/c/cos-9' }),
          {
            status: 200,
          },
        );
      }) as unknown as typeof fetch,
    });
    const s = await p.createCheckout({
      paymentId: 'p1',
      reference: 'BZ-1',
      amountFcfa: 2900,
      successUrl: 'https://x/ok',
      errorUrl: 'https://x/ko',
    });
    expect(s).toEqual({ providerRef: 'cos-9', launchUrl: 'https://pay.wave.com/c/cos-9' });
    expect(sent!.url).toBe('https://api.wave.com/v1/checkout/sessions');
    const body = String(sent!.init.body);
    expect(JSON.parse(body)).toMatchObject({
      amount: '2900',
      currency: 'XOF',
      client_reference: 'BZ-1',
    });
    const h = sent!.init.headers as Record<string, string>;
    expect(h.Authorization).toBe('Bearer key');
    expect(h['Wave-Signature']).toBe(`t=${t},v1=${sign('aks', t, body)}`);
  });

  it('sans secret de signature, pas d’en-tête Wave-Signature', () => {
    expect(waveHeaders({ apiKey: 'k' }, '{}')['Wave-Signature']).toBeUndefined();
  });
});
