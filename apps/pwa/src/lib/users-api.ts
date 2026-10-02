import type { Language, OnboardingRole } from '@bazila/shared';
import { api } from './api.js';
import { getAccessToken } from './session.js';

export interface UserDto {
  id: string;
  phone: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  bio: string | null;
  language: Language;
  roles: string[];
  kycStatus: 'none' | 'pending' | 'approved' | 'rejected';
  kycRejectionReason: string | null;
  avatarUrl: string | null;
  region: string | null;
  department: string | null;
  commune: string | null;
  surfaceHa: number | null;
  profileVisibility: 'all' | 'verified';
  locationSharing: 'region' | 'none';
  deletionRequestedAt: string | null;
  memberSince: string;
}

const bearer = (t: string | null) => (t ? { Authorization: `Bearer ${t}` } : {});

export const register = (
  onboardingToken: string,
  body: { firstName: string; lastName: string; language: Language; role: OnboardingRole },
) =>
  api<{ user: UserDto; accessToken: string }>('/v1/register', {
    json: body,
    headers: bearer(onboardingToken),
  });

export const getMe = () => api<UserDto>('/v1/me', { headers: bearer(getAccessToken()) });

export async function uploadAvatar(blob: Blob): Promise<{ avatarUrl: string }> {
  const fd = new FormData();
  fd.append('file', blob, 'avatar.jpg');
  const base = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';
  const res = await fetch(`${base}/v1/me/avatar`, {
    method: 'POST',
    body: fd,
    headers: bearer(getAccessToken()),
  });
  if (!res.ok) throw new Error(`avatar ${res.status}`);
  return (await res.json()) as { avatarUrl: string };
}

/** URL absolue d'un avatar renvoyé par l'API (chemin relatif à l'API). */
export function avatarSrc(avatarUrl: string | null): string | null {
  if (!avatarUrl) return null;
  const base = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';
  return `${base}${avatarUrl}`;
}
