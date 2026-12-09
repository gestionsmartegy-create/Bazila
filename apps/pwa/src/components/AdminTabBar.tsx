import { ChartColumn, LayoutDashboard, Settings, Users } from 'lucide-react';
import { Link, useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

/** Barre d'onglets Admin : Dashboard · Utilisateurs · Rapports · Paramètres. */
export function AdminTabBar() {
  const { t } = useTranslation();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const tabs = [
    { to: '/home', icon: LayoutDashboard, label: t('atabs.dashboard') },
    { to: '/admin/users', icon: Users, label: t('atabs.users') },
    { to: '/admin/reports', icon: ChartColumn, label: t('atabs.reports') },
    { to: '/admin/settings', icon: Settings, label: t('atabs.settings') },
  ] as const;
  return (
    <nav
      className="sticky bottom-0 -mx-page mt-auto border-t border-black/5 bg-surface/95 backdrop-blur safe-bottom"
      aria-label="Navigation administration"
    >
      <ul className="grid grid-cols-4">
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
