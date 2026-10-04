import { api, base } from './api.js';
import { getAccessToken } from './session.js';

const auth = () => ({ Authorization: `Bearer ${getAccessToken() ?? ''}` });

export interface KioskHome {
  kiosk: {
    id: string;
    name: string;
    address: string;
    commune: string | null;
    region: string | null;
    openingHours: string;
    phone: string | null;
  } | null;
  salesTodayFcfa: number;
  ordersToday: number;
  pendingPickups: unknown[];
  stockAlerts: unknown[];
}
export type KioskLabelStep = 'kiosk_photo' | 'identity' | 'display_photo' | 'agent_visit' | 'final';
export interface KioskLabel {
  certified: boolean;
  steps: { key: KioskLabelStep; done: boolean; pending?: boolean }[];
  done: number;
  total: number;
  progressPct: number;
  photos: { kiosk: string | null; display: string | null };
  visitRequest: { id: string; slot: string; createdAt: string } | null;
  lastVisit: string | null;
}

export const getKioskHome = () => api<KioskHome>('/v1/me/franchise/kiosk', { headers: auth() });
export const getKioskLabel = () => api<KioskLabel>('/v1/me/franchise/label', { headers: auth() });
export async function uploadLabelPhoto(kind: 'kiosk' | 'display', blob: Blob): Promise<KioskLabel> {
  const fd = new FormData();
  fd.append('type', kind);
  fd.append('file', blob, `${kind}.jpg`);
  const res = await fetch(`${base()}/v1/me/franchise/label/photos`, {
    method: 'POST',
    headers: auth(),
    body: fd,
  });
  if (!res.ok) throw new Error(`photo ${res.status}`);
  return (await res.json()) as KioskLabel;
}
export const requestVisit = (slot: string) =>
  api<KioskLabel>('/v1/me/franchise/visit-request', { json: { slot }, headers: auth() });
export const cancelVisit = () =>
  api<KioskLabel>('/v1/me/franchise/visit-request', { method: 'DELETE', headers: auth() });

export const VISIT_SLOTS = [
  'Lundi matin',
  'Lundi après-midi',
  'Mardi matin',
  'Mardi après-midi',
  'Mercredi matin',
  'Mercredi après-midi',
  'Jeudi matin',
  'Jeudi après-midi',
  'Vendredi matin',
  'Vendredi après-midi',
  'Samedi matin',
];
