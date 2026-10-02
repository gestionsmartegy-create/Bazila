import { BrandMark } from '@bazila/ui';
import { useEffect } from 'react';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { useTranslation } from 'react-i18next';

/** US-ONB-001 · Écran de démarrage : marque BAZILA blanche sur fond vert, BAZILA / MARKET. */
export function Splash({
  onDone,
  durationMs = 1500,
}: {
  onDone?: () => void;
  durationMs?: number;
}) {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.brand);
  useEffect(() => {
    if (!onDone) return;
    const id = setTimeout(onDone, durationMs);
    return () => clearTimeout(id);
  }, [onDone, durationMs]);
  return (
    <main className="relative flex h-full flex-col items-center justify-center bg-primary-dark text-white safe-top safe-bottom">
      <BrandMark className="h-32 w-32" aria-hidden />
      <h1 className="mt-4 text-display font-extrabold tracking-[0.08em]">{t('app.name')}</h1>
      <p className="mt-1 text-body uppercase tracking-[0.3em] text-white/80">{t('app.tagline')}</p>
      <span className="absolute bottom-3 right-4 text-[10px] text-white/50" aria-label="version">
        {__APP_VERSION__}
      </span>
      <div className="absolute bottom-16 flex gap-1.5" aria-hidden>
        <span className="h-1.5 w-6 rounded-pill bg-white" />
        <span className="h-1.5 w-1.5 rounded-pill bg-white/50" />
        <span className="h-1.5 w-1.5 rounded-pill bg-white/50" />
      </div>
    </main>
  );
}
