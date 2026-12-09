import { Lock } from 'lucide-react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PinPad } from '../components/PinPad.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { ApiError } from '../lib/api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { setPin } from '../lib/session-api.js';
import { setAccessToken } from '../lib/session.js';
import { clearLock } from '../lib/lock.js';
import { disableBiometric, routeAfterPin } from '../lib/biometric.js';
import { isNative } from '../lib/platform.js';
import { passkeyEnrolledHere } from '../lib/session-api.js';
import { useOnboarding } from './store.js';

const WEAK = /^(\d)\1{5}$/;
const isWeak = (p: string) => WEAK.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p);

/** US-AUTH-002 · Définir le code PIN (après le profil, ou après un OTP de récupération). */
export function PinSetupScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const { onboardingToken, intent } = useOnboarding();
  const [first, setFirst] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);

  const save = useMutation({
    mutationFn: (pin: string) => setPin(onboardingToken!, pin),
    onSuccess: async (r, pin) => {
      setAccessToken(r.accessToken);
      clearLock();
      const reset = intent === 'forgot' || intent === 'unlock';
      if (isNative()) {
        // Nouveau PIN : celui rangé derrière la biométrie n'est plus le bon.
        if (reset) await disableBiometric(r.userId);
        void navigate({ to: await routeAfterPin(r.userId, pin), replace: true });
        return;
      }
      void navigate({
        to: reset && passkeyEnrolledHere() ? '/home' : '/onboarding/passkey',
        replace: true,
      });
    },
    onError: (e) => {
      setError(
        e instanceof ApiError && e.status === 400 ? 'pin.errors.weak' : 'phone.errors.network',
      );
      setFirst(null);
      setResetKey((k) => k + 1);
    },
  });

  const onComplete = useCallback(
    (pin: string) => {
      setError(null);
      if (first === null) {
        if (isWeak(pin)) {
          setError('pin.errors.weak');
          setResetKey((k) => k + 1);
          return;
        }
        setFirst(pin);
        setResetKey((k) => k + 1);
        return;
      }
      if (pin !== first) {
        setError('pin.errors.mismatch');
        setFirst(null);
        setResetKey((k) => k + 1);
        return;
      }
      save.mutate(pin);
    },
    [first, save],
  );

  if (!onboardingToken) {
    void navigate({ to: '/onboarding/phone', replace: true });
    return null;
  }

  return (
    <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
      <ScreenHeader title={t('pin.setupTitle')} />
      <section className="mt-8 text-center">
        <Lock size={40} strokeWidth={1.5} className="mx-auto text-primary" aria-hidden />
        <h2 className="mt-4 text-title2">{first === null ? t('pin.choose') : t('pin.confirm')}</h2>
        <p className="mt-1 text-body text-ink-secondary">{t('pin.hint')}</p>
      </section>
      <div className="mt-8">
        <PinPad resetKey={resetKey} disabled={save.isPending} onComplete={onComplete} />
      </div>
      <p
        className={`mt-4 min-h-[20px] text-center text-caption ${error ? 'text-destructive' : 'text-ink-secondary'}`}
        role={error ? 'alert' : undefined}
      >
        {error ? t(error) : t('pin.rules')}
      </p>
    </main>
  );
}
