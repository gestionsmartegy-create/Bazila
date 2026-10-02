import { Button } from '@bazila/ui';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PinPad } from '../components/PinPad.js';
import { ApiError } from '../lib/api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import {
  forgetDevice,
  loginWithPasskey,
  loginWithPin,
  type RememberedAccount,
} from '../lib/session-api.js';
import { setAccessToken } from '../lib/session.js';
import { avatarSrc } from '../lib/users-api.js';
import { resetOnboarding } from '../onboarding/store.js';

const ROLE_LABEL: Record<string, string> = {
  producteur: '🌾 Producteur',
  acheteur: '🛒 Acheteur',
  franchise: '🏪 Franchisé',
  admin: '⚙️ Admin',
  agent: '🚚 Agent',
};

/** US-AUTH-001 · Bon retour : compte mémorisé, empreinte ou PIN, « Ce n'est pas moi ». */
export function WelcomeBackScreen({ account }: { account: RememberedAccount }) {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const [mode, setMode] = useState<'choice' | 'pin'>(account.hasPasskey ? 'choice' : 'pin');
  const [message, setMessage] = useState<{ key: string; params?: Record<string, unknown> } | null>(
    null,
  );
  const [resetKey, setResetKey] = useState(0);
  const src = avatarSrc(account.avatarUrl);
  const home = () => void navigate({ to: '/home', replace: true });

  const onAuthError = (e: unknown) => {
    if (e instanceof ApiError && e.status === 423) {
      const b = e.body as { retryInSec: number };
      setMessage({ key: 'pin.errors.locked', params: { min: Math.ceil(b.retryInSec / 60) } });
    } else if (e instanceof ApiError && e.status === 401) {
      const b = e.body as { error: string; attemptsLeft?: number };
      setMessage(
        b.error === 'invalid_pin'
          ? { key: 'pin.errors.invalid', params: { n: b.attemptsLeft ?? 0 } }
          : { key: 'pin.errors.noAccount' },
      );
    } else setMessage({ key: 'passkey.errors.failed' });
    setResetKey((k) => k + 1);
  };

  const pin = useMutation({
    mutationFn: (p: string) => loginWithPin(p),
    onSuccess: (r) => {
      setAccessToken(r.accessToken);
      home();
    },
    onError: onAuthError,
  });
  const passkey = useMutation({
    mutationFn: loginWithPasskey,
    onSuccess: (r) => {
      setAccessToken(r.accessToken);
      home();
    },
    onError: onAuthError,
  });
  const forget = useMutation({
    mutationFn: forgetDevice,
    onSettled: () => {
      resetOnboarding();
      setAccessToken(null);
      void navigate({ to: '/onboarding/role', replace: true });
    },
  });

  const onPin = useCallback((p: string) => pin.mutate(p), [pin]);

  return (
    <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
      <section className="mt-12 flex flex-col items-center text-center">
        <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-pill bg-primary-soft text-[44px]">
          {src ? (
            <img src={src} alt="" className="h-full w-full object-cover" />
          ) : (
            <span aria-hidden>👋</span>
          )}
        </div>
        <p className="mt-4 text-body text-ink-secondary">{t('welcome.back')}</p>
        <h1 className="text-display">
          {account.firstName} {account.lastName}
        </h1>
        <p className="mt-1 text-body text-ink-secondary">
          {account.roles.map((r) => ROLE_LABEL[r] ?? r).join(' · ')}
        </p>
      </section>

      {mode === 'choice' ? (
        <div className="mt-10 flex flex-col gap-3">
          <Button icon="🔐" loading={passkey.isPending} onClick={() => passkey.mutate()}>
            {t('welcome.usePasskey')}
          </Button>
          <p className="text-center text-caption text-ink-secondary">{t('common.or')}</p>
          <Button variant="secondary" icon="🔢" onClick={() => setMode('pin')}>
            {t('welcome.usePin')}
          </Button>
        </div>
      ) : (
        <div className="mt-8">
          <p className="mb-5 text-center text-title2">{t('pin.enter')}</p>
          <PinPad resetKey={resetKey} disabled={pin.isPending} onComplete={onPin} />
          <button
            type="button"
            className="mt-4 w-full text-center text-body font-semibold text-primary"
            onClick={() => void navigate({ to: '/onboarding/phone' })}
          >
            {t('pin.forgot')}
          </button>
        </div>
      )}

      {message ? (
        <p className="mt-4 text-center text-caption text-destructive" role="alert">
          {t(message.key, message.params ?? {})}
        </p>
      ) : null}

      <div className="mt-auto pt-5">
        <Button variant="ghost" onClick={() => forget.mutate()}>
          {t('welcome.notMe')}
        </Button>
      </div>
    </main>
  );
}
