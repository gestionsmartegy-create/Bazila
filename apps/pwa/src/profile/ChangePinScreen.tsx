import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PinPad } from '../components/PinPad.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { ApiError } from '../lib/api.js';
import { biometricEnabled, disableBiometric, enableBiometric } from '../lib/biometric.js';
import { changePin } from '../lib/profile-api.js';
import { getMe } from '../lib/users-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

const isWeak = (p: string) =>
  /^(\d)\1{5}$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p);

/** US-PROF-006 · Changer mon code PIN (session ouverte). */
export function ChangePinScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const [first, setFirst] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const save = useMutation({
    mutationFn: changePin,
    onSuccess: async (_r, pin) => {
      // US-MOB-005 · Le PIN rangé derrière la biométrie doit suivre, sinon on le retire.
      const id = me.data?.id;
      if (id && (await biometricEnabled(id)))
        await enableBiometric(id, pin).catch(() => disableBiometric(id));
      toast(t('pin.changed'));
      void navigate({ to: '/profile/privacy' });
    },
    onError: (e) => {
      setError(
        e instanceof ApiError && e.status === 400 ? 'pin.errors.weak' : 'phone.errors.network',
      );
      setFirst(null);
      setResetKey((k) => k + 1);
    },
  });
  const onComplete = useCallback(
    (pin: string) => {
      setError(null);
      if (first === null) {
        if (isWeak(pin)) {
          setError('pin.errors.weak');
          setResetKey((k) => k + 1);
          return;
        }
        setFirst(pin);
        setResetKey((k) => k + 1);
        return;
      }
      if (pin !== first) {
        setError('pin.errors.mismatch');
        setFirst(null);
        setResetKey((k) => k + 1);
        return;
      }
      save.mutate(pin);
    },
    [first, save],
  );
  return (
    <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('pin.setupTitle')}
        onBack={() => void navigate({ to: '/profile/privacy' })}
      />
      <section className="mt-8 text-center">
        <h2 className="text-title2">{first === null ? t('pin.chooseNew') : t('pin.confirm')}</h2>
        <p className="mt-1 text-body text-ink-secondary">{t('pin.hint')}</p>
      </section>
      <div className="mt-8">
        <PinPad resetKey={resetKey} disabled={save.isPending} onComplete={onComplete} />
      </div>
      <p
        className={`mt-4 min-h-[20px] text-center text-caption ${error ? 'text-destructive' : 'text-ink-secondary'}`}
        role={error ? 'alert' : undefined}
      >
        {error ? t(error) : t('pin.rules')}
      </p>
    </main>
  );
}
