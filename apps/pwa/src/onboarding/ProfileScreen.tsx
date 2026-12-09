import { Camera, ShoppingCart, Sprout, Store } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { LANGUAGE_LABELS, Language, type OnboardingRole } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import i18n, { persistLanguage } from '../i18n/index.js';
import { ApiError } from '../lib/api.js';
import { compressAvatar } from '../lib/image.js';
import { setAccessToken } from '../lib/session.js';
import { register, uploadAvatar } from '../lib/users-api.js';
import { useOnboarding } from './store.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

const ROLE_ICON: Record<OnboardingRole, LucideIcon> = {
  producteur: Sprout,
  acheteur: ShoppingCart,
  franchise: Store,
};

/** US-ONB-005 · Créer mon profil minimal : photo (optionnelle), prénom, nom, langue. */
export function ProfileScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const { onboardingToken, role } = useOnboarding();
  const RoleIcon = ROLE_ICON[role ?? 'acheteur'];
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [language, setLanguage] = useState<Language>((i18n.language as Language) || 'fr');
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!onboardingToken) void navigate({ to: '/onboarding/phone', replace: true });
  }, [onboardingToken, navigate]);

  const valid = firstName.trim().length >= 2 && lastName.trim().length >= 2;

  const submit = useMutation({
    mutationFn: async () => {
      const r = await register(onboardingToken!, {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        language,
        role: role ?? 'acheteur',
      });
      setAccessToken(r.accessToken);
      if (photo) {
        try {
          await uploadAvatar(photo.blob);
        } catch {
          /* la photo est optionnelle : on continue, l'utilisateur pourra la rajouter (US-PROF-002) */
        }
      }
      return r;
    },
    onSuccess: () => void navigate({ to: '/onboarding/pin', replace: true }),
  });

  const pickLanguage = (l: Language) => {
    setLanguage(l);
    persistLanguage(l);
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const blob = await compressAvatar(f);
    if (photo) URL.revokeObjectURL(photo.url);
    setPhoto({ blob, url: URL.createObjectURL(blob) });
  };

  const errorKey =
    submit.error instanceof ApiError && submit.error.status === 409
      ? 'profile.errors.exists'
      : submit.error instanceof ApiError && submit.error.status === 401
        ? 'profile.errors.expired'
        : submit.error
          ? 'phone.errors.network'
          : null;

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('profile.title')}
        onBack={() => void navigate({ to: '/onboarding/verified' })}
      />

      <section className="mt-6 flex flex-col items-center text-center">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          aria-label={t('profile.photoCta')}
          className="relative flex h-28 w-28 items-center justify-center overflow-hidden rounded-pill bg-primary-soft text-primary"
        >
          {photo ? (
            <img src={photo.url} alt="" className="h-full w-full object-cover" />
          ) : (
            <RoleIcon size={40} strokeWidth={1.5} aria-hidden />
          )}
          <span
            className="absolute bottom-0 right-0 flex h-9 w-9 items-center justify-center rounded-pill bg-primary text-white shadow-card"
            aria-hidden
          >
            <Camera size={18} strokeWidth={2} />
          </span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="user"
          className="hidden"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        <h2 className="mt-4 text-title2">{t('profile.photoTitle')}</h2>
        <p className="text-caption text-ink-secondary">{t('profile.photoHint')}</p>
      </section>

      <form
        className="mt-6 flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) submit.mutate();
        }}
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-caption uppercase tracking-wide text-ink-secondary">
            {t('profile.firstName')}
          </span>
          <input
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            autoComplete="given-name"
            autoCapitalize="words"
            maxLength={60}
            required
            minLength={2}
            className="h-listitem rounded-card bg-bg px-4 text-body outline-none ring-primary focus:ring-2"
            placeholder="Modou"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption uppercase tracking-wide text-ink-secondary">
            {t('profile.lastName')}
          </span>
          <input
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            autoComplete="family-name"
            autoCapitalize="words"
            maxLength={60}
            required
            minLength={2}
            className="h-listitem rounded-card bg-bg px-4 text-body outline-none ring-primary focus:ring-2"
            placeholder="Diallo"
          />
        </label>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-caption uppercase tracking-wide text-ink-secondary">
            {t('profile.language')}
          </legend>
          <div className="flex flex-wrap gap-2">
            {Language.options.map((l) => {
              const selected = l === language;
              return (
                <label
                  key={l}
                  className={`cursor-pointer rounded-pill px-4 py-2.5 text-body font-semibold transition-colors ${
                    selected ? 'bg-primary text-white' : 'bg-bg text-ink'
                  }`}
                >
                  <input
                    type="radio"
                    name="language"
                    value={l}
                    checked={selected}
                    onChange={() => pickLanguage(l)}
                    className="sr-only"
                  />
                  {LANGUAGE_LABELS[l]}
                </label>
              );
            })}
          </div>
          <p className="text-caption text-ink-secondary">{t('profile.languageHint')}</p>
        </fieldset>

        {errorKey ? (
          <p className="text-caption text-destructive" role="alert">
            {t(errorKey)}
          </p>
        ) : null}

        <div className="mt-auto pt-4">
          <Button type="submit" icon="›" disabled={!valid} loading={submit.isPending}>
            {t('common.next')}
          </Button>
        </div>
      </form>
    </main>
  );
}
