import { OnboardingRole } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

const ICONS: Record<OnboardingRole, string> = { producteur: '🌾', acheteur: '🛒', franchise: '🏪' };

/** US-ONB-002 · Choix du profil : trois cartes radio, CTA désactivé tant que rien n'est choisi. */
export function ChooseRole({ onContinue }: { onContinue: (role: OnboardingRole) => void }) {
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
          className="flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-gold-soft text-gold"
        >
          🔊
        </button>
      </header>

      <fieldset className="mt-8 flex flex-col gap-cardgap">
        <legend className="sr-only">{t('onboarding.whoAreYou')}</legend>
        {OnboardingRole.options.map((r) => {
          const selected = role === r;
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
              <span className="text-[32px]" aria-hidden>
                {ICONS[r]}
              </span>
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
      </div>
    </main>
  );
}
