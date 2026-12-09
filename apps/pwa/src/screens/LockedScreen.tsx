import { Lock, MessageSquare, Phone } from 'lucide-react';
import { Button } from '@bazila/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { clearLock, getLockedUntil } from '../lib/lock.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { getPublicSettings } from '../lib/session-api.js';
import { setOnboarding } from '../onboarding/store.js';

/** US-AUTH-005 · Compte temporairement bloqué : compte à rebours persistant, SMS de déblocage, support. */
export function LockedScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const [until] = useState(() => getLockedUntil());
  const [left, setLeft] = useState(() =>
    Math.max(0, Math.round(((until ?? 0) - Date.now()) / 1000)),
  );
  const settings = useQuery({
    queryKey: ['settings'],
    queryFn: getPublicSettings,
    staleTime: 3_600_000,
  });

  useEffect(() => {
    if (!until) {
      void navigate({ to: '/', replace: true });
      return;
    }
    const id = setInterval(() => {
      const s = Math.max(0, Math.round((until - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        clearLock();
        clearInterval(id);
        void navigate({ to: '/', replace: true });
      }
    }, 1000);
    return () => clearInterval(id);
  }, [until, navigate]);

  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  const support = settings.data?.supportPhone ?? '';

  return (
    <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
      <section className="mt-16 flex flex-col items-center text-center">
        <div
          className="flex h-24 w-24 items-center justify-center rounded-pill bg-destructive-soft text-destructive"
          aria-hidden
        >
          <Lock size={40} strokeWidth={1.5} />
        </div>
        <h1 className="mt-6 text-title1">{t('locked.title')}</h1>
        <p className="mt-2 text-body text-ink-secondary">{t('locked.subtitle')}</p>
        <p className="mt-8 text-price tabular-nums" aria-live="polite">
          {mm}:{ss}
        </p>
        <p className="text-caption uppercase tracking-wide text-ink-secondary">
          {t('locked.remaining')}
        </p>
      </section>
      <div className="mt-auto flex flex-col gap-2 pt-5">
        <Button
          icon={<MessageSquare size={18} strokeWidth={2} />}
          onClick={() => {
            setOnboarding({ intent: 'unlock' });
            void navigate({ to: '/onboarding/phone' });
          }}
        >
          {t('locked.unlockSms')}
        </Button>
        <a
          href={support ? `https://wa.me/${support.replace(/\D/g, '')}` : '#'}
          className="inline-flex min-h-cta w-full items-center justify-center gap-2 rounded-button bg-surface text-body font-bold text-ink ring-1 ring-black/10"
        >
          <Phone size={18} strokeWidth={2} aria-hidden /> {t('locked.support')}
        </a>
      </div>
    </main>
  );
}
