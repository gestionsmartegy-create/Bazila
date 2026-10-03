import { Link, useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

/** Barre d'onglets Producteur : Accueil · Produits · Offres · Revenus · Profil. */
export function ProducerTabBar() {
  const { t } = useTranslation();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const tabs = [
    { to: '/home', icon: '🏠', label: t('tabs.home') },
    { to: '/producer/products', icon: '📦', label: t('ptabs.products') },
    { to: '/producer/offers', icon: '🤝', label: t('ptabs.offers') },
    { to: '/producer/revenue', icon: '💰', label: t('ptabs.revenue') },
    { to: '/profile', icon: '👤', label: t('tabs.profile') },
  ] as const;
  return (
    <nav
      className="sticky bottom-0 -mx-page mt-auto border-t border-black/5 bg-surface/95 backdrop-blur safe-bottom"
      aria-label="Navigation producteur"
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
                <span className="text-xl leading-none" aria-hidden>
                  {tab.icon}
                </span>
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
