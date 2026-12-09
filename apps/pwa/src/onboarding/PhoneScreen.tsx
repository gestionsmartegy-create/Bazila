import { ArrowLeft, Smartphone, Volume2 } from 'lucide-react';
import { toE164Senegal } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keypad } from '../components/Keypad.js';
import { ApiError } from '../lib/api.js';
import { requestOtp } from '../lib/auth-api.js';
import { lookupAccount } from '../lib/session-api.js';
import { setOnboarding, useOnboarding } from './store.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** « 7X XXX XX XX » : affichage masqué des 9 chiffres nationaux. */
export function formatNational(digits: string) {
  const mask = '7X XXX XX XX';
  let out = '';
  let i = 0;
  for (const ch of mask) {
    if (ch === ' ') out += ' ';
    else out += i < digits.length ? digits[i++] : ch;
  }
  return out;
}

export const isValidNational = (digits: string) => /^7\d{8}$/.test(digits);

/** US-ONB-003 · Saisie du numéro de téléphone avec clavier intégré. */
export function PhoneScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const { intent } = useOnboarding();
  const [digits, setDigits] = useState('');
  const valid = isValidNational(digits);

  const send = useMutation({
    mutationFn: async (phone: string) => {
      // US-AUTH-004 : compte existant avec PIN sur un appareil inconnu → écran « Nouveau téléphone ? »
      if (intent === 'login' || intent === 'add-account' || intent === 'signup') {
        const info = await lookupAccount(phone).catch(() => null);
        if (info?.exists && info.hasPin && !info.knownDevice)
          return { kind: 'new-device' as const, info };
      }
      return { kind: 'otp' as const, data: await requestOtp(phone) };
    },
    onSuccess: (r, phone) => {
      setOnboarding({ phone, ...(intent === 'signup' ? { intent: 'login' as const } : {}) });
      if (r.kind === 'new-device')
        void navigate({ to: '/onboarding/new-device', state: { lookup: r.info } as never });
      else void navigate({ to: '/onboarding/otp', state: { otp: r.data } as never });
    },
  });

  const errorKey =
    send.error instanceof ApiError
      ? send.error.status === 429
        ? 'otp.errors.tooMany'
        : send.error.status === 400
          ? 'phone.errors.invalid'
          : 'phone.errors.network'
      : send.error
        ? 'phone.errors.network'
        : null;

  return (
    <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
      <header className="mt-4 flex items-center gap-3">
        <button
          type="button"
          aria-label={t('common.back')}
          onClick={() => void navigate({ to: '/onboarding/role' })}
          className="flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-bg"
        >
          <ArrowLeft size={20} strokeWidth={1.75} aria-hidden />
        </button>
        <h1 className="text-title1">{t('phone.title')}</h1>
        <button
          type="button"
          aria-label={t('common.listen')}
          className="ml-auto flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-surface text-ink-secondary shadow-card"
        >
          <Volume2 size={20} strokeWidth={1.75} aria-hidden />
        </button>
      </header>

      <section className="mt-8 text-center">
        <Smartphone size={40} strokeWidth={1.5} className="mx-auto text-primary" aria-hidden />
        <h2 className="mt-4 text-title2">{t('phone.heading')}</h2>
        <p className="mt-1 text-body text-ink-secondary">{t('phone.subtitle')}</p>
      </section>

      <div
        className={`mt-6 flex items-center gap-3 rounded-card bg-bg px-4 py-4 text-title2 ${errorKey ? 'ring-2 ring-destructive' : ''}`}
        role="status"
        aria-live="polite"
        aria-label={t('phone.fieldLabel')}
      >
        <span aria-hidden>🇸🇳</span>
        <span className="text-ink-secondary">+221</span>
        <span className="font-mono tracking-wider">{formatNational(digits)}</span>
      </div>
      {errorKey ? (
        <p className="mt-2 text-caption text-destructive" role="alert">
          {t(errorKey)}
        </p>
      ) : (
        <p className="mt-2 text-caption text-ink-secondary">{t('phone.hint')}</p>
      )}

      <div className="mt-5">
        <Keypad
          disabled={send.isPending}
          onDigit={(d) => setDigits((s) => (s.length < 9 ? s + d : s))}
          onBackspace={() => setDigits((s) => s.slice(0, -1))}
        />
      </div>

      <div className="mt-auto pt-5">
        <Button
          icon="›"
          disabled={!valid}
          loading={send.isPending}
          onClick={() => send.mutate(toE164Senegal(digits))}
        >
          {send.isError ? t('common.retry') : t('phone.cta')}
        </Button>
      </div>
    </main>
  );
}
