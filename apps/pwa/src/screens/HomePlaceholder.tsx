import { Button } from '@bazila/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { getAccessToken, setAccessToken } from '../lib/session.js';
import { avatarSrc, getMe } from '../lib/users-api.js';
import { resetOnboarding } from '../onboarding/store.js';
import { forgetDevice } from '../lib/session-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** Accueil provisoire : affiche le profil créé en attendant les accueils par rôle. */
export function HomePlaceholder() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const me = useQuery({
    queryKey: ['me'],
    queryFn: getMe,
    enabled: Boolean(getAccessToken()),
    retry: 0,
  });
  const src = avatarSrc(me.data?.avatarUrl ?? null);

  return (
    <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
      <ScreenHeader title={t('home.title')} />
      <section className="mt-8 flex flex-col items-center text-center">
        <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-pill bg-primary-soft text-[44px]">
          {src ? (
            <img src={src} alt="" className="h-full w-full object-cover" />
          ) : (
            <span aria-hidden>👋</span>
          )}
        </div>
        <h2 className="mt-4 text-display">
          {t('home.hello')} {me.data?.firstName ?? ''}
        </h2>
        {me.data ? (
          <p className="mt-1 text-body text-ink-secondary">
            {me.data.roles.join(' · ')} · {me.data.phone}
          </p>
        ) : me.isError ? (
          <p className="mt-1 text-body text-destructive">{t('home.sessionLost')}</p>
        ) : null}
        <p className="mt-6 rounded-card bg-bg px-4 py-3 text-caption text-ink-secondary">
          {t('home.comingSoon')}
        </p>
      </section>
      <div className="mt-auto flex flex-col gap-2 pt-5">
        <Button
          variant="secondary"
          icon="↺"
          onClick={async () => {
            await forgetDevice().catch(() => {});
            resetOnboarding();
            setAccessToken(null);
            void navigate({ to: '/onboarding/role' });
          }}
        >
          {t('home.restart')}
        </Button>
      </div>
    </main>
  );
}
