import type { PaymentMethod } from '@bazila/shared';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { api } from './api.js';
import { isNative } from './platform.js';
import { getAccessToken } from './session.js';
import type { UserDto } from './users-api.js';

export interface RememberedAccount {
  userId: string;
  firstName: string | null;
  lastName: string | null;
  maskedPhone: string;
  roles: string[];
  avatarUrl: string | null;
  hasPin: boolean;
  hasPasskey: boolean;
}
export interface SessionResponse {
  accessToken: string;
  userId: string;
}
export interface AccountLookup {
  exists: boolean;
  hasPin: boolean;
  hasEmail: boolean;
  maskedEmail: string | null;
  knownDevice: boolean;
  lastDevice: { name: string | null; lastUsedAt: string } | null;
}
export interface FranchiseRequest {
  id: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

const bearer = (t: string | null) => (t ? { Authorization: `Bearer ${t}` } : {});

/** US-AUTH-001 / 007 · Comptes mémorisés sur cet appareil, le plus récent en premier. */
export const getRememberedAccounts = () =>
  api<{ accounts: RememberedAccount[] }>('/v1/auth/session', { timeoutMs: 5_000 }).then(
    (r) => r.accounts,
  );
/** Oublie un compte, ou tous les comptes de l'appareil sans userId. */
export const forgetAccount = (userId?: string) =>
  api<null>('/v1/auth/forget', userId ? { json: { userId } } : { method: 'POST' });

/** US-AUTH-004 · Numéro connu ? Dernière connexion connue. */
export const lookupAccount = (phone: string) =>
  api<AccountLookup>('/v1/auth/account-lookup', { json: { phone } });

/** US-AUTH-002 */
export const setPin = (onboardingToken: string, pin: string) =>
  api<SessionResponse>('/v1/auth/pin/set', { json: { pin }, headers: bearer(onboardingToken) });
export const loginWithPin = (pin: string, target?: { phone?: string; userId?: string }) =>
  api<SessionResponse>('/v1/auth/pin/login', {
    json: {
      pin,
      ...(target?.phone ? { phone: target.phone } : {}),
      ...(target?.userId ? { userId: target.userId } : {}),
    },
  });

/** US-AUTH-003 · Enrôlement d'une passkey (l'invite Face ID / empreinte est celle du système). */
export async function registerPasskey(): Promise<void> {
  const { options, challengeToken } = await api<{
    options: Parameters<typeof startRegistration>[0]['optionsJSON'];
    challengeToken: string;
  }>('/v1/auth/passkey/register/options', { method: 'POST', headers: bearer(getAccessToken()) });
  const response = await startRegistration({ optionsJSON: options });
  await api('/v1/auth/passkey/register/verify', {
    json: { challengeToken, response },
    headers: bearer(getAccessToken()),
  });
  try {
    localStorage.setItem('bazila.passkeyEnrolled', '1');
  } catch {
    /* ignore */
  }
}

export async function loginWithPasskey(): Promise<SessionResponse> {
  const { options, challengeToken } = await api<{
    options: Parameters<typeof startAuthentication>[0]['optionsJSON'];
    challengeToken: string;
  }>('/v1/auth/passkey/login/options', { method: 'POST' });
  const response = await startAuthentication({ optionsJSON: options });
  return api<SessionResponse>('/v1/auth/passkey/login/verify', {
    json: { challengeToken, response },
  });
}

export async function platformAuthenticatorAvailable(): Promise<boolean> {
  // WebAuthn n'est pas fiable dans la WebView : biométrie native avec US-MOB-005.
  if (isNative()) return false;
  try {
    return (
      'PublicKeyCredential' in window &&
      (await (
        window.PublicKeyCredential as unknown as {
          isUserVerifyingPlatformAuthenticatorAvailable(): Promise<boolean>;
        }
      ).isUserVerifyingPlatformAuthenticatorAvailable())
    );
  } catch {
    return false;
  }
}

export const passkeyEnrolledHere = () => {
  try {
    return localStorage.getItem('bazila.passkeyEnrolled') === '1';
  } catch {
    return false;
  }
};

/** US-AUTH-006 */
export const addRole = (role: 'producteur' | 'acheteur') =>
  api<UserDto>('/v1/me/roles', { json: { role }, headers: bearer(getAccessToken()) });
export const getFranchiseRequest = () =>
  api<FranchiseRequest | null>('/v1/me/franchise-request', { headers: bearer(getAccessToken()) });
export const requestFranchise = (message?: string) =>
  api<FranchiseRequest>('/v1/me/franchise-request', {
    json: message ? { message } : {},
    headers: bearer(getAccessToken()),
  });

export const getPublicSettings = () =>
  api<{
    supportPhone: string;
    negotiationMinKg: number;
    deliveryMaxKg: number;
    withdrawalCapWithoutKycFcfa: number;
    cashOnDeliveryCapFcfa: number;
    paymentProvider: 'mock' | 'wave' | 'orange_money';
    /** Moyens sélectionnables ; absent sur une API antérieure à US-ACH-013. */
    paymentMethods?: PaymentMethod[];
  }>('/v1/settings/public');
