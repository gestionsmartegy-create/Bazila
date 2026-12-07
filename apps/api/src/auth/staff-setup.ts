import { randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { StaffCredential } from './staff-credentials.js';

/**
 * API-WEB-017 · Lien d'activation de l'accès email d'un collaborateur : le Super Admin le génère
 * depuis l'administration (invitation ou mot de passe oublié), le collaborateur y choisit son mot de
 * passe. Le lien expire après 72 h et ne sert qu'une fois : il porte la date du dernier changement de
 * mot de passe, qui change dès qu'il est utilisé (ou qu'un nouveau lien est émis).
 */
const AUD = 'bazila:staff-setup';
export const SETUP_LINK_TTL_HOURS = 72;

export const signSetupToken = (cred: StaffCredential, secret: string) =>
  new SignJWT({ v: cred.passwordUpdatedAt.getTime() })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(cred.userId)
    .setAudience(AUD)
    .setIssuedAt()
    .setExpirationTime(`${SETUP_LINK_TTL_HOURS}h`)
    .sign(new TextEncoder().encode(secret));

export async function readSetupToken(token: string, secret: string) {
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { audience: AUD });
    if (typeof payload.sub !== 'string' || typeof payload['v'] !== 'number') return null;
    return { userId: payload.sub, version: payload['v'] as number };
  } catch {
    return null;
  }
}

/** Mot de passe aléatoire jamais communiqué : l'accès reste fermé tant que le lien n'est pas utilisé. */
export const unusablePassword = () => randomBytes(32).toString('base64url');

export const setupUrl = (adminUrl: string | null, token: string) =>
  `${(adminUrl ?? '').replace(/\/$/, '')}/?activation=${encodeURIComponent(token)}`;
