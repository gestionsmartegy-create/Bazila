import { Bell } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useUnreadCount } from '../lib/inbox-api.js';

/** Cloche d'en-tête avec badge de non-lues (US-NOTIF-001). */
export function BellButton() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const n = useUnreadCount();
  return (
    <button
      type="button"
      aria-label={n ? t('inbox.bellWithCount', { n }) : t('inbox.title')}
      onClick={() => void navigate({ to: '/notifications' })}
      className="relative flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-surface shadow-card"
    >
      <Bell size={20} strokeWidth={1.75} aria-hidden />
      {n ? (
        <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-pill bg-destructive px-1 text-center text-[10px] font-bold leading-[18px] text-white">
          {n > 99 ? '99+' : n}
        </span>
      ) : null}
    </button>
  );
}
