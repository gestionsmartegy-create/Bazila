import { describe, expect, it, vi } from 'vitest';
import { AfricasTalkingSmsProvider } from './africastalking.js';

const ok = (statusCode: number, status = 'Success') =>
  new Response(
    JSON.stringify({
      SMSMessageData: {
        Message: 'Sent to 1/1',
        Recipients: [{ number: '+221771234567', status, statusCode, messageId: 'ATPid_1' }],
      },
    }),
    { status: 201, headers: { 'Content-Type': 'application/json' } },
  );

describe('AfricasTalkingSmsProvider', () => {
  it('envoie au format attendu (live, expéditeur)', async () => {
    const f = vi.fn().mockResolvedValue(ok(101));
    const sms = new AfricasTalkingSmsProvider({
      username: 'Bazilaapp',
      apiKey: 'k',
      senderId: 'BAZILA',
      fetch: f,
    });
    await sms.send('+221771234567', 'Votre code BAZILA : 123456');
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('https://api.africastalking.com/version1/messaging');
    expect(init.headers).toMatchObject({ apiKey: 'k', Accept: 'application/json' });
    const body = new URLSearchParams(init.body);
    expect(Object.fromEntries(body)).toEqual({
      username: 'Bazilaapp',
      to: '+221771234567',
      message: 'Votre code BAZILA : 123456',
      from: 'BAZILA',
    });
  });

  it('utilise l’hôte sandbox pour l’application « sandbox »', async () => {
    const f = vi.fn().mockResolvedValue(ok(100, 'Processed'));
    await new AfricasTalkingSmsProvider({ username: 'sandbox', apiKey: 'k', fetch: f }).send(
      '+221771234567',
      'x',
    );
    expect(f.mock.calls[0]![0]).toBe('https://api.sandbox.africastalking.com/version1/messaging');
    expect(new URLSearchParams(f.mock.calls[0]![1].body).has('from')).toBe(false);
  });

  it('échoue si le destinataire est refusé ou si la clé est invalide', async () => {
    const refused = vi.fn().mockResolvedValue(ok(405, 'InsufficientBalance'));
    await expect(
      new AfricasTalkingSmsProvider({ username: 'u', apiKey: 'k', fetch: refused }).send(
        '+221771234567',
        'x',
      ),
    ).rejects.toThrow(/InsufficientBalance/);
    const unauth = vi
      .fn()
      .mockResolvedValue(new Response('The supplied authentication is invalid', { status: 401 }));
    await expect(
      new AfricasTalkingSmsProvider({ username: 'u', apiKey: 'k', fetch: unauth }).send(
        '+221771234567',
        'x',
      ),
    ).rejects.toThrow(/401/);
  });
});
