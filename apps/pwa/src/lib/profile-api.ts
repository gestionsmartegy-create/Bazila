import type { Language, NotificationPrefs, Region } from '@bazila/shared';
import { api } from './api.js';
import { getAccessToken } from './session.js';
import type { UserDto } from './users-api.js';

const bearer = () => ({ Authorization: `Bearer ${getAccessToken() ?? ''}` });
const base = () =>
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';

export interface MeStats {
  sales: number;
  purchases: number;
  rating: number | null;
  reviews: number;
  memberSince: string;
}
export const getStats = () => api<MeStats>('/v1/me/stats', { headers: bearer() });

export interface ProfilePatch {
  firstName?: string;
  lastName?: string;
  email?: string | null;
  bio?: string | null;
  language?: Language;
  region?: Region | null;
  department?: string | null;
  commune?: string | null;
  surfaceHa?: number | null;
  profileVisibility?: 'all' | 'verified';
  locationSharing?: 'region' | 'none';
}
export const patchMe = (patch: ProfilePatch) =>
  api<UserDto>('/v1/me', { method: 'PATCH', json: patch, headers: bearer() });

export const getNotificationPrefs = () =>
  api<NotificationPrefs>('/v1/me/notifications', { headers: bearer() });
export const putNotificationPrefs = (p: NotificationPrefs) =>
  api<NotificationPrefs>('/v1/me/notifications', { method: 'PUT', json: p, headers: bearer() });

export type KycDocType = 'cni_front' | 'cni_back' | 'selfie' | 'farm' | 'display';
export interface KycState {
  status: 'none' | 'pending' | 'approved' | 'rejected';
  rejectionReason: string | null;
  /** Motif de refus et photos à reprendre (vides hors refus). Absents sur une API plus ancienne. */
  rejectionCode?: string | null;
  retake?: KycDocType[];
  /** Plafond mensuel de retrait tant que l'identité n'est pas vérifiée. */
  withdrawalCapFcfa?: number;
  submittedAt: string | null;
  required: KycDocType[];
  documents: { id: string; type: KycDocType; url: string; createdAt: string }[];
}
export const getKyc = () => api<KycState>('/v1/me/kyc', { headers: bearer() });
export async function uploadKycDocument(type: KycDocType, blob: Blob) {
  const fd = new FormData();
  fd.append('type', type);
  fd.append('file', blob, `${type}.jpg`);
  const res = await fetch(`${base()}/v1/me/kyc/documents`, {
    method: 'POST',
    body: fd,
    headers: bearer(),
  });
  if (!res.ok) throw new Error(`kyc ${res.status}`);
  return (await res.json()) as KycState['documents'][number];
}
export const deleteKycDocument = (id: string) =>
  api<null>(`/v1/me/kyc/documents/${id}`, { method: 'DELETE', headers: bearer() });
export const submitKyc = () =>
  api<{ status: string }>('/v1/me/kyc/submit', { method: 'POST', headers: bearer() });
/** Image KYC protégée : récupérée avec le jeton puis affichée via une URL objet. */
export async function fetchKycImage(url: string): Promise<string> {
  const res = await fetch(`${base()}${url}`, { headers: bearer() });
  if (!res.ok) throw new Error(`kyc image ${res.status}`);
  return URL.createObjectURL(await res.blob());
}

export interface DeviceDto {
  id: string;
  deviceName: string | null;
  lastUsedAt: string;
  current: boolean;
}
export const getDevices = () => api<DeviceDto[]>('/v1/auth/devices', { headers: bearer() });
export const revokeDevice = (id: string) =>
  api<null>(`/v1/auth/devices/${id}`, { method: 'DELETE', headers: bearer() });
export interface PasskeyDto {
  id: string;
  deviceName: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}
export const getPasskeys = () => api<PasskeyDto[]>('/v1/auth/passkeys', { headers: bearer() });
export const deletePasskey = (id: string) =>
  api<null>(`/v1/auth/passkeys/${id}`, { method: 'DELETE', headers: bearer() });
export const changePin = (pin: string) =>
  api<null>('/v1/auth/pin/change', { json: { pin }, headers: bearer() });

export async function downloadExport(): Promise<void> {
  const res = await fetch(`${base()}/v1/me/export`, { headers: bearer() });
  if (!res.ok) throw new Error(`export ${res.status}`);
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'bazila-mes-donnees.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
export const requestDeletion = () =>
  api<{ deletionRequestedAt: string; effectiveAt: string }>('/v1/me/delete', {
    method: 'POST',
    headers: bearer(),
  });
export const cancelDeletion = () =>
  api<UserDto>('/v1/me/delete/cancel', { method: 'POST', headers: bearer() });
