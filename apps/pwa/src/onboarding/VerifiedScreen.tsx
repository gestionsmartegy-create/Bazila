import { maskPhone } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { InstallSheet } from '../components/InstallSheet.js';
import { installMode, isSnoozed } from '../lib/install.js';
import { resetOnboarding, useOnboarding } from './store.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/**
 * Numéro vérifié : première action réussie, donc moment choisi pour proposer l'installation (US-ONB-006).
 * « Continuer » mène à la création du profil (US-ONB-005, à venir) ou à l'accueil.
 */
export function VerifiedScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const { phone, isNewUser, intent } = useOnboarding();
  const next = () => {
    if (isNewUser) return '/onboarding/profile' as const;
    if (intent === 'forgot' || intent === 'unlock') return '/onboarding/pin' as const;
    return '/onboarding/pin-login' as const;
  };
  const [showInstall, setShowInstall] = useState(false);

  useEffect(() => {
    if (!phone) {
      void navigate({ to: '/onboarding/phone', replace: true });
      return;
    }
    if (installMode() !== 'unavailable' && !isSnoozed()) {
      const id = setTimeout(() => setShowInstall(true), 600);
      return () => clearTimeout(id);
    }
  }, [phone, navigate]);

  return (
    <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
      <section className="mt-16 flex flex-col items-center text-center">
        <div
          className="flex h-24 w-24 items-center justify-center rounded-pill bg-primary-soft text-[48px]"
          aria-hidden
        >
          ✅
        </div>
        <h1 className="mt-6 text-display">{t('verified.title')}</h1>
        <p className="mt-2 text-body text-ink-secondary">
          {t('verified.subtitle')}{' '}
          <strong className="whitespace-nowrap text-ink">{phone ? maskPhone(phone) : ''}</strong>
        </p>
        <p className="mt-6 rounded-card bg-bg px-4 py-3 text-caption text-ink-secondary">
          {isNewUser
            ? t('verified.nextNew')
            : intent === 'forgot' || intent === 'unlock'
              ? t('verified.nextReset')
              : t('verified.nextExisting')}
        </p>
      </section>

      <div className="mt-auto flex flex-col gap-2 pt-5">
        <Button icon="›" onClick={() => void navigate({ to: next() })}>
          {t('common.continue')}
        </Button>
        {installMode() !== 'unavailable' ? (
          <Button variant="secondary" icon="⤓" onClick={() => setShowInstall(true)}>
            {t('install.open')}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          onClick={() => {
            resetOnboarding();
            void navigate({ to: '/onboarding/phone', replace: true });
          }}
        >
          {t('verified.changeNumber')}
        </Button>
      </div>

      <InstallSheet open={showInstall} onClose={() => setShowInstall(false)} />
    </main>
  );
}
