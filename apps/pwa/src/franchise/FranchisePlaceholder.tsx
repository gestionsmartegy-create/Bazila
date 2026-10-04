import { useTranslation } from 'react-i18next';
import { FranchiseTabBar } from '../components/FranchiseTabBar.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** Commandes, stock et rapports du kiosque arrivent avec les commandes (US-FRA-002/003/004). */
export function FranchisePlaceholder({ kind }: { kind: 'orders' | 'stock' | 'reports' }) {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  return (
    <main className="flex h-full flex-col bg-bg px-page safe-top">
      <ScreenHeader title={t(`ftabs.${kind}`)} />
      <div className="mt-16 text-center text-ink-secondary">
        <p className="text-4xl" aria-hidden>
          {kind === 'orders' ? '🛍️' : kind === 'stock' ? '📦' : '📊'}
        </p>
        <p className="mt-2 text-body">{t(`fplaceholder.${kind}`)}</p>
      </div>
      <FranchiseTabBar />
    </main>
  );
}
