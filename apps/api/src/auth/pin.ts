import { hash, verify } from '@node-rs/argon2';
import type { LockRecord, SessionStore } from './session-store.js';

/** US-AUTH-002 / US-AUTH-005 : 5 échecs → 15 min de blocage. */
export const PIN_RULES = { maxAttempts: 5, lockMs: 15 * 60_000, pattern: /^\d{6}$/ } as const;

const ARGON = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export const hashPin = (pin: string) => hash(pin, ARGON);
export const verifyPin = (pinHash: string, pin: string) => verify(pinHash, pin).catch(() => false);

/** Refuse les PIN triviaux : 6 chiffres identiques ou suite montante/descendante. */
export function isWeakPin(pin: string): boolean {
  if (/^(\d)\1{5}$/.test(pin)) return true;
  const asc = '0123456789',
    desc = '9876543210';
  return asc.includes(pin) || desc.includes(pin);
}

export type LockState =
  { locked: false; attemptsLeft: number } | { locked: true; retryInSec: number };

export async function lockState(
  store: SessionStore,
  phone: string,
  now = new Date(),
): Promise<LockState> {
  const l = await store.getLock(phone);
  if (l?.lockedUntil && l.lockedUntil > now)
    return {
      locked: true,
      retryInSec: Math.ceil((l.lockedUntil.getTime() - now.getTime()) / 1000),
    };
  return {
    locked: false,
    attemptsLeft:
      PIN_RULES.maxAttempts - (l?.lockedUntil && l.lockedUntil <= now ? 0 : (l?.failedCount ?? 0)),
  };
}

export async function recordFailure(
  store: SessionStore,
  phone: string,
  now = new Date(),
): Promise<LockState> {
  const prev = await store.getLock(phone);
  const expired = prev?.lockedUntil && prev.lockedUntil <= now;
  const failed = (expired ? 0 : (prev?.failedCount ?? 0)) + 1;
  const next: LockRecord =
    failed >= PIN_RULES.maxAttempts
      ? { phone, failedCount: 0, lockedUntil: new Date(now.getTime() + PIN_RULES.lockMs) }
      : { phone, failedCount: failed, lockedUntil: null };
  await store.setLock(next);
  return next.lockedUntil
    ? { locked: true, retryInSec: Math.ceil(PIN_RULES.lockMs / 1000) }
    : { locked: false, attemptsLeft: PIN_RULES.maxAttempts - failed };
}

export const clearFailures = (store: SessionStore, phone: string) =>
  store.setLock({ phone, failedCount: 0, lockedUntil: null });
