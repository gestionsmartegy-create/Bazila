import { useState, type FormEvent } from 'react';
import { ApiError } from '../lib/api';
import { passwordLogin, verifyStaffCode, type PasswordLoginResult } from '../lib/admin-api';
import { setToken } from '../lib/session';
import { Button } from '../ui';

type Step = 'credentials' | 'code' | 'recovery';
type Setup = Extract<PasswordLoginResult, { step: 'totp_setup' }>;

const ERRORS: Record<string, string> = {
  too_many_requests: 'Trop de demandes. Patientez quelques minutes avant de réessayer.',
  invalid_credentials: 'Email ou mot de passe incorrect.',
  invalid_code: 'Code incorrect. Vérifiez l’application d’authentification et réessayez.',
  challenge_expired: 'La connexion a expiré. Saisissez à nouveau votre mot de passe.',
  locked: 'Trop d’essais : la connexion est bloquée quelques minutes.',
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

const inputClass =
  'h-11 rounded-ctl border border-line px-3 text-body outline-none focus:border-action';

/**
 * US-WEB-001 / API-WEB-017 · Connexion de l'équipe : email + mot de passe, puis le code à 6 chiffres
 * de l'application d'authentification (Google Authenticator, Authy…). Au premier accès, le
 * collaborateur scanne un QR code puis reçoit 10 codes de secours. Rien n'est mémorisé sur le poste.
 */
export function LoginScreen() {
  const [step, setStep] = useState<Step>('credentials');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<string | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [useRecovery, setUseRecovery] = useState(false);
  const [recovery, setRecovery] = useState<{ codes: string[]; token: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError && e.body?.error === 'challenge_expired') restart();
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  };

  const restart = () => {
    setStep('credentials');
    setPassword('');
    setCode('');
    setChallenge(null);
    setSetup(null);
    setUseRecovery(false);
    setError(null);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (step === 'credentials')
      void run(async () => {
        const r = await passwordLogin(email, password);
        setPassword('');
        setChallenge(r.challengeToken);
        setSetup(r.step === 'totp_setup' ? r : null);
        setStep('code');
      });
    if (step === 'code' && challenge)
      void run(async () => {
        const r = await verifyStaffCode(challenge, code);
        if (r.recoveryCodes?.length) {
          // Premier accès : montrer les codes de secours avant d'ouvrir la session.
          setRecovery({ codes: r.recoveryCodes, token: r.accessToken });
          setStep('recovery');
        } else setToken(r.accessToken);
      });
    if (step === 'recovery' && recovery && saved) setToken(recovery.token);
  };

  const codeValid = useRecovery
    ? code.replace(/[^A-Za-z0-9]/g, '').length === 10
    : /^\d{6}$/.test(code);

  const downloadCodes = () => {
    if (!recovery) return;
    const text = [
      'BAZILA Control Room · codes de secours',
      `Compte : ${email.trim().toLowerCase()}`,
      'Chaque code ne sert qu’une fois. Gardez-les en lieu sûr.',
      '',
      ...recovery.codes,
      '',
    ].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = 'bazila-codes-de-secours.txt';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const steps: { id: Step; label: string }[] = [
    { id: 'credentials', label: 'Identifiants' },
    { id: 'code', label: setup ? 'Application' : 'Code' },
    ...(setup || step === 'recovery'
      ? [{ id: 'recovery' as Step, label: 'Codes de secours' }]
      : []),
  ];

  return (
    <main className="grid min-h-screen place-items-center bg-page p-4">
      <form
        onSubmit={submit}
        className="w-full max-w-[440px] rounded-card border border-line bg-surface p-8 shadow-card"
      >
        <p className="text-[15px] font-bold leading-5 text-action">
          BAZILA
          <br />
          CONTROL ROOM
        </p>
        <h1 className="mt-8 text-[24px] font-semibold">Connexion de l’équipe</h1>
        <p className="mt-2 text-body text-ink-muted">
          {step === 'credentials' &&
            'Votre email professionnel et votre mot de passe, puis le code de votre application d’authentification.'}
          {step === 'code' &&
            setup &&
            'Première connexion : protégez votre compte avec une application d’authentification.'}
          {step === 'code' &&
            !setup &&
            (useRecovery
              ? 'Saisissez un de vos codes de secours.'
              : 'Saisissez le code à 6 chiffres affiché par votre application d’authentification.')}
          {step === 'recovery' &&
            'Notez ces codes de secours : ils remplacent l’application si vous perdez votre téléphone.'}
        </p>

        <ol className="mt-6 flex gap-2 text-[12px] font-semibold" aria-label="Étapes">
          {steps.map((s, i) => (
            <li
              key={s.id}
              aria-current={s.id === step ? 'step' : undefined}
              className={`flex-1 rounded-badge px-2 py-1 text-center ${s.id === step ? 'bg-action-soft text-action' : 'bg-line-soft text-ink-muted'}`}
            >
              {i + 1}. {s.label}
            </li>
          ))}
        </ol>

        <div className="mt-6 flex flex-col gap-2">
          {step === 'credentials' && (
            <>
              <label htmlFor="email" className="text-body">
                Email professionnel
              </label>
              <input
                id="email"
                type="email"
                autoFocus
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="prenom@bazila.sn"
                className={inputClass}
              />
              <label htmlFor="password" className="mt-2 text-body">
                Mot de passe
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
              />
            </>
          )}

          {step === 'code' && setup && (
            <div className="mb-2 flex flex-col gap-3 rounded-ctl bg-line-soft p-4 text-table">
              <p>
                1. Installez une application d’authentification (Google Authenticator, Microsoft
                Authenticator, Authy…) sur votre téléphone.
              </p>
              <p>2. Scannez ce QR code avec l’application :</p>
              <img
                src={`data:image/svg+xml;utf8,${encodeURIComponent(setup.qrSvg)}`}
                alt="QR code à scanner avec l’application d’authentification"
                width={176}
                height={176}
                className="mx-auto rounded-ctl bg-white p-2"
              />
              <details>
                <summary className="cursor-pointer text-action">
                  Impossible de scanner ? Saisir la clé à la main
                </summary>
                <code className="mt-2 block break-all rounded bg-surface px-2 py-1 font-mono text-[13px]">
                  {setup.secret.replace(/(.{4})/g, '$1 ').trim()}
                </code>
              </details>
              <p>3. Saisissez le code à 6 chiffres qu’elle affiche.</p>
            </div>
          )}

          {step === 'code' && (
            <>
              <label htmlFor="code" className="text-body">
                {useRecovery ? 'Code de secours' : 'Code à 6 chiffres'}
              </label>
              <input
                id="code"
                autoFocus
                inputMode={useRecovery ? 'text' : 'numeric'}
                autoComplete="one-time-code"
                maxLength={useRecovery ? 11 : 6}
                value={code}
                onChange={(e) =>
                  setCode(
                    useRecovery ? e.target.value.toUpperCase() : e.target.value.replace(/\D/g, ''),
                  )
                }
                placeholder={useRecovery ? 'XXXXX-XXXXX' : undefined}
                className={`${inputClass} text-center text-[20px] tracking-[0.3em]`}
              />
              {!setup && (
                <button
                  type="button"
                  className="self-start text-table text-action underline-offset-2 hover:underline"
                  onClick={() => {
                    setUseRecovery((v) => !v);
                    setCode('');
                    setError(null);
                  }}
                >
                  {useRecovery
                    ? 'Utiliser l’application d’authentification'
                    : 'Téléphone perdu ? Utiliser un code de secours'}
                </button>
              )}
            </>
          )}

          {step === 'recovery' && recovery && (
            <>
              <ul className="grid grid-cols-2 gap-2 rounded-ctl bg-line-soft p-4 font-mono text-[14px]">
                {recovery.codes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  className="flex-1"
                  onClick={() => void navigator.clipboard?.writeText(recovery.codes.join('\n'))}
                >
                  Copier
                </Button>
                <Button variant="secondary" className="flex-1" onClick={downloadCodes}>
                  Télécharger
                </Button>
              </div>
              <p className="text-table text-ink-muted">
                Chaque code ne sert qu’une fois. Ils ne seront plus affichés : gardez-les hors de
                cet ordinateur (gestionnaire de mots de passe, papier en lieu sûr).
              </p>
              <label className="mt-2 flex items-center gap-2 text-body">
                <input
                  type="checkbox"
                  checked={saved}
                  onChange={(e) => setSaved(e.target.checked)}
                />
                J’ai mis mes codes de secours en lieu sûr
              </label>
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
            (step === 'credentials' && (!email.includes('@') || password.length === 0)) ||
            (step === 'code' && !codeValid) ||
            (step === 'recovery' && !saved)
          }
        >
          {busy
            ? 'Vérification…'
            : step === 'credentials'
              ? 'Continuer'
              : step === 'code' && setup
                ? 'Activer et se connecter'
                : step === 'code'
                  ? 'Se connecter'
                  : 'Accéder à la Control Room'}
        </Button>
        {step === 'code' && (
          <Button variant="ghost" className="mt-2 w-full" onClick={restart}>
            Changer de compte
          </Button>
        )}
      </form>
    </main>
  );
}
