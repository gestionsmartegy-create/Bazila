import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
  title: string;
  onBack?: () => void;
  right?: ReactNode;
}

/** En-tête d'écran : retour, titre, bouton vocal 🔊 (ou action à droite). */
export function ScreenHeader({ title, onBack, right }: Props) {
  const { t } = useTranslation();
  return (
    <header className="mt-4 flex items-center gap-3">
      {onBack ? (
        <button
          type="button"
          aria-label={t('common.back')}
          onClick={onBack}
          className="flex h-iconbtn w-iconbtn shrink-0 items-center justify-center rounded-pill bg-bg text-xl"
        >
          ←
        </button>
      ) : null}
      <h1 className="truncate text-title1">{title}</h1>
      <div className="ml-auto shrink-0">
        {right ?? (
          <button
            type="button"
            aria-label={t('common.listen')}
            className="flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-gold-soft text-gold"
          >
            🔊
          </button>
        )}
      </div>
    </header>
  );
}
