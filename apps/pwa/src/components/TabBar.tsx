import { House, Package, Search, ShoppingCart, User } from 'lucide-react';
import { Link, useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useCartCount } from '../catalog/cart-store.js';

/** Barre d'onglets Acheteur : Accueil · Chercher · Panier · Commandes · Profil (design system). */
export function TabBar() {
  const { t } = useTranslation();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const n = useCartCount();
  const tabs = [
    { to: '/home', icon: House, label: t('tabs.home') },
    { to: '/search', icon: Search, label: t('tabs.search') },
    { to: '/cart', icon: ShoppingCart, label: t('tabs.cart'), badge: n },
    { to: '/orders', icon: Package, label: t('tabs.orders') },
    { to: '/profile', icon: User, label: t('tabs.profile') },
  ] as const;
  return (
    <nav
      className="sticky bottom-0 -mx-page mt-auto border-t border-black/5 bg-surface/95 backdrop-blur safe-bottom"
      aria-label="Navigation principale"
    >
      <ul className="grid grid-cols-5">
        {tabs.map((tab) => {
          const active = path === tab.to || (tab.to !== '/home' && path.startsWith(tab.to));
          return (
            <li key={tab.to}>
              <Link
                to={tab.to}
                className={`relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${active ? 'text-primary' : 'text-ink-secondary'}`}
                aria-current={active ? 'page' : undefined}
              >
                <tab.icon size={22} strokeWidth={active ? 2.25 : 1.75} aria-hidden />
                {tab.label}
                {'badge' in tab && tab.badge ? (
                  <span className="absolute right-3 top-0.5 min-w-[18px] rounded-pill bg-destructive px-1 text-center text-[10px] font-bold leading-[18px] text-white">
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
