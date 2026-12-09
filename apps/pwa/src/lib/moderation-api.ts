import { api } from './api.js';
import { getAccessToken } from './session.js';

const auth = () => (getAccessToken() ? { Authorization: `Bearer ${getAccessToken()}` } : {});

/** Motifs acceptés par l'API (POST /v1/reports). */
export const REPORT_REASONS = [
  'scam',
  'misleading',
  'prohibited',
  'inappropriate',
  'harassment',
  'other',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const reportContent = (body: {
  target: 'product' | 'user';
  id: string;
  reason: ReportReason;
  details?: string;
}) => api<{ reference: string }>('/v1/reports', { json: body, headers: auth() });

export interface BlockedUser {
  userId: string;
  name: string;
  blockedAt: string;
}
export const getBlocks = () => api<{ items: BlockedUser[] }>('/v1/me/blocks', { headers: auth() });
export const blockUser = (id: string) =>
  api<null>(`/v1/me/blocks/${id}`, { method: 'PUT', headers: auth() });
export const unblockUser = (id: string) =>
  api<null>(`/v1/me/blocks/${id}`, { method: 'DELETE', headers: auth() });
