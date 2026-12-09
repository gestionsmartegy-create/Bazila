import { Camera, UserRound } from 'lucide-react';
import { LANGUAGE_LABELS, Language } from '@bazila/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { persistLanguage } from '../i18n/index.js';
import { compressAvatar } from '../lib/image.js';
import { patchMe } from '../lib/profile-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { avatarSrc, getMe, uploadAvatar } from '../lib/users-api.js';

/** US-PROF-002 · Modifier mon profil. « Enregistrer » désactivé tant que rien n'a changé. */
export function EditProfileScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const [form, setForm] = useState<{
    firstName: string;
    lastName: string;
    email: string;
    bio: string;
    language: Language;
  } | null>(null);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (me.data && !form)
      setForm({
        firstName: me.data.firstName ?? '',
        lastName: me.data.lastName ?? '',
        email: me.data.email ?? '',
        bio: me.data.bio ?? '',
        language: me.data.language,
      });
  }, [me.data, form]);

  const dirty =
    !!form &&
    !!me.data &&
    (photo !== null ||
      form.firstName !== (me.data.firstName ?? '') ||
      form.lastName !== (me.data.lastName ?? '') ||
      form.email !== (me.data.email ?? '') ||
      form.bio !== (me.data.bio ?? '') ||
      form.language !== me.data.language);
  const valid =
    !!form &&
    form.firstName.trim().length >= 2 &&
    form.lastName.trim().length >= 2 &&
    (form.email === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email));

  const save = useMutation({
    mutationFn: async () => {
      if (!form) return;
      if (photo) await uploadAvatar(photo.blob);
      await patchMe({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim() || null,
        bio: form.bio.trim() || null,
        language: form.language,
      });
      persistLanguage(form.language);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['me'] });
      toast(t('editProfile.saved'));
      void navigate({ to: '/profile' });
    },
  });

  if (!form || !me.data) return <main className="h-full bg-surface" />;
  const src = photo?.url ?? avatarSrc(me.data.avatarUrl);
  const field =
    'h-listitem rounded-card bg-bg px-4 text-body outline-none ring-primary focus:ring-2';

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('editProfile.title')}
        onBack={() => void navigate({ to: '/profile' })}
        right={
          <button
            type="button"
            disabled={!dirty || !valid || save.isPending}
            onClick={() => save.mutate()}
            className="rounded-pill bg-primary px-4 py-2 text-caption font-bold text-white disabled:bg-primary-muted"
          >
            {t('editProfile.save')}
          </button>
        }
      />
      <div className="mt-5 flex justify-center">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          aria-label={t('profile.photoCta')}
          className="relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-pill bg-primary-soft"
        >
          {src ? (
            <img src={src} alt="" className="h-full w-full object-cover" />
          ) : (
            <UserRound size={40} strokeWidth={1.5} className="text-primary" aria-hidden />
          )}
          <span
            className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-pill bg-primary text-white"
            aria-hidden
          >
            <Camera size={16} strokeWidth={2} />
          </span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const blob = await compressAvatar(f);
            setPhoto({ blob, url: URL.createObjectURL(blob) });
          }}
        />
      </div>

      <div className="mt-5 flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-caption uppercase tracking-wide text-ink-secondary">
            {t('profile.firstName')}
          </span>
          <input
            className={field}
            value={form.firstName}
            onChange={(e) => setForm({ ...form, firstName: e.target.value })}
            maxLength={60}
            autoComplete="given-name"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption uppercase tracking-wide text-ink-secondary">
            {t('profile.lastName')}
          </span>
          <input
            className={field}
            value={form.lastName}
            onChange={(e) => setForm({ ...form, lastName: e.target.value })}
            maxLength={60}
            autoComplete="family-name"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption uppercase tracking-wide text-ink-secondary">
            {t('editProfile.phone')}
          </span>
          <input
            className={`${field} text-ink-secondary`}
            value={me.data.phone}
            readOnly
            aria-readonly
          />
          <span className="text-caption text-ink-secondary">{t('editProfile.phoneHint')}</span>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption uppercase tracking-wide text-ink-secondary">
            {t('editProfile.email')}
          </span>
          <input
            className={field}
            type="email"
            inputMode="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            maxLength={120}
            autoComplete="email"
            placeholder="modou@gmail.com"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption uppercase tracking-wide text-ink-secondary">
            {t('editProfile.bio')}
          </span>
          <textarea
            className="min-h-[88px] rounded-card bg-bg px-4 py-3 text-body outline-none ring-primary focus:ring-2"
            value={form.bio}
            onChange={(e) => setForm({ ...form, bio: e.target.value.slice(0, 200) })}
            maxLength={200}
          />
          <span className="text-right text-caption text-ink-secondary">{form.bio.length}/200</span>
        </label>
        <fieldset>
          <legend className="mb-1.5 text-caption uppercase tracking-wide text-ink-secondary">
            {t('profile.language')}
          </legend>
          <div className="flex flex-wrap gap-2">
            {Language.options.map((l) => (
              <label
                key={l}
                className={`cursor-pointer rounded-pill px-4 py-2.5 text-body font-semibold ${form.language === l ? 'bg-primary text-white' : 'bg-bg'}`}
              >
                <input
                  type="radio"
                  name="language"
                  className="sr-only"
                  checked={form.language === l}
                  onChange={() => setForm({ ...form, language: l })}
                />
                {LANGUAGE_LABELS[l]}
              </label>
            ))}
          </div>
        </fieldset>
        {save.isError ? (
          <p className="text-caption text-destructive" role="alert">
            {t('phone.errors.network')}
          </p>
        ) : null}
      </div>
    </main>
  );
}
