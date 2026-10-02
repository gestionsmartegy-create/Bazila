import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { api } from './api.js';
import { getAccessToken } from './session.js';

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

const bearer = (t: string | null) => (t ? { Authorization: `Bearer ${t}` } : {});

export const getRememberedAccount = () =>
  api<{ account: RememberedAccount | null }>('/v1/auth/session').then((r) => r.account);
export const forgetDevice = () => api<null>('/v1/auth/forget', { method: 'POST' });

export const setPin = (onboardingToken: string, pin: string) =>
  api<SessionResponse>('/v1/auth/pin/set', { json: { pin }, headers: bearer(onboardingToken) });
export const loginWithPin = (pin: string, phone?: string) =>
  api<SessionResponse>('/v1/auth/pin/login', { json: phone ? { pin, phone } : { pin } });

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
