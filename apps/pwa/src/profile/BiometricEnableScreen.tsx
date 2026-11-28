import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PinPad } from '../components/PinPad.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { ApiError } from '../lib/api.js';
import { enableBiometric } from '../lib/biometric.js';
import { setLockedUntil } from '../lib/lock.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { loginWithPin } from '../lib/session-api.js';
import { setAccessToken } from '../lib/session.js';
import { getMe } from '../lib/users-api.js';

/**
 * US-MOB-005 · Activer la connexion rapide depuis Confidentialité & Sécurité : le PIN est vérifié
 * auprès de l'API avant d'être rangé derrière la biométrie (sinon on enregistrerait un PIN faux).
 */
export function BiometricEnableScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const [message, setMessage] = useState<{ key: string; params?: Record<string, unknown> } | null>(
    null,
  );
  const [resetKey, setResetKey] = useState(0);
  const back = () => void navigate({ to: '/profile/privacy', replace: true });

  const enable = useMutation({
    mutationFn: async (pin: string) => {
      const userId = me.data!.id;
      const r = await loginWithPin(pin, { userId });
      setAccessToken(r.accessToken);
      await enableBiometric(userId, pin);
    },
    onSuccess: () => {
      toast(t('biometric.on'));
      back();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 423) {
        setLockedUntil(Date.now() + (e.body as { retryInSec: number }).retryInSec * 1000);
        void navigate({ to: '/locked', replace: true });
        return;
      }
      const b = e instanceof ApiError ? (e.body as { error?: string; attemptsLeft?: number }) : {};
      setMessage(
        b.error === 'invalid_pin'
          ? { key: 'pin.errors.invalid', params: { n: b.attemptsLeft ?? 0 } }
          : { key: 'biometric.failed' },
      );
      setResetKey((k) => k + 1);
    },
  });
  const onPin = useCallback((p: string) => enable.mutate(p), [enable]);

  return (
    <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
      <ScreenHeader title={t('biometric.title')} onBack={back} />
      <section className="mt-8 text-center">
        <h2 className="text-title2">{t('pin.enter')}</h2>
        <p className="mt-1 text-body text-ink-secondary">{t('biometric.enterPin')}</p>
      </section>
      <div className="mt-8">
        <PinPad resetKey={resetKey} disabled={enable.isPending || !me.data} onComplete={onPin} />
      </div>
      {message ? (
        <p className="mt-4 text-center text-caption text-destructive" role="alert">
          {t(message.key, message.params ?? {})}
        </p>
      ) : null}
    </main>
  );
}
