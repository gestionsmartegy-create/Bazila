import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { RememberedDevice, SessionStore } from './session-store.js';

/** Cookie d'appareil : identifie le téléphone (1 an) ; les comptes mémorisés y sont rattachés (US-AUTH-007). */
export const DEVICE_COOKIE = 'bz_device';
/**
 * Application native (API-MOB-001) : dans la WebView, le cookie est tiers et iOS le bloque. L'app
 * génère son propre jeton d'appareil, le garde en stockage sécurisé et l'envoie dans cet en-tête.
 */
export const DEVICE_HEADER = 'x-bazila-device';
const HEADER_TOKEN = /^[A-Za-z0-9_-]{43,128}$/;
const DEVICE_DAYS = 365;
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

/** Jeton brut de l'appareil : le cookie s'il existe, sinon l'en-tête de l'app native s'il est valide. */
function deviceToken(req: FastifyRequest): string | null {
  const cookie = req.cookies[DEVICE_COOKIE];
  if (cookie) return cookie;
  const header = req.headers[DEVICE_HEADER];
  return typeof header === 'string' && HEADER_TOKEN.test(header) ? header : null;
}

/** Lit l'identifiant d'appareil, ou en crée un (cookie posé sur la réponse). */
export function ensureDevice(req: FastifyRequest, reply: FastifyReply, secure: boolean): string {
  const existing = deviceToken(req);
  if (existing) return hashToken(existing);
  const token = randomBytes(32).toString('base64url');
  reply.setCookie(DEVICE_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    expires: new Date(Date.now() + DEVICE_DAYS * 86_400_000),
  });
  return hashToken(token);
}

export function deviceIdOf(req: FastifyRequest): string | null {
  const t = deviceToken(req);
  return t ? hashToken(t) : null;
}

/** Mémorise un compte sur l'appareil (ou prolonge s'il l'est déjà). */
export async function rememberAccount(
  req: FastifyRequest,
  reply: FastifyReply,
  store: SessionStore,
  userId: string,
  days: number,
  secure: boolean,
) {
  const deviceId = ensureDevice(req, reply, secure);
  const now = new Date();
  const existing = (await store.findByDevice(deviceId, now)).find((d) => d.userId === userId);
  if (existing) {
    await store.touchRemembered(existing.id, now);
    return existing;
  }
  return store.createRemembered({
    userId,
    deviceId,
    deviceName: deviceNameFrom(req.headers['user-agent']),
    userAgent: req.headers['user-agent'] ?? null,
    expiresAt: new Date(now.getTime() + days * 86_400_000),
  });
}

/** Comptes mémorisés sur cet appareil, le plus récemment utilisé en premier. */
export async function rememberedAccounts(
  req: FastifyRequest,
  store: SessionStore,
): Promise<RememberedDevice[]> {
  const deviceId = deviceIdOf(req);
  return deviceId ? store.findByDevice(deviceId, new Date()) : [];
}
