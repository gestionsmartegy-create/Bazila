import { Fingerprint, KeyRound, ScanFace } from 'lucide-react';
import { Button } from '@bazila/ui';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import {
  biometricKind,
  enableBiometric,
  setDeclined,
  takeHeldPin,
  type BiometricKind,
} from '../lib/biometric.js';
import { isNative } from '../lib/platform.js';
import { platformAuthenticatorAvailable, registerPasskey } from '../lib/session-api.js';

/**
 * US-AUTH-003 · Activer la connexion par empreinte / Face ID. Ignorable.
 * Web : passkey. Apps : biométrie native du téléphone (US-MOB-005).
 */
export function PasskeySetupScreen() {
  return isNative() ? <NativeBiometricSetup /> : <WebPasskeySetup />;
}

/** US-MOB-005 · Proposé juste après un PIN validé, qu'on garde en mémoire le temps de l'activer. */
function NativeBiometricSetup() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const [held] = useState(takeHeldPin);
  const [kind, setKind] = useState<BiometricKind | null | undefined>(undefined);
  const done = () => void navigate({ to: '/home', replace: true });

  useEffect(() => {
    if (!held) return done();
    void biometricKind().then((k) => {
      setKind(k);
      if (!k) done(); // pas de capteur, ou empreinte non enregistrée : étape sautée
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enroll = useMutation({
    mutationFn: () => enableBiometric(held!.userId, held!.pin),
    onSuccess: done,
  });
  if (!held || !kind) return null;

  return (
    <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
      <ScreenHeader title={t('biometric.title')} />
      <section className="mt-10 flex flex-col items-center text-center">
        <div
          className="flex h-28 w-28 items-center justify-center rounded-pill bg-primary-soft text-primary"
          aria-hidden
        >
          {kind === 'face-id' ? (
            <ScanFace size={40} strokeWidth={1.5} />
          ) : (
            <Fingerprint size={40} strokeWidth={1.5} />
          )}
        </div>
        <h2 className="mt-6 text-title1">{t(`biometric.heading.${kind}`)}</h2>
        <p className="mt-2 text-body text-ink-secondary">{t('biometric.subtitle')}</p>
        {enroll.isError ? (
          <p className="mt-4 text-caption text-destructive" role="alert">
            {t('biometric.failed')}
          </p>
        ) : null}
      </section>
      <div className="mt-auto flex flex-col gap-2 pt-5">
        <Button loading={enroll.isPending} onClick={() => enroll.mutate()}>
          {t(`biometric.cta.${kind}`)}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setDeclined(held.userId, true);
            done();
          }}
        >
          {t('biometric.skip')}
        </Button>
      </div>
    </main>
  );
}

function WebPasskeySetup() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const [available, setAvailable] = useState<boolean | null>(null);
  const done = () => void navigate({ to: '/home', replace: true });

  useEffect(() => {
    void platformAuthenticatorAvailable().then((ok) => {
      setAvailable(ok);
      if (!ok) done(); // pas de capteur : étape sautée sans erreur
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enroll = useMutation({ mutationFn: registerPasskey, onSuccess: done });
  if (available !== true) return null;

  return (
    <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
      <ScreenHeader title={t('passkey.title')} />
      <section className="mt-10 flex flex-col items-center text-center">
        <div
          className="flex h-28 w-28 items-center justify-center rounded-pill bg-primary-soft text-primary"
          aria-hidden
        >
          <KeyRound size={40} strokeWidth={1.5} />
        </div>
        <h2 className="mt-6 text-title1">{t('passkey.heading')}</h2>
        <p className="mt-2 text-body text-ink-secondary">{t('passkey.subtitle')}</p>
        {enroll.isError ? (
          <p className="mt-4 text-caption text-destructive" role="alert">
            {t('passkey.errors.failed')}
          </p>
        ) : null}
      </section>
      <div className="mt-auto flex flex-col gap-2 pt-5">
        <Button
          icon={<KeyRound size={18} strokeWidth={2} />}
          loading={enroll.isPending}
          onClick={() => enroll.mutate()}
        >
          {t('passkey.cta')}
        </Button>
        <Button variant="ghost" onClick={done}>
          {t('passkey.skip')}
        </Button>
      </div>
    </main>
  );
}
