import { ChartColumn, House, Package, ShoppingBag, User } from 'lucide-react';
import { Link, useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

/** Barre d'onglets Franchisé : Accueil · Commandes · Stock · Rapports · Profil. */
export function FranchiseTabBar() {
  const { t } = useTranslation();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const tabs = [
    { to: '/home', icon: House, label: t('tabs.home') },
    { to: '/franchise/orders', icon: ShoppingBag, label: t('ftabs.orders') },
    { to: '/franchise/stock', icon: Package, label: t('ftabs.stock') },
    { to: '/franchise/reports', icon: ChartColumn, label: t('ftabs.reports') },
    { to: '/profile', icon: User, label: t('tabs.profile') },
  ] as const;
  return (
    <nav
      className="sticky bottom-0 -mx-page mt-auto border-t border-black/5 bg-surface/95 backdrop-blur safe-bottom"
      aria-label="Navigation franchisé"
    >
      <ul className="grid grid-cols-5">
        {tabs.map((tab) => {
          const active = path === tab.to || (tab.to !== '/home' && path.startsWith(tab.to));
          return (
            <li key={tab.to}>
              <Link
                to={tab.to}
                className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${active ? 'text-primary' : 'text-ink-secondary'}`}
                aria-current={active ? 'page' : undefined}
              >
                <tab.icon size={22} strokeWidth={active ? 2.25 : 1.75} aria-hidden />
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
