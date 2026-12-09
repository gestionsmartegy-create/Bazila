import { ArrowLeft, Volume2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { canSpeak, speak } from '../lib/speak.js';

interface Props {
  title: string;
  onBack?: () => void;
  right?: ReactNode;
  /** Texte lu par le bouton vocal (par défaut : le titre de l'écran). */
  listen?: string;
}

/** En-tête d'écran : retour, titre, bouton vocal (ou action à droite). */
export function ScreenHeader({ title, onBack, right, listen }: Props) {
  const { t, i18n } = useTranslation();
  return (
    <header className="mt-4 flex items-center gap-3">
      {onBack ? (
        <button
          type="button"
          aria-label={t('common.back')}
          onClick={onBack}
          className="flex h-iconbtn w-iconbtn shrink-0 items-center justify-center rounded-pill bg-bg"
        >
          <ArrowLeft size={20} strokeWidth={1.75} aria-hidden />
        </button>
      ) : null}
      <h1 className="line-clamp-2 min-w-0 flex-1 text-title1">{title}</h1>
      <div className="shrink-0">
        {right ??
          (canSpeak() ? (
            <button
              type="button"
              aria-label={t('common.listen')}
              onClick={() => speak(listen ?? title, i18n.language)}
              className="flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-surface text-ink-secondary shadow-card"
            >
              <Volume2 size={20} strokeWidth={1.75} aria-hidden />
            </button>
          ) : null)}
      </div>
    </header>
  );
}
