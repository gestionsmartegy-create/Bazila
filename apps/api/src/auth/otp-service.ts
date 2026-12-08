import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import type { EmailProvider, SmsProvider } from '../sms/provider.js';
import { otpMessage } from '../sms/provider.js';
import type { OtpStore } from './otp-store.js';

/** Règles issues de US-ONB-004 : code 6 chiffres, 5 min, 5 essais, 3 renvois par 15 min. */
export const OTP_RULES = {
  length: 6,
  ttlMs: 5 * 60_000,
  maxAttempts: 5,
  maxIssuedPerWindow: 3,
  windowMs: 15 * 60_000,
  resendDelayMs: 60_000,
} as const;

export type RequestResult =
  | { ok: true; expiresInSec: number; resendInSec: number; devCode?: string }
  | { ok: false; reason: 'too_many_requests'; retryInSec: number };

export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: 'invalid'; attemptsLeft: number }
  | { ok: false; reason: 'expired' }
  | { ok: false; reason: 'locked'; retryInSec: number };

export interface OtpServiceOptions {
  store: OtpStore;
  sms: SmsProvider;
  email?: EmailProvider;
  pepper: string;
  /** Hôte de la PWA pour la ligne WebOTP du SMS. */
  webOtpDomain: string;
  exposeCode?: boolean;
  /**
   * Numéro de revue des stores (Apple, Google) : code fixe, aucun SMS envoyé, pas de limite de
   * renvoi. Les réviseurs ne peuvent pas recevoir de SMS sénégalais.
   */
  review?: { phone: string; code: string } | null;
  now?: () => Date;
}

export class OtpService {
  private readonly now: () => Date;
  constructor(private readonly o: OtpServiceOptions) {
    this.now = o.now ?? (() => new Date());
  }

  private hash(phone: string, code: string) {
    return createHmac('sha256', this.o.pepper).update(`${phone}:${code}`).digest('hex');
  }

  async request(phone: string, via?: { email: string }): Promise<RequestResult> {
    const now = this.now();
    const review = this.o.review?.phone === phone ? this.o.review : null;
    const issued = review
      ? 0
      : await this.o.store.countIssuedSince(phone, new Date(now.getTime() - OTP_RULES.windowMs));
    if (issued >= OTP_RULES.maxIssuedPerWindow) {
      return {
        ok: false,
        reason: 'too_many_requests',
        retryInSec: Math.ceil(OTP_RULES.windowMs / 1000),
      };
    }
    await this.o.store.invalidateAll(phone, now);
    const code =
      review?.code ??
      randomInt(0, 10 ** OTP_RULES.length)
        .toString()
        .padStart(OTP_RULES.length, '0');
    await this.o.store.create({
      phone,
      codeHash: this.hash(phone, code),
      attempts: 0,
      expiresAt: new Date(now.getTime() + OTP_RULES.ttlMs),
      consumedAt: null,
      createdAt: now,
    });
    if (review) {
      // Pas de SMS : le réviseur saisit le code fixe communiqué dans la fiche du store
    } else if (via?.email && this.o.email)
      await this.o.email.send(
        via.email,
        'Votre code BAZILA',
        otpMessage(code, this.o.webOtpDomain, OTP_RULES.ttlMs / 60_000),
      );
    else
      await this.o.sms.send(phone, otpMessage(code, this.o.webOtpDomain, OTP_RULES.ttlMs / 60_000));
    return {
      ok: true,
      expiresInSec: OTP_RULES.ttlMs / 1000,
      resendInSec: OTP_RULES.resendDelayMs / 1000,
      ...(this.o.exposeCode ? { devCode: code } : {}),
    };
  }

  async verify(phone: string, code: string): Promise<VerifyResult> {
    const now = this.now();
    const active = await this.o.store.findActive(phone, now);
    if (!active) return { ok: false, reason: 'expired' };

    const expected = Buffer.from(active.codeHash, 'hex');
    const given = Buffer.from(this.hash(phone, code), 'hex');
    const match = expected.length === given.length && timingSafeEqual(expected, given);
    if (match) {
      await this.o.store.consume(active.id, now);
      return { ok: true };
    }
    const attempts = await this.o.store.incrementAttempts(active.id);
    if (attempts >= OTP_RULES.maxAttempts) {
      await this.o.store.invalidateAll(phone, now);
      return { ok: false, reason: 'locked', retryInSec: Math.ceil(OTP_RULES.windowMs / 1000) };
    }
    return { ok: false, reason: 'invalid', attemptsLeft: OTP_RULES.maxAttempts - attempts };
  }
}
