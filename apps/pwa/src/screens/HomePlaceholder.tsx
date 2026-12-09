import { ArrowLeftRight, UserRound, Users } from 'lucide-react';
import { Button } from '@bazila/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { getAccessToken, setAccessToken } from '../lib/session.js';
import { avatarSrc, getMe } from '../lib/users-api.js';
import { resetOnboarding } from '../onboarding/store.js';
import { forgetAccount } from '../lib/session-api.js';
import { getActiveRole } from '../lib/active-role.js';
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
  const active = me.data ? getActiveRole(me.data.roles) : null;

  return (
    <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
      <ScreenHeader title={t('home.title')} />
      <section className="mt-8 flex flex-col items-center text-center">
        <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-pill bg-primary-soft">
          {src ? (
            <img src={src} alt="" className="h-full w-full object-cover" />
          ) : (
            <UserRound size={40} strokeWidth={1.5} className="text-primary" aria-hidden />
          )}
        </div>
        <h2 className="mt-4 text-display">
          {t('home.hello')} {me.data?.firstName ?? ''}
        </h2>
        {me.data ? (
          <p className="mt-1 text-body text-ink-secondary">
            {t('home.activeRole')} <strong className="text-ink">{active}</strong> · {me.data.phone}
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
          icon={<UserRound size={18} strokeWidth={2} />}
          onClick={() => void navigate({ to: '/profile' })}
        >
          {t('home.profile')}
        </Button>
        <Button
          variant="secondary"
          icon={<ArrowLeftRight size={18} strokeWidth={2} />}
          onClick={() => void navigate({ to: '/role' })}
        >
          {t('home.switchRole')}
        </Button>
        <Button
          variant="secondary"
          icon={<Users size={18} strokeWidth={2} />}
          onClick={() => void navigate({ to: '/accounts' })}
        >
          {t('home.accounts')}
        </Button>
        <Button
          variant="ghost"
          onClick={async () => {
            if (me.data) await forgetAccount(me.data.id).catch(() => {});
            resetOnboarding();
            setAccessToken(null);
            void navigate({ to: '/', replace: true });
          }}
        >
          {t('home.logout')}
        </Button>
      </div>
    </main>
  );
}
