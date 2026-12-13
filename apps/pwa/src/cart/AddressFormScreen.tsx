import { Check, MapPin } from 'lucide-react';
import { AddressTypeIcon } from '../components/AddressTypeIcon.js';
import { nearestRegion, SENEGAL_REGIONS, toE164Senegal } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import {
  createAddress,
  getAddresses,
  patchCart,
  updateAddress,
  type AddressDto,
  type AddressInput,
} from '../lib/cart-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

const TYPES: AddressDto['type'][] = ['home', 'office', 'warehouse', 'other'];

/** US-ACH-006 · Ajouter ou modifier une adresse (libellé, type, adresse, repère, point GPS optionnel, téléphone). */
export function AddressFormScreen({ mode }: { mode: 'new' | 'edit' }) {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const params = useParams({ strict: false }) as { id?: string };
  const { pick } = useSearch({ strict: false }) as { pick?: string };
  const list = useQuery({
    queryKey: ['addresses'],
    queryFn: getAddresses,
    enabled: mode === 'edit',
  });
  const existing = mode === 'edit' ? list.data?.find((a) => a.id === params.id) : undefined;
  const [f, setF] = useState<{
    label: string;
    type: AddressDto['type'];
    line: string;
    landmark: string;
    phone: string;
    lat: number | null;
    lng: number | null;
    region: string;
    department: string;
    isDefault: boolean;
  }>({
    label: t('addresses.types.home'),
    type: 'home',
    line: '',
    landmark: '',
    phone: '',
    lat: null,
    lng: null,
    region: '',
    department: '',
    isDefault: false,
  });
  const [gps, setGps] = useState<'idle' | 'loading' | 'error'>('idle');
  useEffect(() => {
    if (existing)
      setF({
        label: existing.label,
        type: existing.type,
        line: existing.line,
        landmark: existing.landmark ?? '',
        phone: existing.contactPhone?.replace('+221', '') ?? '',
        lat: existing.lat,
        lng: existing.lng,
        region: existing.region ?? '',
        department: existing.department ?? '',
        isDefault: existing.isDefault,
      });
  }, [existing]);

  const valid =
    f.label.trim().length >= 1 &&
    f.line.trim().length >= 5 &&
    // Région et département : nécessaires pour déterminer la zone et les frais de livraison
    Boolean(f.region && f.department) &&
    (f.phone === '' || /^7\d{8}$/.test(f.phone.replace(/\s/g, '')));
  const payload = (): AddressInput => ({
    label: f.label.trim(),
    type: f.type,
    line: f.line.trim(),
    landmark: f.landmark.trim() || null,
    lat: f.lat,
    lng: f.lng,
    region: f.region || null,
    department: f.department || null,
    contactPhone: f.phone ? toE164Senegal(f.phone) : null,
    ...(f.isDefault ? { isDefault: true } : {}),
  });
  const save = useMutation({
    mutationFn: async () =>
      mode === 'edit' && params.id ? updateAddress(params.id, payload()) : createAddress(payload()),
    onSuccess: async (a) => {
      await qc.invalidateQueries({ queryKey: ['addresses'] });
      toast(t('addresses.saved'));
      if (pick) {
        const cart = await patchCart({ mode: 'delivery', addressId: a.id });
        qc.setQueryData(['cart'], cart);
        void navigate({ to: '/cart' });
      } else void navigate({ to: '/addresses' });
    },
  });
  const locate = () => {
    if (!navigator.geolocation) return setGps('error');
    setGps('loading');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setF((s) => {
          const lat = Math.round(p.coords.latitude * 1e5) / 1e5;
          const lng = Math.round(p.coords.longitude * 1e5) / 1e5;
          // Préremplit la région la plus proche si l'acheteur ne l'a pas encore choisie
          return s.region
            ? { ...s, lat, lng }
            : { ...s, lat, lng, region: nearestRegion(lat, lng).code };
        });
        setGps('idle');
      },
      () => setGps('error'),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };
  const field =
    'h-listitem w-full rounded-card bg-bg px-4 text-body outline-none ring-primary focus:ring-2';

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader
        title={mode === 'edit' ? t('addresses.edit') : t('addresses.add')}
        onBack={() =>
          void navigate(
            pick ? { to: '/addresses', search: { pick: '1' } as never } : { to: '/addresses' },
          )
        }
      />
      <form
        className="mt-5 flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) save.mutate();
        }}
      >
        <fieldset>
          <legend className="mb-1.5 text-caption uppercase tracking-wide text-ink-secondary">
            {t('addresses.type')}
          </legend>
          <div className="flex flex-wrap gap-2">
            {TYPES.map((ty) => (
              <label
                key={ty}
                className={`cursor-pointer rounded-pill px-3.5 py-2 text-body font-semibold ${f.type === ty ? 'bg-primary text-white' : 'bg-bg'}`}
              >
                <input
                  type="radio"
                  name="type"
                  className="sr-only"
                  checked={f.type === ty}
                  onChange={() =>
                    setF({
                      ...f,
                      type: ty,
                      label:
                        !f.label || TYPES.some((x) => f.label === t(`addresses.types.${x}`))
                          ? t(`addresses.types.${ty}`)
                          : f.label,
                    })
                  }
                />
                <AddressTypeIcon type={ty} size={18} /> {t(`addresses.types.${ty}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption uppercase tracking-wide text-ink-secondary">
            {t('addresses.label')}
          </span>
          <input
            className={field}
            value={f.label}
            onChange={(e) => setF({ ...f, label: e.target.value })}
            maxLength={40}
            placeholder="Maison"
            required
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption uppercase tracking-wide text-ink-secondary">
            {t('addresses.line')}
          </span>
          <textarea
            className="min-h-[72px] rounded-card bg-bg px-4 py-3 text-body outline-none ring-primary focus:ring-2"
            value={f.line}
            onChange={(e) => setF({ ...f, line: e.target.value })}
            maxLength={200}
            placeholder="Villa 12, Cité Keur Gorgui, Dakar"
            required
          />
        </label>
        <fieldset className="flex flex-col gap-1.5">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-caption uppercase tracking-wide text-ink-secondary">
                {t('addresses.region')}
              </span>
              <select
                className={field}
                value={f.region}
                required
                onChange={(e) => setF({ ...f, region: e.target.value, department: '' })}
              >
                <option value="">{t('addresses.choose')}</option>
                {SENEGAL_REGIONS.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-caption uppercase tracking-wide text-ink-secondary">
                {t('addresses.department')}
              </span>
              <select
                className={field}
                value={f.department}
                required
                disabled={!f.region}
                onChange={(e) => setF({ ...f, department: e.target.value })}
              >
                <option value="">{t('addresses.choose')}</option>
                {(SENEGAL_REGIONS.find((r) => r.code === f.region)?.departments ?? []).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <span className="text-caption text-ink-secondary">{t('addresses.zoneHint')}</span>
        </fieldset>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption uppercase tracking-wide text-ink-secondary">
            {t('addresses.landmark')}
          </span>
          <input
            className={field}
            value={f.landmark}
            onChange={(e) => setF({ ...f, landmark: e.target.value })}
            maxLength={200}
            placeholder={t('addresses.landmarkHint')}
          />
        </label>
        <div className="flex items-center gap-3 rounded-card bg-bg px-4 py-3">
          <MapPin
            size={24}
            strokeWidth={1.75}
            className="shrink-0 text-ink-secondary"
            aria-hidden
          />
          <span className="min-w-0 flex-1">
            <span className="block text-body font-semibold">{t('addresses.gps')}</span>
            <span className="block text-caption text-ink-secondary">
              {f.lat !== null
                ? t('addresses.gpsSet', { lat: String(f.lat), lng: String(f.lng) })
                : gps === 'error'
                  ? t('farm.gpsError')
                  : t('addresses.gpsHint')}
            </span>
          </span>
          <button
            type="button"
            className="rounded-pill bg-primary px-3 py-2 text-caption font-bold text-white disabled:opacity-50"
            disabled={gps === 'loading'}
            onClick={locate}
          >
            {f.lat !== null ? t('common.change') : t('addresses.gpsCta')}
          </button>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption uppercase tracking-wide text-ink-secondary">
            {t('addresses.phone')}
          </span>
          <div className={`${field} flex items-center gap-2`}>
            <span className="text-ink-secondary">+221</span>
            <input
              className="w-full bg-transparent outline-none"
              inputMode="numeric"
              value={f.phone}
              onChange={(e) =>
                setF({ ...f, phone: e.target.value.replace(/[^\d ]/g, '').slice(0, 12) })
              }
              placeholder="77 123 45 67"
            />
          </div>
        </label>
        <label className="flex items-center gap-3 py-1">
          <input
            type="checkbox"
            className="h-5 w-5 accent-primary"
            checked={f.isDefault}
            onChange={(e) => setF({ ...f, isDefault: e.target.checked })}
          />
          <span className="text-body">{t('addresses.setDefault')}</span>
        </label>
        {save.isError ? (
          <p className="text-caption text-destructive" role="alert">
            {t('phone.errors.network')}
          </p>
        ) : null}
        <div className="mt-auto pt-3">
          <Button
            type="submit"
            icon={<Check size={18} strokeWidth={2} />}
            disabled={!valid}
            loading={save.isPending}
          >
            {t('addresses.save')}
          </Button>
        </div>
      </form>
    </main>
  );
}
