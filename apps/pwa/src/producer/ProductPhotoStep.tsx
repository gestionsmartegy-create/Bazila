import { CATEGORY_LABELS, ProductCategory } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { Camera, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { CATEGORY_EMOJI } from '../lib/catalog-api.js';
import { compressAvatar } from '../lib/image.js';
import {
  createDraft,
  deleteProductPhoto,
  getMyProduct,
  patchProduct,
  photoSrc,
  uploadProductPhoto,
  type MyProduct,
} from '../lib/producer-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

const SUGGESTIONS: Record<ProductCategory, string[]> = {
  legumes: ['Tomates fraîches', 'Oignons violets', 'Carottes', 'Choux', 'Aubergines', 'Gombo'],
  fruits: ['Mangues Kent', 'Oranges', 'Citrons verts', 'Bananes', 'Pastèques'],
  cereales: ['Mil souna', 'Maïs', 'Riz paddy', 'Sorgho'],
  legumineuses: ['Niébé', 'Arachides en coque', 'Arachides décortiquées'],
  tubercules: ['Pommes de terre', 'Patates douces', 'Manioc'],
  epices: ['Piments doux', 'Piments forts', 'Gingembre'],
};

/** US-PROD-004 · Créer un produit : photo(s) et catégorie, nom suggéré. Brouillon sauvegardé dès la première étape. */
export function ProductPhotoStep() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const params = useParams({ strict: false }) as { id?: string };
  const existing = useQuery({
    queryKey: ['producer', 'product', params.id],
    queryFn: () => getMyProduct(params.id!),
    enabled: Boolean(params.id),
  });
  const [category, setCategory] = useState<ProductCategory | null>(null);
  const [name, setName] = useState('');
  const [draft, setDraft] = useState<MyProduct | null>(null);
  const [pendingFile, setPendingFile] = useState<Blob | null>(null);
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const inv = () => void qc.invalidateQueries({ queryKey: ['producer'] });

  useEffect(() => {
    if (existing.data && !draft) {
      setDraft(existing.data);
      setCategory(existing.data.category);
      setName(existing.data.name);
    }
  }, [existing.data, draft]);

  const upload = useMutation({
    mutationFn: ({ id, blob }: { id: string; blob: Blob }) => uploadProductPhoto(id, blob),
    onSuccess: (p) => {
      setDraft(p);
      inv();
    },
  });
  const removePhoto = useMutation({
    mutationFn: ({ id, index }: { id: string; index: number }) => deleteProductPhoto(id, index),
    onSuccess: (p) => {
      setDraft(p);
      inv();
    },
  });
  const next = useMutation({
    mutationFn: async () => {
      let d = draft;
      if (!d) d = await createDraft({ name: name.trim(), category: category! });
      else if (d.name !== name.trim() || d.category !== category)
        d = await patchProduct(d.id, { name: name.trim(), category: category! });
      if (pendingFile) d = await uploadProductPhoto(d.id, pendingFile);
      return d;
    },
    onSuccess: (d) => {
      inv();
      void navigate({ to: '/producer/products/$id/quantity', params: { id: d.id } });
    },
  });

  const photos = draft?.photoUrls ?? [];
  const hasPhoto = photos.length > 0 || pendingFile !== null;
  const valid = Boolean(category) && name.trim().length >= 2 && hasPhoto;

  const [photoError, setPhotoError] = useState(false);
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setPhotoError(false);
    let blob: Blob;
    try {
      blob = await compressAvatar(f, 1280);
    } catch {
      setPhotoError(true);
      return;
    }
    if (draft) upload.mutate({ id: draft.id, blob });
    else {
      setPendingFile(blob);
      setPendingUrl(URL.createObjectURL(blob));
    }
  };

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('pcreate.title')}
        onBack={() => void navigate({ to: '/producer/products' })}
      />
      <p className="mt-2 text-caption text-ink-secondary">{t('pcreate.step', { n: 1 })}</p>

      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={photos.length >= 3 || upload.isPending}
        className="mt-3 flex min-h-[200px] w-full flex-col items-center justify-center rounded-card border-2 border-dashed border-primary/40 bg-primary-soft text-center"
      >
        {pendingUrl && !draft ? (
          <img src={pendingUrl} alt="" className="h-[200px] w-full rounded-card object-cover" />
        ) : photos[0] ? (
          <img
            src={photoSrc(photos[0])}
            alt=""
            className="h-[200px] w-full rounded-card object-cover"
          />
        ) : (
          <>
            <Camera size={40} strokeWidth={1.5} className="text-ink-secondary" aria-hidden />
            <span className="mt-2 text-title2">{t('pcreate.takePhoto')}</span>
            <span className="text-caption text-ink-secondary">{t('pcreate.photoHint')}</span>
          </>
        )}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      {photos.length ? (
        <div className="mt-2 flex items-center gap-2">
          {photos.map((u, i) => (
            <div key={u} className="relative">
              <img src={photoSrc(u)} alt="" className="h-14 w-14 rounded-button object-cover" />
              <button
                type="button"
                aria-label={t('common.delete')}
                onClick={() => draft && removePhoto.mutate({ id: draft.id, index: i })}
                className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-pill bg-destructive text-white"
              >
                <X size={12} strokeWidth={2.5} aria-hidden />
              </button>
            </div>
          ))}
          {photos.length < 3 ? (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex h-14 w-14 items-center justify-center rounded-button bg-bg"
              aria-label={t('pcreate.addPhoto')}
            >
              <Plus size={20} strokeWidth={1.75} aria-hidden />
            </button>
          ) : null}
          <span className="ml-auto text-caption text-ink-secondary">
            {t('pcreate.photoCount', { n: photos.length })}
          </span>
        </div>
      ) : null}

      <fieldset className="mt-5">
        <legend className="mb-2 text-body font-bold">{t('pcreate.category')}</legend>
        <div className="grid grid-cols-2 gap-2">
          {ProductCategory.options.map((c) => (
            <label
              key={c}
              className={`flex cursor-pointer items-center gap-2 rounded-card border-2 px-3 py-3 ${category === c ? 'border-primary bg-primary-soft' : 'border-transparent bg-bg'}`}
            >
              <input
                type="radio"
                name="category"
                className="sr-only"
                checked={category === c}
                onChange={() => setCategory(c)}
              />
              <span className="text-2xl" aria-hidden>
                {CATEGORY_EMOJI[c]}
              </span>
              <span className="text-body font-semibold">{CATEGORY_LABELS[c]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="mt-5 flex flex-col gap-1.5">
        <span className="text-body font-bold">{t('pcreate.name')}</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          placeholder={category ? SUGGESTIONS[category][0] : 'Tomates fraîches'}
          className="h-listitem rounded-card bg-bg px-4 text-body outline-none ring-primary focus:ring-2"
        />
      </label>
      {category ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {SUGGESTIONS[category].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setName(s)}
              className={`rounded-pill px-3 py-1.5 text-caption font-semibold ${name === s ? 'bg-primary text-white' : 'bg-bg'}`}
            >
              {s}
            </button>
          ))}
        </div>
      ) : null}

      {photoError ? (
        <p className="mt-3 text-caption text-destructive" role="alert">
          {t('pcreate.photoError')}
        </p>
      ) : null}
      {next.isError || upload.isError ? (
        <p className="mt-3 text-caption text-destructive" role="alert">
          {t('phone.errors.network')}
        </p>
      ) : null}
      <div className="mt-auto pt-5">
        <Button
          icon="›"
          disabled={!valid}
          loading={next.isPending || upload.isPending}
          onClick={() => next.mutate()}
        >
          {t('common.next')}
        </Button>
      </div>
    </main>
  );
}
