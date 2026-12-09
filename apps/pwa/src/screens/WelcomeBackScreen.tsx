import { Fingerprint, Grid3x3, KeyRound, Plus, ScanFace, UserRound } from 'lucide-react';
import { setActiveRole } from '../lib/active-role.js';
import { setLockedUntil } from '../lib/lock.js';
import type { Role } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PinPad } from '../components/PinPad.js';
import { ApiError } from '../lib/api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import {
  forgetAccount,
  loginWithPasskey,
  loginWithPin,
  type RememberedAccount,
} from '../lib/session-api.js';
import {
  BiometricCancelled,
  biometricEnabled,
  biometricKind,
  disableBiometric,
  routeAfterPin,
  unlockWithBiometric,
} from '../lib/biometric.js';
import { isNative } from '../lib/platform.js';
import { setAccessToken } from '../lib/session.js';
import { avatarSrc } from '../lib/users-api.js';
import { resetOnboarding, setOnboarding, useOnboarding } from '../onboarding/store.js';

const ROLE_LABEL: Record<string, string> = {
  producteur: 'Producteur',
  acheteur: 'Acheteur',
  franchise: 'Franchisé',
  admin: 'Admin',
  agent: 'Agent',
};

/** US-AUTH-001 · Bon retour : compte mémorisé, empreinte ou PIN, « Ce n'est pas moi ». */
export function WelcomeBackScreen({ accounts }: { accounts: RememberedAccount[] }) {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const { targetUserId } = useOnboarding();
  const [selectedId, setSelectedId] = useState<string>(() =>
    accounts.some((a) => a.userId === targetUserId) ? targetUserId! : accounts[0]!.userId,
  );
  const account = accounts.find((a) => a.userId === selectedId) ?? accounts[0]!;
  const others = accounts.filter((a) => a.userId !== account.userId);
  // La passkey est liée au site web : WebAuthn ne fonctionne pas dans l'app (Face ID natif : US-MOB-005).
  const canPasskey = (a: RememberedAccount) => a.hasPasskey && !isNative();
  const [mode, setMode] = useState<'choice' | 'pin'>(canPasskey(account) ? 'choice' : 'pin');
  // US-MOB-005 · Biométrie native activée pour ce compte sur ce téléphone : type affiché, sinon null.
  const bio = useQuery({
    queryKey: ['biometric', account.userId],
    queryFn: async () => {
      const kind = await biometricKind();
      return kind && (await biometricEnabled(account.userId)) ? kind : null;
    },
    enabled: isNative(),
    staleTime: 0,
  });
  const [showOthers, setShowOthers] = useState(false);
  const [message, setMessage] = useState<{ key: string; params?: Record<string, unknown> } | null>(
    null,
  );
  const [resetKey, setResetKey] = useState(0);
  const src = avatarSrc(account.avatarUrl);
  const home = () => {
    setActiveRole((account.roles[0] ?? 'acheteur') as Role);
    void navigate({ to: '/home', replace: true });
  };

  const onAuthError = (e: unknown) => {
    if (e instanceof ApiError && e.status === 423) {
      const b = e.body as { retryInSec: number };
      setLockedUntil(Date.now() + b.retryInSec * 1000);
      void navigate({ to: '/locked', replace: true });
      return;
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
    mutationFn: (p: string) => loginWithPin(p, { userId: account.userId }),
    onSuccess: async (r, p) => {
      setAccessToken(r.accessToken);
      if (!isNative()) return home();
      setActiveRole((account.roles[0] ?? 'acheteur') as Role);
      void navigate({ to: await routeAfterPin(r.userId, p), replace: true });
    },
    onError: onAuthError,
  });
  const unlock = useMutation({
    mutationFn: async () => {
      const p = await unlockWithBiometric(account.userId, t('biometric.reason'));
      return loginWithPin(p, { userId: account.userId });
    },
    onSuccess: (r) => {
      setAccessToken(r.accessToken);
      home();
    },
    onError: (e) => {
      if (e instanceof BiometricCancelled) return; // annulé : le bouton et le PIN restent là
      if (e instanceof ApiError && e.status === 423) return onAuthError(e);
      // PIN rangé périmé (changé ailleurs) ou biométrie du téléphone modifiée : retour au PIN.
      void disableBiometric(account.userId).then(() => bio.refetch());
      setMode('pin');
      setMessage({ key: 'biometric.invalidated' });
    },
  });
  // Biométrie active : on la propose d'emblée, une seule fois par compte affiché.
  const prompted = useRef<string | null>(null);
  useEffect(() => {
    if (!bio.data || prompted.current === account.userId) return;
    prompted.current = account.userId;
    setMode('choice');
    unlock.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bio.data, account.userId]);
  const passkey = useMutation({
    mutationFn: loginWithPasskey,
    onSuccess: (r) => {
      setAccessToken(r.accessToken);
      home();
    },
    onError: onAuthError,
  });
  const forget = useMutation({
    mutationFn: () => forgetAccount(account.userId),
    onSettled: () => {
      resetOnboarding();
      setAccessToken(null);
      void navigate({ to: others.length ? '/' : '/onboarding/role', replace: true });
    },
  });
  const addAccount = () => {
    setOnboarding({
      intent: 'add-account',
      phone: null,
      onboardingToken: null,
      isNewUser: null,
      targetUserId: null,
    });
    void navigate({ to: '/onboarding/phone' });
  };

  const onPin = useCallback((p: string) => pin.mutate(p), [pin]);

  return (
    <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
      <section className="mt-12 flex flex-col items-center text-center">
        <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-pill bg-primary-soft">
          {src ? (
            <img src={src} alt="" className="h-full w-full object-cover" />
          ) : (
            <UserRound size={40} strokeWidth={1.5} className="text-primary" aria-hidden />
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
          {bio.data ? (
            <Button
              icon={
                bio.data === 'face-id' ? (
                  <ScanFace size={18} strokeWidth={2} />
                ) : (
                  <Fingerprint size={18} strokeWidth={2} />
                )
              }
              loading={unlock.isPending}
              onClick={() => unlock.mutate()}
            >
              {t(`biometric.use.${bio.data}`)}
            </Button>
          ) : (
            <Button
              icon={<KeyRound size={18} strokeWidth={2} />}
              loading={passkey.isPending}
              onClick={() => passkey.mutate()}
            >
              {t('welcome.usePasskey')}
            </Button>
          )}
          <p className="text-center text-caption text-ink-secondary">{t('common.or')}</p>
          <Button
            variant="secondary"
            icon={<Grid3x3 size={18} strokeWidth={2} />}
            onClick={() => setMode('pin')}
          >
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
          {bio.data ? (
            <button
              type="button"
              className="mt-3 w-full text-center text-body font-semibold text-primary"
              onClick={() => {
                setMessage(null);
                setMode('choice');
                unlock.mutate();
              }}
            >
              {t(`biometric.use.${bio.data}`)}
            </button>
          ) : null}
        </div>
      )}

      {message ? (
        <p className="mt-4 text-center text-caption text-destructive" role="alert">
          {t(message.key, message.params ?? {})}
        </p>
      ) : null}

      <div className="mt-auto flex flex-col gap-2 pt-5">
        {
          <section className="rounded-card bg-bg px-4 py-3">
            <button
              type="button"
              className="flex w-full items-center justify-between text-caption font-bold uppercase tracking-wide text-ink-secondary"
              onClick={() => setShowOthers((s) => !s)}
              aria-expanded={showOthers}
            >
              {t('welcome.otherAccounts')} <span aria-hidden>{showOthers ? '▴' : '▾'}</span>
            </button>
            {showOthers ? (
              <ul className="mt-2 flex flex-col gap-2">
                {others.map((o) => (
                  <li key={o.userId}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-3 rounded-button bg-surface px-3 py-2 text-left"
                      onClick={() => {
                        setSelectedId(o.userId);
                        setOnboarding({ targetUserId: o.userId });
                        setMode(canPasskey(o) ? 'choice' : 'pin');
                        setMessage(null);
                        setShowOthers(false);
                      }}
                    >
                      <UserRound
                        size={20}
                        strokeWidth={1.75}
                        className="shrink-0 text-ink-secondary"
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body font-semibold">
                          {o.firstName} {o.lastName}
                        </span>
                        <span className="block truncate text-caption text-ink-secondary">
                          {o.roles.map((r) => ROLE_LABEL[r] ?? r).join(' · ')}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
                <li>
                  <button
                    type="button"
                    className="w-full rounded-button px-3 py-2 text-body font-semibold text-primary"
                    onClick={addAccount}
                  >
                    <Plus
                      size={16}
                      strokeWidth={2}
                      className="mr-1 inline align-[-3px]"
                      aria-hidden
                    />
                    {t('accounts.add')}
                  </button>
                </li>
              </ul>
            ) : null}
          </section>
        }
        <Button variant="ghost" onClick={() => forget.mutate()}>
          {t('welcome.notMe')}
        </Button>
      </div>
    </main>
  );
}
