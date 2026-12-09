import { Award, Handshake, IdCard, Info, Package, Star, TrendingUp, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import { getAccessToken } from './session.js';

const auth = () => ({ Authorization: `Bearer ${getAccessToken() ?? ''}` });

export type NotificationType =
  'payment' | 'offer' | 'order_ready' | 'review' | 'price_alert' | 'label' | 'kyc' | 'system';
export interface NotificationDto {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}

export const getInbox = () =>
  api<{ items: NotificationDto[]; unread: number }>('/v1/me/inbox', { headers: auth() });
export const getUnread = () =>
  api<{ unread: number }>('/v1/me/inbox/unread', { headers: auth() }).then((r) => r.unread);
export const markRead = (id: string) =>
  api<NotificationDto>(`/v1/me/inbox/${id}/read`, { method: 'POST', headers: auth() });
export const markAllRead = () =>
  api<{ marked: number }>('/v1/me/inbox/read-all', { method: 'POST', headers: auth() });

/** Compteur de non-lues pour le badge de la cloche (rafraîchi toutes les 30 s). */
export const useUnreadCount = () =>
  useQuery({
    queryKey: ['inbox', 'unread'],
    queryFn: getUnread,
    refetchInterval: 30_000,
    enabled: Boolean(getAccessToken()),
  }).data ?? 0;

/** Couleur de la bordure gauche par type (maquette : paiement vert, offre or, reste neutre). */
export const TYPE_ACCENT: Record<NotificationType, string> = {
  payment: 'border-l-primary',
  offer: 'border-l-gold',
  order_ready: 'border-l-info',
  review: 'border-l-transparent',
  price_alert: 'border-l-destructive',
  label: 'border-l-gold',
  kyc: 'border-l-info',
  system: 'border-l-transparent',
};
export const TYPE_ICON: Record<NotificationType, LucideIcon> = {
  payment: Wallet,
  offer: Handshake,
  order_ready: Package,
  review: Star,
  price_alert: TrendingUp,
  label: Award,
  kyc: IdCard,
  system: Info,
};

/** Groupes « Aujourd'hui », « Hier », puis date longue. */
export function dayGroup(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const key = (x: Date) => x.toDateString();
  if (key(d) === key(now)) return "Aujourd'hui";
  if (key(d) === key(new Date(now.getTime() - 86_400_000))) return 'Hier';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}
