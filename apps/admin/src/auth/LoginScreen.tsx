import { toE164Senegal } from '@bazila/shared';
import { useState, type FormEvent } from 'react';
import { ApiError } from '../lib/api';
import { requestOtp, staffLogin, verifyOtp } from '../lib/admin-api';
import { setToken } from '../lib/session';
import { Button } from '../ui';

type Step = 'phone' | 'otp' | 'pin';

const ERRORS: Record<string, string> = {
  too_many_requests: 'Trop de demandes. Patientez quelques minutes avant de réessayer.',
  invalid: 'Code incorrect. Vérifiez le SMS et réessayez.',
  expired: 'Ce code a expiré. Demandez-en un nouveau.',
  locked: 'Trop d’essais : la connexion est bloquée quelques minutes.',
  invalid_pin: 'Code PIN incorrect.',
  no_account: 'Aucun compte BAZILA ne correspond à ce numéro.',
  no_pin: 'Ce compte n’a pas encore de code PIN : définissez-le depuis l’application BAZILA.',
  staff_only: 'Cet espace est réservé à l’équipe BAZILA.',
  suspended: 'Ce compte est suspendu. Contactez un Super Admin.',
};
const explain = (e: unknown) => {
  if (e instanceof ApiError) {
    const code = String(e.body?.error ?? '');
    const left = e.body?.attemptsLeft;
    return (
      (ERRORS[code] ?? 'La connexion a échoué. Réessayez.') +
      (typeof left === 'number' ? ` Essais restants : ${left}.` : '')
    );
  }
  return 'Réseau indisponible. Vérifiez la connexion et réessayez.';
};

/**
 * US-WEB-001 · Connexion de l'équipe : numéro → code SMS → PIN, à chaque connexion.
 * Rien n'est mémorisé sur le poste.
 */
export function LoginScreen() {
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [masked, setMasked] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [onboarding, setOnboarding] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  };
  const e164 = toE164Senegal(phone);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (step === 'phone')
      void run(async () => {
        const r = await requestOtp(e164);
        setMasked(r.maskedPhone);
        setDevCode(r.devCode ?? null);
        setStep('otp');
      });
    if (step === 'otp')
      void run(async () => {
        const r = await verifyOtp(e164, code);
        setOnboarding(r.onboardingToken);
        setStep('pin');
      });
    if (step === 'pin' && onboarding)
      void run(async () => {
        const r = await staffLogin(onboarding, pin);
        setToken(r.accessToken);
      });
  };

  return (
    <main className="grid min-h-screen place-items-center bg-page p-4">
      <form
        onSubmit={submit}
        className="w-full max-w-[420px] rounded-card border border-line bg-surface p-8 shadow-card"
      >
        <p className="text-[15px] font-bold leading-5 text-action">
          BAZILA
          <br />
          CONTROL ROOM
        </p>
        <h1 className="mt-8 text-[24px] font-semibold">Connexion de l’équipe</h1>
        <p className="mt-2 text-body text-ink-muted">
          {step === 'phone' && 'Votre numéro, puis le code reçu par SMS et votre code PIN.'}
          {step === 'otp' && `Code envoyé au ${masked}.`}
          {step === 'pin' && 'Dernière étape : votre code PIN à 6 chiffres.'}
        </p>

        <ol className="mt-6 flex gap-2 text-[12px] font-semibold" aria-label="Étapes">
          {(['phone', 'otp', 'pin'] as Step[]).map((s, i) => (
            <li
              key={s}
              aria-current={s === step ? 'step' : undefined}
              className={`flex-1 rounded-badge px-2 py-1 text-center ${s === step ? 'bg-action-soft text-action' : 'bg-line-soft text-ink-muted'}`}
            >
              {i + 1}. {s === 'phone' ? 'Numéro' : s === 'otp' ? 'Code SMS' : 'PIN'}
            </li>
          ))}
        </ol>

        <div className="mt-6 flex flex-col gap-2">
          {step === 'phone' && (
            <>
              <label htmlFor="phone" className="text-body">
                Numéro de téléphone
              </label>
              <div className="flex h-11 items-center rounded-ctl border border-line focus-within:border-action">
                <span className="px-3 text-body text-ink-muted">+221</span>
                <input
                  id="phone"
                  autoFocus
                  inputMode="tel"
                  autoComplete="tel-national"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="77 123 45 67"
                  className="h-full flex-1 rounded-ctl bg-transparent pr-3 text-body outline-none"
                />
              </div>
            </>
          )}
          {step === 'otp' && (
            <>
              <label htmlFor="otp" className="text-body">
                Code reçu par SMS
              </label>
              <input
                id="otp"
                autoFocus
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                className="h-11 rounded-ctl border border-line px-3 text-center text-[20px] tracking-[0.4em] outline-none focus:border-action"
              />
              {devCode && (
                <p className="text-[12px] text-amber-ink">
                  Staging : code <code className="rounded bg-amber px-1">{devCode}</code>
                </p>
              )}
            </>
          )}
          {step === 'pin' && (
            <>
              <label htmlFor="pin" className="text-body">
                Code PIN
              </label>
              <input
                id="pin"
                autoFocus
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                className="h-11 rounded-ctl border border-line px-3 text-center text-[20px] tracking-[0.4em] outline-none focus:border-action"
              />
            </>
          )}
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-ctl bg-coral px-3 py-2 text-table text-coral-ink">
            {error}
          </p>
        )}

        <Button
          type="submit"
          variant="primary"
          className="mt-6 w-full"
          disabled={
            busy ||
            (step === 'phone' && e164.length !== 13) ||
            (step === 'otp' && code.length !== 6) ||
            (step === 'pin' && pin.length !== 6)
          }
        >
          {busy ? 'Vérification…' : step === 'pin' ? 'Se connecter' : 'Continuer'}
        </Button>
        {step !== 'phone' && (
          <Button
            variant="ghost"
            className="mt-2 w-full"
            onClick={() => {
              setStep('phone');
              setCode('');
              setPin('');
              setError(null);
            }}
          >
            Changer de numéro
          </Button>
        )}
      </form>
    </main>
  );
}
