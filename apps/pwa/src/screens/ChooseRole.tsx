import { ShoppingCart, Sprout, Store, Volume2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { OnboardingRole } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

const ICONS: Record<OnboardingRole, LucideIcon> = {
  producteur: Sprout,
  acheteur: ShoppingCart,
  franchise: Store,
};

/**
 * US-ONB-002 · Choix du profil : trois cartes radio, CTA désactivé tant que rien n'est choisi.
 * « Découvrir sans compte » ouvre le catalogue en visiteur (App Store 5.1.1(v) : le compte n'est
 * exigé que pour le panier, la commande et les espaces producteur / franchisé).
 */
export function ChooseRole({
  onContinue,
  onBrowse,
}: {
  onContinue: (role: OnboardingRole) => void;
  onBrowse?: () => void;
}) {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const [role, setRole] = useState<OnboardingRole | null>(null);

  return (
    <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
      <header className="mt-8 flex items-start justify-between">
        <div>
          <h1 className="text-display">{t('onboarding.welcome')}</h1>
          <p className="mt-1 text-body text-ink-secondary">{t('onboarding.whoAreYou')}</p>
        </div>
        <button
          type="button"
          aria-label={t('common.listen')}
          className="flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-surface text-ink-secondary shadow-card"
        >
          <Volume2 size={20} strokeWidth={1.75} aria-hidden />
        </button>
      </header>

      <fieldset className="mt-8 flex flex-col gap-cardgap">
        <legend className="sr-only">{t('onboarding.whoAreYou')}</legend>
        {OnboardingRole.options.map((r) => {
          const selected = role === r;
          const Icon = ICONS[r];
          return (
            <label
              key={r}
              className={`flex min-h-[80px] cursor-pointer items-center gap-4 rounded-card border-2 bg-bg px-4 py-3 transition-colors ${
                selected ? 'border-primary bg-primary-soft' : 'border-transparent'
              }`}
            >
              <input
                type="radio"
                name="role"
                value={r}
                className="sr-only"
                checked={selected}
                onChange={() => setRole(r)}
              />
              <Icon size={32} strokeWidth={1.5} className="shrink-0 text-primary" aria-hidden />
              <span className="flex-1">
                <span className="block text-title2">{t(`onboarding.roles.${r}.title`)}</span>
                <span className="block text-body text-ink-secondary">
                  {t(`onboarding.roles.${r}.subtitle`)}
                </span>
              </span>
              <span
                aria-hidden
                className={`h-6 w-6 rounded-pill border-2 ${selected ? 'border-primary bg-primary' : 'border-black/20'}`}
              />
            </label>
          );
        })}
      </fieldset>

      <div className="mt-auto pt-6">
        <Button icon="›" disabled={!role} onClick={() => role && onContinue(role)}>
          {t('common.continue')}
        </Button>
        {onBrowse && (
          <button
            type="button"
            onClick={onBrowse}
            className="mt-2 min-h-[48px] w-full text-body font-semibold text-primary"
          >
            {t('onboarding.browse')}
          </button>
        )}
      </div>
    </main>
  );
}
