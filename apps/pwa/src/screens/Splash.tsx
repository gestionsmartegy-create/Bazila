import { useTranslation } from 'react-i18next';

/** US-ONB-001 · Écran de démarrage : logo feuille sur fond vert, BAZILA / MARKET. */
export function Splash() {
  const { t } = useTranslation();
  return (
    <main className="flex h-full flex-col items-center justify-center bg-primary-dark text-white safe-top safe-bottom">
      <div
        className="flex h-24 w-24 items-center justify-center rounded-[28px] bg-white shadow-card"
        aria-hidden
      >
        <svg
          viewBox="0 0 48 48"
          className="h-12 w-12 text-primary-dark"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
        >
          <path d="M14 34c0-12 8-20 22-20 0 14-8 20-22 20Z" />
          <path d="M14 34c4-6 9-10 16-14" />
        </svg>
      </div>
      <h1 className="mt-7 text-display tracking-tight">{t('app.name')}</h1>
      <p className="mt-1 text-body uppercase tracking-[0.3em] text-white/80">{t('app.tagline')}</p>
      <div className="absolute bottom-16 flex gap-1.5" aria-hidden>
        <span className="h-1.5 w-6 rounded-pill bg-white" />
        <span className="h-1.5 w-1.5 rounded-pill bg-white/50" />
        <span className="h-1.5 w-1.5 rounded-pill bg-white/50" />
      </div>
    </main>
  );
}
