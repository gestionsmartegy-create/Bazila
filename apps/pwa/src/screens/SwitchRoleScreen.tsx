import {
  ArrowLeftRight,
  BriefcaseBusiness,
  Shield,
  ShoppingCart,
  Sprout,
  Store,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Role } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { getActiveRole, setActiveRole } from '../lib/active-role.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { addRole, getFranchiseRequest, requestFranchise } from '../lib/session-api.js';
import { getMe } from '../lib/users-api.js';

const META: Record<string, { icon: LucideIcon; label: string; verb: string; desc: string }> = {
  producteur: {
    icon: Sprout,
    label: 'Producteur',
    verb: 'Je vends',
    desc: 'Publiez vos produits, recevez des offres et gérez vos ventes.',
  },
  acheteur: {
    icon: ShoppingCart,
    label: 'Acheteur',
    verb: "J'achète",
    desc: 'Parcourez le catalogue, commandez et négociez en gros.',
  },
  franchise: {
    icon: Store,
    label: 'Franchisé',
    verb: 'Je gère un kiosque',
    desc: 'Click & Collect, stock et rapports de votre kiosque.',
  },
  admin: {
    icon: Shield,
    label: 'Admin',
    verb: "J'administre",
    desc: 'Validation KYC, utilisateurs, paramètres de la plateforme.',
  },
  agent: {
    icon: BriefcaseBusiness,
    label: 'Agent',
    verb: 'Je suis agent terrain',
    desc: 'Accompagnement des producteurs et des kiosques.',
  },
};

/** US-AUTH-006 · Changer de profil : rôle actif, bascule en 2 taps, devenir franchisé. */
export function SwitchRoleScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const franchise = useQuery({ queryKey: ['franchise-request'], queryFn: getFranchiseRequest });
  const roles = me.data?.roles ?? [];
  const active = getActiveRole(roles);
  const other: Role | null =
    active === 'producteur' ? 'acheteur' : active === 'acheteur' ? 'producteur' : null;

  const switchTo = useMutation({
    mutationFn: async (role: Role) => {
      if (!roles.includes(role) && (role === 'producteur' || role === 'acheteur'))
        await addRole(role);
      setActiveRole(role);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['me'] });
      void navigate({ to: '/home', replace: true });
    },
  });
  const askFranchise = useMutation({
    mutationFn: () => requestFranchise(),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['franchise-request'] }),
  });

  if (!me.data) return <main className="h-full bg-surface" />;

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader title={t('role.title')} onBack={() => void navigate({ to: '/home' })} />
      <p className="mt-6 text-caption uppercase tracking-wide text-ink-secondary">
        {t('role.connectedAs')}
      </p>
      <p className="text-title2">
        {me.data.firstName} {me.data.lastName}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-cardgap">
        {(['producteur', 'acheteur'] as const).map((r) => {
          const on = active === r;
          const Icon = META[r]!.icon;
          return (
            <button
              key={r}
              type="button"
              onClick={() => !on && switchTo.mutate(r)}
              className={`flex flex-col items-start gap-1 rounded-card border-2 px-4 py-4 text-left ${on ? 'border-primary bg-primary-soft' : 'border-transparent bg-bg'}`}
              aria-pressed={on}
            >
              <Icon size={28} strokeWidth={1.5} className="text-primary" aria-hidden />
              <span className="text-title2">{META[r]!.label}</span>
              <span className="text-caption text-ink-secondary">{META[r]!.verb}</span>
            </button>
          );
        })}
      </div>

      {active ? (
        <section className="mt-5 rounded-card bg-primary-soft px-4 py-4">
          <p className="text-body font-bold text-primary-dark">
            {t('role.activeMode', { role: META[active]?.label ?? active })}
          </p>
          <p className="mt-1 text-caption text-ink-secondary">{META[active]?.desc}</p>
        </section>
      ) : null}

      {!roles.includes('franchise') ? (
        <section className="mt-5 flex items-center gap-3 rounded-card bg-bg px-4 py-4">
          <Store size={28} strokeWidth={1.5} className="shrink-0 text-ink-secondary" aria-hidden />
          <div className="flex-1">
            <p className="text-body font-bold">{t('role.becomeFranchise')}</p>
            <p className="text-caption text-ink-secondary">
              {franchise.data?.status === 'pending'
                ? t('role.franchisePending')
                : franchise.data?.status === 'rejected'
                  ? t('role.franchiseRejected')
                  : t('role.franchiseHint')}
            </p>
          </div>
          {franchise.data?.status !== 'pending' ? (
            <button
              type="button"
              className="rounded-pill bg-primary px-4 py-2 text-caption font-bold text-white"
              onClick={() => askFranchise.mutate()}
              disabled={askFranchise.isPending}
            >
              {t('role.ask')}
            </button>
          ) : null}
        </section>
      ) : null}

      <div className="mt-auto pt-5">
        {other ? (
          <Button
            icon={<ArrowLeftRight size={18} strokeWidth={2} />}
            loading={switchTo.isPending}
            onClick={() => switchTo.mutate(other)}
          >
            {t('role.switchTo', { role: META[other]!.label })}
          </Button>
        ) : null}
      </div>
    </main>
  );
}
