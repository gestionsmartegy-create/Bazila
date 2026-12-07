import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

/**
 * API-WEB-017 · Codes à usage unique (TOTP, RFC 6238) pour la connexion de l'équipe :
 * HMAC-SHA1, pas de 30 s, 6 chiffres — compatible Google Authenticator, Authy, 1Password…
 */
export const TOTP = { stepSec: 30, digits: 6, window: 1 } as const;

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0,
    value = 0,
    out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0,
    value = 0;
  const out: number[] = [];
  for (const c of clean) {
    value = (value << 5) | B32.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** Nouveau secret de 160 bits, encodé en base32 (longueur recommandée par la RFC 4226). */
export const newTotpSecret = () => base32Encode(randomBytes(20));

export const totpStep = (now = Date.now()) => Math.floor(now / 1000 / TOTP.stepSec);

export function hotp(secret: string, counter: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const offset = h[h.length - 1]! & 0xf;
  const bin = (h.readUInt32BE(offset) & 0x7fffffff) % 10 ** TOTP.digits;
  return String(bin).padStart(TOTP.digits, '0');
}

/**
 * Vérifie un code et renvoie le pas accepté, ou null. Tolère ±1 pas (décalage d'horloge) et refuse
 * tout pas déjà utilisé (`lastStep`), pour qu'un code intercepté ne serve pas deux fois.
 */
export function verifyTotp(
  secret: string,
  code: string,
  lastStep: number | null,
  now = Date.now(),
): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = totpStep(now);
  for (let d = -TOTP.window; d <= TOTP.window; d++) {
    const step = current + d;
    if (lastStep !== null && step <= lastStep) continue;
    const expected = Buffer.from(hotp(secret, step));
    if (timingSafeEqual(expected, Buffer.from(code))) return step;
  }
  return null;
}

/** URI `otpauth://` lue par les applications d'authentification (affichée en QR code). */
export function otpauthUrl(secret: string, account: string, issuer = 'BAZILA Control Room') {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP.digits),
    period: String(TOTP.stepSec),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

// ---- Chiffrement des secrets TOTP au repos (AES-256-GCM, clé dérivée du secret de l'API).

const keyFrom = (masterSecret: string) =>
  Buffer.from(hkdfSync('sha256', masterSecret, 'bazila', 'bazila:staff-totp:v1', 32));

export function encryptSecret(plain: string, masterSecret: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', keyFrom(masterSecret), iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [
    'v1',
    iv.toString('base64'),
    c.getAuthTag().toString('base64'),
    ct.toString('base64'),
  ].join(':');
}

export function decryptSecret(enc: string, masterSecret: string): string {
  const [v, iv, tag, ct] = enc.split(':');
  if (v !== 'v1' || !iv || !tag || !ct) throw new Error('secret TOTP illisible');
  const d = createDecipheriv('aes-256-gcm', keyFrom(masterSecret), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8');
}

// ---- Codes de secours : 10 codes « XXXXX-XXXXX » (50 bits chacun), à usage unique.

const RC_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O ni 1/I

export function newRecoveryCodes(count = 10): string[] {
  return Array.from({ length: count }, () => {
    const b = randomBytes(10);
    const chars = [...b].map((x) => RC_ALPHABET[x & 31]).join('');
    return `${chars.slice(0, 5)}-${chars.slice(5)}`;
  });
}

export const normalizeRecoveryCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Codes à haute entropie : une empreinte SHA-256 suffit (pas besoin d'un hachage lent). */
export const hashRecoveryCode = (code: string) =>
  createHash('sha256').update(normalizeRecoveryCode(code)).digest('hex');
