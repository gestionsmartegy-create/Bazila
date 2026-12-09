import { Plus, UserRound } from 'lucide-react';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { forgetAccount, getRememberedAccounts } from '../lib/session-api.js';
import { getAccessToken, setAccessToken } from '../lib/session.js';
import { avatarSrc, getMe } from '../lib/users-api.js';
import { resetOnboarding, setOnboarding } from '../onboarding/store.js';

const ROLE_LABEL: Record<string, string> = {
  producteur: 'Producteur',
  acheteur: 'Acheteur',
  franchise: 'Franchisé',
  admin: 'Admin',
  agent: 'Agent',
};

/** US-AUTH-007 · Mes comptes : comptes mémorisés sur ce téléphone, bascule, ajout, déconnexion totale. */
export function AccountsScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const accounts = useQuery({
    queryKey: ['remembered'],
    queryFn: getRememberedAccounts,
    staleTime: 0,
  });
  const me = useQuery({ queryKey: ['me'], queryFn: getMe, enabled: Boolean(getAccessToken()) });
  const [confirm, setConfirm] = useState(false);

  const logoutAll = useMutation({
    mutationFn: () => forgetAccount(),
    onSettled: () => {
      resetOnboarding();
      setAccessToken(null);
      void qc.invalidateQueries({ queryKey: ['remembered'] });
      void navigate({ to: '/onboarding/role', replace: true });
    },
  });

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader title={t('accounts.title')} onBack={() => void navigate({ to: '/home' })} />
      <ul className="mt-6 flex flex-col gap-cardgap">
        {(accounts.data ?? []).map((a) => {
          const isActive = a.userId === me.data?.id;
          const src = avatarSrc(a.avatarUrl);
          return (
            <li
              key={a.userId}
              className={`flex items-center gap-3 rounded-card px-4 py-3 ${isActive ? 'bg-primary-soft' : 'bg-bg'}`}
            >
              <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-pill bg-surface">
                {src ? (
                  <img src={src} alt="" className="h-full w-full object-cover" />
                ) : (
                  <UserRound
                    size={24}
                    strokeWidth={1.5}
                    className="text-ink-secondary"
                    aria-hidden
                  />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-body font-bold">
                  {a.firstName} {a.lastName}
                </p>
                <p className="truncate text-caption text-ink-secondary">
                  {a.roles.map((r) => ROLE_LABEL[r] ?? r).join(' · ')} · {a.maskedPhone}
                </p>
              </div>
              {isActive ? (
                <span className="rounded-pill bg-primary px-2.5 py-1 text-badge text-white">
                  {t('accounts.active')}
                </span>
              ) : (
                <button
                  type="button"
                  className="rounded-pill bg-surface px-3 py-2 text-caption font-bold text-primary ring-1 ring-black/10"
                  onClick={() => {
                    setAccessToken(null);
                    setOnboarding({ targetUserId: a.userId });
                    void navigate({ to: '/', replace: true });
                  }}
                >
                  {t('accounts.switch')}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-auto flex flex-col gap-2 pt-5">
        <Button
          variant="secondary"
          icon={<Plus size={18} strokeWidth={2} />}
          onClick={() => {
            setAccessToken(null);
            setOnboarding({
              intent: 'add-account',
              phone: null,
              onboardingToken: null,
              isNewUser: null,
              targetUserId: null,
            });
            void navigate({ to: '/onboarding/phone' });
          }}
        >
          {t('accounts.add')}
        </Button>
        {confirm ? (
          <div className="rounded-card bg-destructive-soft px-4 py-3">
            <p className="text-body text-ink">{t('accounts.confirmLogoutAll')}</p>
            <div className="mt-3 flex gap-2">
              <Button variant="secondary" onClick={() => setConfirm(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="destructive"
                loading={logoutAll.isPending}
                onClick={() => logoutAll.mutate()}
              >
                {t('accounts.logoutAll')}
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="ghost" className="!text-destructive" onClick={() => setConfirm(true)}>
            {t('accounts.logoutAll')}
          </Button>
        )}
      </div>
    </main>
  );
}
