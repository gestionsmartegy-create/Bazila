import {
  ArrowLeftRight,
  Bell,
  CircleHelp,
  House,
  IdCard,
  Lock,
  Map,
  MapPin,
  Pencil,
  ShieldCheck,
  UserRound,
  Users,
} from 'lucide-react';
import { Button } from '@bazila/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ListRow, Section } from '../components/ListRow.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { getActiveRole } from '../lib/active-role.js';
import { getStats } from '../lib/profile-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { forgetAccount } from '../lib/session-api.js';
import { setAccessToken } from '../lib/session.js';
import { avatarSrc, getMe } from '../lib/users-api.js';
import { resetOnboarding } from '../onboarding/store.js';

const ROLE_CHIP: Record<string, string> = {
  producteur: 'Producteur',
  acheteur: 'Acheteur',
  franchise: 'Franchisé',
  admin: 'Admin',
  agent: 'Agent',
};
const REGION_LABEL: Record<string, string> = {
  dakar: 'Dakar',
  thies: 'Thiès',
  'saint-louis': 'Saint-Louis',
  louga: 'Louga',
  kaolack: 'Kaolack',
  fatick: 'Fatick',
  kaffrine: 'Kaffrine',
  diourbel: 'Diourbel',
  tambacounda: 'Tambacounda',
  kedougou: 'Kédougou',
  kolda: 'Kolda',
  sedhiou: 'Sédhiou',
  ziguinchor: 'Ziguinchor',
  matam: 'Matam',
};

/** US-PROF-001 · Mon profil : en-tête, compteurs, réglages, déconnexion. */
export function ProfileHomeScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const stats = useQuery({ queryKey: ['me', 'stats'], queryFn: getStats });
  const [confirm, setConfirm] = useState(false);
  const u = me.data;
  const active = u ? getActiveRole(u.roles) : null;
  const isProducer = u?.roles.includes('producteur');
  const isBuyer = u?.roles.includes('acheteur');
  const src = avatarSrc(u?.avatarUrl ?? null);
  const memberSince = u ? new Date(u.memberSince).getFullYear() : '';
  const location = [u?.commune, u?.region ? REGION_LABEL[u.region] : null]
    .filter(Boolean)
    .join(', ');

  const logout = async () => {
    if (u) await forgetAccount(u.id).catch(() => {});
    resetOnboarding();
    setAccessToken(null);
    void navigate({ to: '/', replace: true });
  };

  if (!u) return <main className="h-full bg-bg" />;

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top safe-bottom">
      <ScreenHeader title={t('profileHome.title')} onBack={() => void navigate({ to: '/home' })} />

      <section className="mt-5 rounded-card bg-surface p-5 shadow-card">
        <div className="flex items-center gap-4">
          <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-pill bg-primary-soft text-4xl">
            {src ? (
              <img src={src} alt="" className="h-full w-full object-cover" />
            ) : (
              <UserRound size={36} strokeWidth={1.5} className="text-primary" aria-hidden />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-title1">
              {u.firstName} {u.lastName}
            </h2>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {u.roles.map((r) => (
                <span
                  key={r}
                  className={`rounded-pill px-2.5 py-1 text-badge ${r === active ? 'bg-primary text-white' : 'bg-bg text-ink-secondary'}`}
                >
                  {ROLE_CHIP[r] ?? r}
                </span>
              ))}
            </div>
            {location ? (
              <p className="mt-1 flex items-center gap-1 truncate text-caption text-ink-secondary">
                <MapPin size={14} strokeWidth={1.75} aria-hidden className="shrink-0" /> {location}
              </p>
            ) : null}
          </div>
        </div>
        <div className="mt-5 grid grid-cols-3 divide-x divide-black/5 text-center">
          <div>
            <p className="text-title1">
              {isProducer ? (stats.data?.sales ?? 0) : (stats.data?.purchases ?? 0)}
            </p>
            <p className="text-caption text-ink-secondary">
              {isProducer ? t('profileHome.sales') : t('profileHome.purchases')}
            </p>
          </div>
          <div>
            <p className="text-title1">
              {stats.data?.rating ? `${stats.data.rating.toFixed(1)} ★` : '—'}
            </p>
            <p className="text-caption text-ink-secondary">{t('profileHome.rating')}</p>
          </div>
          <div>
            <p className="text-title1">{memberSince}</p>
            <p className="text-caption text-ink-secondary">{t('profileHome.memberSince')}</p>
          </div>
        </div>
      </section>

      {u.deletionRequestedAt ? (
        <p className="mt-4 rounded-card bg-destructive-soft px-4 py-3 text-caption text-destructive">
          {t('privacy.deletionPending')}
        </p>
      ) : null}

      <Section title={t('profileHome.account')}>
        <ListRow
          icon={<Pencil size={20} strokeWidth={1.75} className="text-ink-secondary" />}
          title={t('profileHome.edit')}
          subtitle={t('profileHome.editHint')}
          onClick={() => void navigate({ to: '/profile/edit' })}
        />
        <ListRow
          icon={
            u.kycStatus === 'approved' ? (
              <ShieldCheck size={20} strokeWidth={1.75} className="text-primary" />
            ) : (
              <IdCard size={20} strokeWidth={1.75} className="text-ink-secondary" />
            )
          }
          title={t('profileHome.kyc')}
          subtitle={t(`kyc.status.${u.kycStatus}`)}
          onClick={() => void navigate({ to: '/profile/kyc' })}
        />
        {isProducer ? (
          <ListRow
            icon={<Map size={20} strokeWidth={1.75} className="text-ink-secondary" />}
            title={t('profileHome.farm')}
            subtitle={location || t('profileHome.farmHint')}
            onClick={() => void navigate({ to: '/profile/farm' })}
          />
        ) : null}
        {isBuyer ? (
          <ListRow
            icon={<House size={20} strokeWidth={1.75} className="text-ink-secondary" />}
            title={t('profileHome.addresses')}
            onClick={() => void navigate({ to: '/addresses' })}
          />
        ) : null}
        <ListRow
          icon={<ArrowLeftRight size={20} strokeWidth={1.75} className="text-ink-secondary" />}
          title={t('profileHome.profiles')}
          subtitle={u.roles.map((r) => ROLE_CHIP[r] ?? r).join(' · ')}
          onClick={() => void navigate({ to: '/role' })}
        />
      </Section>

      <Section title={t('profileHome.preferences')}>
        <ListRow
          icon={<Bell size={20} strokeWidth={1.75} className="text-ink-secondary" />}
          title={t('profileHome.notifications')}
          subtitle={t('profileHome.notificationsHint')}
          onClick={() => void navigate({ to: '/profile/notifications' })}
        />
        <ListRow
          icon={<Lock size={20} strokeWidth={1.75} className="text-ink-secondary" />}
          title={t('profileHome.privacy')}
          subtitle={t('profileHome.privacyHint')}
          onClick={() => void navigate({ to: '/profile/privacy' })}
        />
        <ListRow
          icon={<Users size={20} strokeWidth={1.75} className="text-ink-secondary" />}
          title={t('accounts.title')}
          onClick={() => void navigate({ to: '/accounts' })}
        />
      </Section>

      <Section title={t('profileHome.help')}>
        <ListRow
          icon={<CircleHelp size={20} strokeWidth={1.75} className="text-ink-secondary" />}
          title={t('profileHome.helpCenter')}
          subtitle={t('common.comingSoon')}
        />
      </Section>

      <div className="mt-6 pb-4">
        {confirm ? (
          <div className="rounded-card bg-destructive-soft px-4 py-3">
            <p className="text-body">{t('profileHome.confirmLogout')}</p>
            <div className="mt-3 flex gap-2">
              <Button variant="secondary" onClick={() => setConfirm(false)}>
                {t('common.cancel')}
              </Button>
              <Button variant="destructive" onClick={() => void logout()}>
                {t('home.logout')}
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="ghost" className="!text-destructive" onClick={() => setConfirm(true)}>
            {t('home.logout')}
          </Button>
        )}
      </div>
    </main>
  );
}
