import { Mail, MessageSquare, Smartphone } from 'lucide-react';
import { maskPhone } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation } from '@tanstack/react-query';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { requestOtp } from '../lib/auth-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import type { AccountLookup } from '../lib/session-api.js';
import { useOnboarding } from './store.js';

function relativeParts(iso: string): { sameDay: boolean; time: string; date: string } {
  const d = new Date(iso);
  return {
    sameDay: d.toDateString() === new Date().toDateString(),
    time: d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
    date: d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }),
  };
}

/** US-AUTH-004 · Connexion depuis un nouvel appareil : confirmer son identité par SMS ou email. */
export function NewDeviceScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const { phone } = useOnboarding();
  const lookup = useRouterState({
    select: (s) => (s.location.state as { lookup?: AccountLookup }).lookup,
  });
  const [channel, setChannel] = useState<'sms' | 'email'>('sms');

  const send = useMutation({
    mutationFn: () => requestOtp(phone!, channel),
    onSuccess: (data) => void navigate({ to: '/onboarding/otp', state: { otp: data } as never }),
  });

  if (!phone) {
    void navigate({ to: '/onboarding/phone', replace: true });
    return null;
  }

  return (
    <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('newDevice.title')}
        onBack={() => void navigate({ to: '/onboarding/phone' })}
      />
      <section className="mt-8 text-center">
        <Smartphone size={40} strokeWidth={1.5} className="mx-auto text-primary" aria-hidden />
        <h2 className="mt-4 text-title2">{t('newDevice.heading')}</h2>
        <p className="mt-1 text-body text-ink-secondary">{t('newDevice.subtitle')}</p>
      </section>

      {lookup?.lastDevice ? (
        <p className="mt-5 rounded-card bg-bg px-4 py-3 text-center text-caption text-ink-secondary">
          {t('newDevice.lastLogin')}{' '}
          <strong className="text-ink">
            {lookup.lastDevice.name ?? t('newDevice.unknownDevice')}
          </strong>{' '}
          ·{' '}
          {(() => {
            const p = relativeParts(lookup.lastDevice.lastUsedAt);
            return p.sameDay ? t('newDevice.todayAt', { time: p.time }) : `${p.date} · ${p.time}`;
          })()}
        </p>
      ) : null}

      <fieldset className="mt-6 flex flex-col gap-3">
        <legend className="sr-only">{t('newDevice.channel')}</legend>
        <label
          className={`flex cursor-pointer items-center gap-3 rounded-card border-2 bg-bg px-4 py-4 ${channel === 'sms' ? 'border-primary bg-primary-soft' : 'border-transparent'}`}
        >
          <input
            type="radio"
            name="channel"
            className="sr-only"
            checked={channel === 'sms'}
            onChange={() => setChannel('sms')}
          />
          <MessageSquare
            size={20}
            strokeWidth={1.75}
            className="shrink-0 text-ink-secondary"
            aria-hidden
          />
          <span className="text-body">
            {t('newDevice.viaSms')}{' '}
            <strong className="whitespace-nowrap">{maskPhone(phone)}</strong>
          </span>
        </label>
        {lookup?.hasEmail ? (
          <label
            className={`flex cursor-pointer items-center gap-3 rounded-card border-2 bg-bg px-4 py-4 ${channel === 'email' ? 'border-primary bg-primary-soft' : 'border-transparent'}`}
          >
            <input
              type="radio"
              name="channel"
              className="sr-only"
              checked={channel === 'email'}
              onChange={() => setChannel('email')}
            />
            <Mail
              size={20}
              strokeWidth={1.75}
              className="shrink-0 text-ink-secondary"
              aria-hidden
            />
            <span className="text-body">
              {t('newDevice.viaEmail')} <strong>{lookup.maskedEmail}</strong>
            </span>
          </label>
        ) : null}
      </fieldset>

      {send.isError ? (
        <p className="mt-3 text-caption text-destructive" role="alert">
          {t('phone.errors.network')}
        </p>
      ) : null}

      <div className="mt-auto pt-5">
        <Button icon="›" loading={send.isPending} onClick={() => send.mutate()}>
          {t('newDevice.cta')}
        </Button>
      </div>
    </main>
  );
}
