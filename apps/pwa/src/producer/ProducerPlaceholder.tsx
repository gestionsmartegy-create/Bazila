import { useTranslation } from 'react-i18next';
import { ProducerTabBar } from '../components/ProducerTabBar.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

export function ProducerPlaceholder({ kind }: { kind: 'offers' | 'revenue' }) {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  return (
    <main className="flex h-full flex-col bg-bg px-page safe-top">
      <ScreenHeader title={t(`pplaceholder.${kind}.title`)} />
      <div className="mt-16 text-center text-ink-secondary">
        <p className="text-4xl" aria-hidden>
          {kind === 'offers' ? '🤝' : '💰'}
        </p>
        <p className="mt-2 text-body">{t(`pplaceholder.${kind}.soon`)}</p>
      </div>
      <ProducerTabBar />
    </main>
  );
}
