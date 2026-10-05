import { useTranslation } from 'react-i18next';
import { applyUpdate, useNeedRefresh } from '../lib/sw-update.js';

/** Bandeau « Nouvelle version disponible » : un tap applique la mise à jour (US-ONB-006). */
export function UpdateBanner() {
  const { t } = useTranslation();
  const show = useNeedRefresh();
  if (!show) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-50 flex justify-center px-page safe-top"
    >
      <div className="mt-2 flex w-full max-w-md items-center gap-3 rounded-card bg-ink px-4 py-3 text-white shadow-card">
        <span className="text-xl" aria-hidden>
          ✨
        </span>
        <p className="flex-1 text-caption">{t('update.available')}</p>
        <button
          type="button"
          onClick={applyUpdate}
          className="rounded-pill bg-primary px-3 py-1.5 text-caption font-bold text-white"
        >
          {t('update.now')}
        </button>
      </div>
    </div>
  );
}
