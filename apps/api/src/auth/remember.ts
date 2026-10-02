import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { SessionStore } from './session-store.js';

export const REMEMBER_COOKIE = 'bz_remember';
const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

/** Nom d'appareil lisible depuis le user agent (liste « Appareils connectés », US-PROF-006). */
export function deviceNameFrom(ua: string | undefined): string {
  if (!ua) return 'Appareil inconnu';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) {
    const m = /;\s*([^;)]+)\s+Build\//.exec(ua);
    return m?.[1] ? `Android · ${m[1].trim()}` : 'Android';
  }
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'PC Windows';
  return 'Navigateur';
}

export async function issueRememberCookie(
  reply: FastifyReply,
  req: FastifyRequest,
  store: SessionStore,
  userId: string,
  days: number,
  secure: boolean,
) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + days * 86_400_000);
  await store.createRemembered({
    userId,
    tokenHash: hashToken(token),
    deviceName: deviceNameFrom(req.headers['user-agent']),
    userAgent: req.headers['user-agent'] ?? null,
    expiresAt,
  });
  reply.setCookie(REMEMBER_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

export async function readRemembered(req: FastifyRequest, store: SessionStore) {
  const token = req.cookies[REMEMBER_COOKIE];
  if (!token) return null;
  const d = await store.findRemembered(hashToken(token));
  if (!d || d.revokedAt || d.expiresAt < new Date()) return null;
  return d;
}

export function clearRememberCookie(reply: FastifyReply, secure: boolean) {
  reply.clearCookie(REMEMBER_COOKIE, { path: '/', httpOnly: true, secure, sameSite: 'lax' });
}
