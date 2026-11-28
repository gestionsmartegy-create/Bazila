import { maskPhone } from '@bazila/shared';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PinPad } from '../components/PinPad.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { ApiError } from '../lib/api.js';
import { setLockedUntil } from '../lib/lock.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { routeAfterPin } from '../lib/biometric.js';
import { isNative } from '../lib/platform.js';
import { loginWithPin, passkeyEnrolledHere } from '../lib/session-api.js';
import { setAccessToken } from '../lib/session.js';
import { setOnboarding, useOnboarding } from './store.js';

/** Après l'OTP sur un nouvel appareil : saisir son PIN existant (le compte devient mémorisé ici). */
export function PinLoginScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const { phone } = useOnboarding();
  const [message, setMessage] = useState<{ key: string; params?: Record<string, unknown> } | null>(
    null,
  );
  const [resetKey, setResetKey] = useState(0);

  const login = useMutation({
    mutationFn: (pin: string) => loginWithPin(pin, { phone: phone! }),
    onSuccess: async (r, pin) => {
      setAccessToken(r.accessToken);
      const to = isNative()
        ? await routeAfterPin(r.userId, pin)
        : passkeyEnrolledHere()
          ? '/home'
          : '/onboarding/passkey';
      void navigate({ to, replace: true });
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 423) {
        const b = e.body as { retryInSec: number };
        setLockedUntil(Date.now() + b.retryInSec * 1000);
        void navigate({ to: '/locked', replace: true });
        return;
      }
      const b = e instanceof ApiError ? (e.body as { error?: string; attemptsLeft?: number }) : {};
      if (b.error === 'no_pin') {
        void navigate({ to: '/onboarding/pin', replace: true });
        return;
      }
      setMessage({ key: 'pin.errors.invalid', params: { n: b.attemptsLeft ?? 0 } });
      setResetKey((k) => k + 1);
    },
  });
  const onPin = useCallback((p: string) => login.mutate(p), [login]);

  if (!phone) {
    void navigate({ to: '/onboarding/phone', replace: true });
    return null;
  }

  return (
    <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
      <ScreenHeader title={t('pin.setupTitle')} />
      <section className="mt-8 text-center">
        <h2 className="text-title2">{t('pin.enter')}</h2>
        <p className="mt-1 text-body text-ink-secondary">{maskPhone(phone)}</p>
      </section>
      <div className="mt-8">
        <PinPad resetKey={resetKey} disabled={login.isPending} onComplete={onPin} />
      </div>
      {message ? (
        <p className="mt-4 text-center text-caption text-destructive" role="alert">
          {t(message.key, message.params ?? {})}
        </p>
      ) : null}
      <button
        type="button"
        className="mt-4 w-full text-center text-body font-semibold text-primary"
        onClick={() => {
          setOnboarding({ intent: 'forgot' });
          void navigate({ to: '/onboarding/pin' });
        }}
      >
        {t('pin.forgotShort')}
      </button>
    </main>
  );
}
