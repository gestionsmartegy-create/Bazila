import { Check, Map, MapPin } from 'lucide-react';
import { nearestRegion, Region, SENEGAL_REGIONS } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { patchMe } from '../lib/profile-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { getMe } from '../lib/users-api.js';

/** US-PROF-004 · Mon exploitation : région par GPS ou liste, département, commune, surface. */
export function FarmScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const [region, setRegion] = useState<Region | ''>('');
  const [department, setDepartment] = useState('');
  const [commune, setCommune] = useState('');
  const [surface, setSurface] = useState(0);
  const [gps, setGps] = useState<'idle' | 'loading' | 'error'>('idle');
  const [init, setInit] = useState(false);

  useEffect(() => {
    if (me.data && !init) {
      setRegion((me.data.region as Region) ?? '');
      setDepartment(me.data.department ?? '');
      setCommune(me.data.commune ?? '');
      setSurface(me.data.surfaceHa ?? 0);
      setInit(true);
    }
  }, [me.data, init]);

  const regionInfo = SENEGAL_REGIONS.find((r) => r.code === region);
  const save = useMutation({
    mutationFn: () =>
      patchMe({
        region: region || null,
        department: department || null,
        commune: commune.trim() || null,
        surfaceHa: surface || null,
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['me'] });
      toast(t('farm.saved'));
      void navigate({ to: '/profile' });
    },
  });

  const locate = () => {
    if (!navigator.geolocation) return setGps('error');
    setGps('loading');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const r = nearestRegion(pos.coords.latitude, pos.coords.longitude);
        setRegion(r.code as Region);
        setDepartment('');
        setGps('idle');
      },
      () => setGps('error'),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  };

  const field =
    'h-listitem w-full rounded-card bg-bg px-4 text-body outline-none ring-primary focus:ring-2';
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader title={t('farm.title')} onBack={() => void navigate({ to: '/profile' })} />
      <div className="mt-4 flex h-36 flex-col items-center justify-center rounded-card bg-primary-soft text-center">
        <Map size={40} strokeWidth={1.5} className="text-primary-dark" aria-hidden />
        <p className="mt-1 text-body font-semibold text-primary-dark">
          {regionInfo ? `${commune ? commune + ', ' : ''}${regionInfo.name}` : t('farm.noLocation')}
        </p>
      </div>
      <Button
        variant="secondary"
        icon={<MapPin size={18} strokeWidth={2} />}
        className="mt-3"
        loading={gps === 'loading'}
        onClick={locate}
      >
        {t('farm.useGps')}
      </Button>
      {gps === 'error' ? (
        <p className="mt-2 text-caption text-destructive">{t('farm.gpsError')}</p>
      ) : null}
      <p className="mt-2 text-caption text-ink-secondary">{t('farm.privacyHint')}</p>

      <div className="mt-5 flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-caption uppercase tracking-wide text-ink-secondary">
            {t('farm.region')}
          </span>
          <select
            className={field}
            value={region}
            onChange={(e) => {
              setRegion(e.target.value as Region);
              setDepartment('');
            }}
          >
            <option value="">—</option>
            {SENEGAL_REGIONS.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption uppercase tracking-wide text-ink-secondary">
            {t('farm.department')}
          </span>
          <select
            className={field}
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            disabled={!regionInfo}
          >
            <option value="">—</option>
            {regionInfo?.departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption uppercase tracking-wide text-ink-secondary">
            {t('farm.commune')}
          </span>
          <input
            className={field}
            value={commune}
            onChange={(e) => setCommune(e.target.value)}
            maxLength={80}
            placeholder="Niayes"
          />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="text-caption uppercase tracking-wide text-ink-secondary">
            {t('farm.surface')}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="−"
              className="h-iconbtn w-iconbtn rounded-pill bg-bg text-title2"
              onClick={() => setSurface((s) => Math.max(0, Math.round((s - 0.5) * 10) / 10))}
            >
              −
            </button>
            <span className="flex-1 text-center text-title1 tabular-nums">
              {surface.toLocaleString('fr-FR')} ha
            </span>
            <button
              type="button"
              aria-label="+"
              className="h-iconbtn w-iconbtn rounded-pill bg-primary text-title2 text-white"
              onClick={() => setSurface((s) => Math.round((s + 0.5) * 10) / 10)}
            >
              +
            </button>
          </div>
        </div>
      </div>
      <div className="mt-auto pt-5">
        <Button
          icon={<Check size={18} strokeWidth={2} />}
          loading={save.isPending}
          disabled={!region}
          onClick={() => save.mutate()}
        >
          {t('farm.save')}
        </Button>
      </div>
    </main>
  );
}
