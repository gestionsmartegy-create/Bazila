import { describe, expect, it } from 'vitest';
import type { SmsProvider } from '../sms/provider.js';
import { OTP_RULES, OtpService } from './otp-service.js';
import { MemoryOtpStore } from './otp-store.js';

function setup(clock = { t: Date.parse('2026-10-02T10:00:00Z') }) {
  const sent: string[] = [];
  const sms: SmsProvider = { send: async (_to, msg) => void sent.push(msg) };
  const svc = new OtpService({
    store: new MemoryOtpStore(),
    sms,
    pepper: 'test-pepper-test-pepper-test-pepper-test',
    webOtpDomain: 'bazila.test',
    exposeCode: true,
    now: () => new Date(clock.t),
  });
  return { svc, sent, clock };
}
const PHONE = '+221771234567';

describe('OtpService', () => {
  it('envoie un SMS au format WebOTP et accepte le bon code', async () => {
    const { svc, sent } = setup();
    const r = await svc.request(PHONE);
    expect(r.ok).toBe(true);
    const code = r.ok ? r.devCode! : '';
    expect(sent[0]).toMatch(new RegExp(`\\n@bazila.test #${code}$`));
    expect(await svc.verify(PHONE, code)).toEqual({ ok: true });
    // un code consommé ne sert qu'une fois
    expect(await svc.verify(PHONE, code)).toEqual({ ok: false, reason: 'expired' });
  });

  it('refuse un mauvais code, décompte les essais puis verrouille au 5e échec', async () => {
    const { svc } = setup();
    await svc.request(PHONE);
    for (let i = 1; i < OTP_RULES.maxAttempts; i++) {
      expect(await svc.verify(PHONE, '000000')).toEqual({
        ok: false,
        reason: 'invalid',
        attemptsLeft: OTP_RULES.maxAttempts - i,
      });
    }
    const last = await svc.verify(PHONE, '000000');
    expect(last.ok).toBe(false);
    expect(!last.ok && last.reason).toBe('locked');
    expect(await svc.verify(PHONE, '000000')).toEqual({ ok: false, reason: 'expired' });
  });

  it('expire après 5 minutes', async () => {
    const { svc, clock } = setup();
    const r = await svc.request(PHONE);
    clock.t += OTP_RULES.ttlMs + 1;
    expect(await svc.verify(PHONE, r.ok ? r.devCode! : '')).toEqual({
      ok: false,
      reason: 'expired',
    });
  });

  it('limite à 3 envois par 15 minutes, puis réautorise', async () => {
    const { svc, clock } = setup();
    for (let i = 0; i < OTP_RULES.maxIssuedPerWindow; i++)
      expect((await svc.request(PHONE)).ok).toBe(true);
    const blocked = await svc.request(PHONE);
    expect(!blocked.ok && blocked.reason).toBe('too_many_requests');
    clock.t += OTP_RULES.windowMs + 1;
    expect((await svc.request(PHONE)).ok).toBe(true);
  });
});
