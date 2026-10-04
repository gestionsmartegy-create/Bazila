import { useTranslation } from 'react-i18next';
import { AdminTabBar } from '../components/AdminTabBar.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** US-ADM-002 / US-ADM-004 : rapports et litiges arrivent avec les commandes. */
export function AdminReportsPlaceholder() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  return (
    <main className="flex h-full flex-col bg-bg px-page safe-top">
      <ScreenHeader title={t('atabs.reports')} />
      <div className="mt-16 text-center text-ink-secondary">
        <p className="text-4xl" aria-hidden>
          📊
        </p>
        <p className="mt-2 text-body">{t('areports.soon')}</p>
      </div>
      <AdminTabBar />
    </main>
  );
}
