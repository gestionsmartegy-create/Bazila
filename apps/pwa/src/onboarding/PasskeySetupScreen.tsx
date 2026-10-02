import { Button } from '@bazila/ui';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { platformAuthenticatorAvailable, registerPasskey } from '../lib/session-api.js';

/** US-AUTH-003 · Activer la connexion par empreinte / Face ID (passkey). Ignorable. */
export function PasskeySetupScreen() {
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
          className="flex h-28 w-28 items-center justify-center rounded-pill bg-primary-soft text-[56px]"
          aria-hidden
        >
          🔐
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
        <Button icon="🔐" loading={enroll.isPending} onClick={() => enroll.mutate()}>
          {t('passkey.cta')}
        </Button>
        <Button variant="ghost" onClick={done}>
          {t('passkey.skip')}
        </Button>
      </div>
    </main>
  );
}
