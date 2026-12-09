import { Handshake, House, Package, Receipt, User } from 'lucide-react';
import { Link, useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

/** Barre d'onglets Producteur : Accueil · Produits · Offres · Revenus · Profil. */
export function ProducerTabBar() {
  const { t } = useTranslation();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const tabs = [
    { to: '/home', icon: House, label: t('tabs.home') },
    { to: '/producer/products', icon: Package, label: t('ptabs.products') },
    { to: '/producer/offers', icon: Handshake, label: t('ptabs.offers') },
    { to: '/producer/orders', icon: Receipt, label: t('ptabs.sales') },
    { to: '/profile', icon: User, label: t('tabs.profile') },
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
