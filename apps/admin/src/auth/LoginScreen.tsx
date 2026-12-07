import clsx from 'clsx';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ApiError } from '../lib/api';
import {
  forgotStaffPassword,
  passwordLogin,
  setupStaffPassword,
  verifyStaffCode,
  type PasswordLoginResult,
} from '../lib/admin-api';
import { setToken } from '../lib/session';

type Step =
  'credentials' | 'code' | 'recovery' | 'activate' | 'activated' | 'forgot' | 'forgotSent';
type Setup = Extract<PasswordLoginResult, { step: 'totp_setup' }>;

const PASSWORD_MIN = 12;
const ERRORS: Record<string, string> = {
  too_many_requests: 'Trop de demandes. Patientez quelques minutes avant de réessayer.',
  invalid_credentials: 'Email ou mot de passe incorrect.',
  invalid_code: 'Code incorrect. Vérifiez votre application d’authentification.',
  challenge_expired: 'La connexion a expiré. Saisissez à nouveau votre mot de passe.',
  locked: 'Trop d’essais : la connexion est bloquée quelques minutes.',
  staff_only: 'Cet espace est réservé à l’équipe BAZILA.',
  suspended: 'Ce compte est suspendu. Contactez un Super Admin.',
  link_expired: 'Ce lien a expiré. Demandez-en un nouveau à un Super Admin.',
  link_used: 'Ce lien a déjà servi. Connectez-vous ou demandez un nouveau lien.',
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

/** Jeton du lien d'activation (`?activation=…`), retiré de l'adresse dès la lecture. */
function readActivationToken() {
  const url = new URL(window.location.href);
  const t = url.searchParams.get('activation');
  if (t) {
    url.searchParams.delete('activation');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
  return t;
}

// ---------- Éléments visuels

const ICONS = {
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff:
    '<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  shield:
    '<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M14 9l2 2"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
};
function Glyph({ name, className = 'h-4 w-4' }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
}

/** Logo BAZILA (trois paires de sillons), repris du favicon. */
function Logo({ className = 'h-7 w-7' }: { className?: string }) {
  const pair = (
    <g>
      <polygon points="466,753 854,753 814,683 506,683" />
      <polygon points="511,647 785,647 745,577 551,577" />
    </g>
  );
  return (
    <svg viewBox="130 170 740 740" className={className} aria-hidden fill="currentColor">
      {pair}
      <g transform="rotate(-120 500 540)">{pair}</g>
      <g transform="rotate(-240 500 540)">{pair}</g>
    </svg>
  );
}

const fieldCls =
  'h-11 w-full rounded-xl border border-transparent bg-[#F1F4F2] pl-10 pr-3 text-body text-ink outline-none transition placeholder:text-ink-faint focus:border-action-line focus:bg-white focus:ring-4 focus:ring-action-soft';

function Field({
  icon,
  label,
  children,
  trailing,
}: {
  icon: keyof typeof ICONS;
  label: string;
  children: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <label className="relative block">
      <span className="sr-only">{label}</span>
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint">
        <Glyph name={icon} />
      </span>
      {children}
      {trailing && <span className="absolute right-2 top-1/2 -translate-y-1/2">{trailing}</span>}
    </label>
  );
}

function PasswordInput({
  value,
  onChange,
  placeholder,
  autoComplete,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  autoComplete: string;
  autoFocus?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <Field
      icon="lock"
      label={placeholder}
      trailing={
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
          className="grid h-8 w-8 place-items-center rounded-lg text-ink-faint hover:bg-white hover:text-ink"
        >
          <Glyph name={show ? 'eyeOff' : 'eye'} />
        </button>
      }
    >
      <input
        type={show ? 'text' : 'password'}
        value={value}
        autoFocus={autoFocus}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={clsx(fieldCls, 'pr-11')}
      />
    </Field>
  );
}

/** Six cases pour le code de l'application ; le collage d'un code complet est accepté. */
function CodeBoxes({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = value.padEnd(6, ' ').slice(0, 6).split('');
  const set = (i: number, d: string) => {
    const next = digits
      .map((c, j) => (j === i ? d : c))
      .join('')
      .replace(/\s+$/, '');
    onChange(next.replace(/\s/g, ''));
  };
  return (
    <div className="flex justify-between gap-2" role="group" aria-label="Code à 6 chiffres">
      {digits.map((c, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={c.trim()}
          autoFocus={i === 0}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Chiffre ${i + 1}`}
          maxLength={1}
          onPaste={(e) => {
            const p = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
            if (p) {
              e.preventDefault();
              onChange(p);
              refs.current[Math.min(p.length, 5)]?.focus();
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !c.trim() && i > 0) refs.current[i - 1]?.focus();
          }}
          onChange={(e) => {
            const d = e.target.value.replace(/\D/g, '').slice(-1);
            if (e.target.value.replace(/\D/g, '').length > 1) {
              const p = e.target.value.replace(/\D/g, '').slice(0, 6);
              onChange(p);
              refs.current[Math.min(p.length, 5)]?.focus();
              return;
            }
            set(i, d || ' ');
            if (d && i < 5) refs.current[i + 1]?.focus();
          }}
          className="h-14 w-full min-w-0 rounded-xl border border-line bg-white text-center text-[22px] font-semibold text-ink outline-none transition focus:border-action focus:ring-4 focus:ring-action-soft"
        />
      ))}
    </div>
  );
}

function PrimaryButton({ children, disabled }: { children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="submit"
      disabled={disabled}
      className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#0A8A4A] to-action-dark text-body font-semibold text-white shadow-[0_1px_0_rgba(255,255,255,0.25)_inset,0_6px_16px_-6px_rgba(0,101,50,0.6)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
    >
      {children}
    </button>
  );
}

const linkCls = 'text-table font-medium text-action hover:underline underline-offset-2';

// ---------- Écran

/**
 * US-WEB-001 / API-WEB-017 · Connexion de l'équipe : email + mot de passe, puis le code à 6 chiffres
 * de l'application d'authentification. Au premier accès, QR code puis 10 codes de secours. Un lien
 * d'activation (`?activation=`) ouvre directement le choix du mot de passe. Rien n'est mémorisé.
 */
export function LoginScreen() {
  const [activation] = useState(readActivationToken);
  const [step, setStep] = useState<Step>(activation ? 'activate' : 'credentials');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<string | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [useRecovery, setUseRecovery] = useState(false);
  const [recovery, setRecovery] = useState<{ codes: string[]; token: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const restart = () => {
    setStep('credentials');
    setPassword('');
    setCode('');
    setChallenge(null);
    setSetup(null);
    setUseRecovery(false);
    setError(null);
  };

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

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (step === 'credentials')
      void run(async () => {
        const r = await passwordLogin(email, password);
        setPassword('');
        setChallenge(r.challengeToken);
        setSetup(r.step === 'totp_setup' ? r : null);
        setCode('');
        setStep('code');
      });
    if (step === 'code' && challenge)
      void run(async () => {
        const r = await verifyStaffCode(challenge, code);
        if (r.recoveryCodes?.length) {
          setRecovery({ codes: r.recoveryCodes, token: r.accessToken });
          setStep('recovery');
        } else setToken(r.accessToken);
      });
    if (step === 'recovery' && recovery && saved) setToken(recovery.token);
    if (step === 'activate' && activation)
      void run(async () => {
        const r = await setupStaffPassword(activation, password);
        setEmail(r.email);
        setPassword('');
        setConfirm('');
        setStep('activated');
      });
    if (step === 'activated' || step === 'forgotSent') restart();
    if (step === 'forgot')
      void run(async () => {
        await forgotStaffPassword(email);
        setStep('forgotSent');
      });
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

  const head: Record<Step, { icon: keyof typeof ICONS; title: string; text: string }> = {
    credentials: {
      icon: 'lock',
      title: 'Connexion à la Control Room',
      text: 'Pilotez le marché BAZILA : validations, paiements, kiosques et support.',
    },
    code: setup
      ? {
          icon: 'phone',
          title: 'Sécurisez votre compte',
          text: 'Première connexion : reliez une application d’authentification à votre compte.',
        }
      : useRecovery
        ? {
            icon: 'key',
            title: 'Code de secours',
            text: 'Saisissez un des codes de secours reçus à l’activation.',
          }
        : {
            icon: 'shield',
            title: 'Vérification en deux étapes',
            text: 'Saisissez le code à 6 chiffres affiché par votre application d’authentification.',
          },
    recovery: {
      icon: 'key',
      title: 'Vos codes de secours',
      text: 'Ils remplacent l’application si vous perdez votre téléphone. Ils ne seront plus affichés.',
    },
    activate: {
      icon: 'key',
      title: 'Activez votre accès',
      text: `Choisissez votre mot de passe (${PASSWORD_MIN} caractères minimum).`,
    },
    forgot: {
      icon: 'mail',
      title: 'Mot de passe oublié',
      text: 'Indiquez votre email professionnel : nous vous envoyons un lien pour en choisir un nouveau.',
    },
    forgotSent: {
      icon: 'mail',
      title: 'Vérifiez votre boîte mail',
      text: 'Si un accès existe pour cette adresse, un lien valable 72 h vient d’être envoyé. Pensez aux courriers indésirables.',
    },
    activated: {
      icon: 'check',
      title: 'Mot de passe enregistré',
      text: 'Connectez-vous maintenant : vous activerez ensuite la vérification en deux étapes.',
    },
  };
  const h = head[step];

  const disabled =
    busy ||
    (step === 'credentials' && (!email.includes('@') || password.length === 0)) ||
    (step === 'code' && !codeValid) ||
    (step === 'recovery' && !saved) ||
    (step === 'activate' && (password.length < PASSWORD_MIN || password !== confirm)) ||
    (step === 'forgot' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()));

  const label = busy
    ? 'Vérification…'
    : {
        credentials: 'Continuer',
        code: setup ? 'Activer et se connecter' : 'Se connecter',
        recovery: 'Accéder à la Control Room',
        activate: 'Enregistrer le mot de passe',
        activated: 'Se connecter',
        forgot: 'Recevoir le lien',
        forgotSent: 'Retour à la connexion',
      }[step];

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-[#EEF5F0] px-4 py-16">
      {/* Fond : lumière douce et sillons concentriques, comme un champ vu du ciel. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,#DDF1E4_0%,#EEF5F0_45%,#F5F7F5_100%)]"
      />
      <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
        {[520, 760, 1000, 1240].map((d) => (
          <span
            key={d}
            className="absolute rounded-full border border-action/10"
            style={{ width: d, height: d }}
          />
        ))}
      </div>
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-40 left-1/2 h-80 w-[120%] -translate-x-1/2 rounded-[100%] bg-gradient-to-t from-[#CFE9D8] to-transparent opacity-70 blur-2xl"
      />

      <header className="absolute left-6 top-6 flex items-center gap-2 text-ink">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-ink text-[#3DDC84] shadow-sm">
          <Logo className="h-5 w-5" />
        </span>
        <span className="text-[15px] font-bold tracking-tight">BAZILA</span>
        <span className="rounded-full bg-white/70 px-2 py-0.5 text-[11px] font-semibold text-ink-muted ring-1 ring-line">
          Control Room
        </span>
      </header>

      <form
        onSubmit={submit}
        className="relative w-full max-w-[400px] overflow-hidden rounded-[22px] border border-white/80 bg-white/85 p-8 shadow-[0_24px_60px_-20px_rgba(19,32,25,0.25)] backdrop-blur-xl"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-[#E3F4EA] to-transparent"
        />
        <div className="relative flex flex-col items-center text-center">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white text-action shadow-[0_4px_14px_-4px_rgba(19,32,25,0.25)] ring-1 ring-line">
            <Glyph name={h.icon} className="h-5 w-5" />
          </span>
          <h1 className="mt-4 text-[20px] font-semibold tracking-tight text-ink">{h.title}</h1>
          <p className="mt-1.5 text-table text-ink-muted">{h.text}</p>
        </div>

        <div className="relative mt-6 flex flex-col gap-3">
          {step === 'credentials' && (
            <>
              <Field icon="mail" label="Email professionnel">
                <input
                  type="email"
                  autoFocus
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="prenom@bazila.sn"
                  className={fieldCls}
                />
              </Field>
              <PasswordInput
                value={password}
                onChange={setPassword}
                placeholder="Mot de passe"
                autoComplete="current-password"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  className={linkCls}
                  onClick={() => {
                    setError(null);
                    setPassword('');
                    setStep('forgot');
                  }}
                >
                  Mot de passe oublié ?
                </button>
              </div>
            </>
          )}

          {step === 'code' && setup && (
            <div className="flex flex-col items-center gap-3 rounded-2xl bg-[#F1F4F2] p-4 text-table text-ink-muted">
              <p>
                Scannez ce QR code avec Google Authenticator, Microsoft Authenticator ou Authy, puis
                saisissez le code affiché.
              </p>
              <img
                src={`data:image/svg+xml;utf8,${encodeURIComponent(setup.qrSvg)}`}
                alt="QR code à scanner avec l’application d’authentification"
                width={168}
                height={168}
                className="rounded-xl bg-white p-2 ring-1 ring-line"
              />
              <details className="w-full text-left">
                <summary className={clsx(linkCls, 'cursor-pointer')}>
                  Impossible de scanner ? Saisir la clé à la main
                </summary>
                <code className="mt-2 block break-all rounded-lg bg-white px-2 py-1.5 font-mono text-[13px] text-ink">
                  {setup.secret.replace(/(.{4})/g, '$1 ').trim()}
                </code>
              </details>
            </div>
          )}

          {step === 'code' &&
            (useRecovery ? (
              <Field icon="key" label="Code de secours">
                <input
                  autoFocus
                  autoComplete="off"
                  maxLength={11}
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="XXXXX-XXXXX"
                  className={clsx(fieldCls, 'font-mono tracking-[0.2em]')}
                />
              </Field>
            ) : (
              <CodeBoxes value={code} onChange={setCode} />
            ))}

          {step === 'recovery' && recovery && (
            <>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-2xl bg-[#F1F4F2] p-4 text-center font-mono text-[14px] text-ink">
                {recovery.codes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="h-10 rounded-xl border border-line bg-white text-table font-medium hover:bg-page"
                  onClick={() => void navigator.clipboard?.writeText(recovery.codes.join('\n'))}
                >
                  Copier
                </button>
                <button
                  type="button"
                  className="h-10 rounded-xl border border-line bg-white text-table font-medium hover:bg-page"
                  onClick={downloadCodes}
                >
                  Télécharger
                </button>
              </div>
              <label className="flex items-start gap-2 text-left text-table text-ink">
                <input
                  type="checkbox"
                  className="mt-0.5 accent-[#007F40]"
                  checked={saved}
                  onChange={(e) => setSaved(e.target.checked)}
                />
                J’ai mis mes codes de secours en lieu sûr (gestionnaire de mots de passe, papier).
              </label>
            </>
          )}

          {step === 'activate' && (
            <>
              <PasswordInput
                value={password}
                onChange={setPassword}
                placeholder="Nouveau mot de passe"
                autoComplete="new-password"
                autoFocus
              />
              <PasswordInput
                value={confirm}
                onChange={setConfirm}
                placeholder="Confirmer le mot de passe"
                autoComplete="new-password"
              />
              <ul className="flex flex-col gap-1 text-left text-table">
                {[
                  [password.length >= PASSWORD_MIN, `${PASSWORD_MIN} caractères minimum`],
                  [password.length > 0 && password === confirm, 'Les deux saisies correspondent'],
                ].map(([ok, t]) => (
                  <li
                    key={String(t)}
                    className={clsx(
                      'flex items-center gap-2',
                      ok ? 'text-action' : 'text-ink-faint',
                    )}
                  >
                    <Glyph name="check" className="h-3.5 w-3.5" />
                    {t}
                  </li>
                ))}
              </ul>
            </>
          )}

          {step === 'forgot' && (
            <Field icon="mail" label="Email professionnel">
              <input
                type="email"
                autoFocus
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="prenom@bazila.sn"
                className={fieldCls}
              />
            </Field>
          )}

          {step === 'activated' && (
            <p className="rounded-xl bg-action-soft px-3 py-2.5 text-table text-ink">
              Votre identifiant : <strong>{email}</strong>
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-coral px-3 py-2.5 text-left text-table text-coral-ink"
            >
              {error}
            </p>
          )}

          <div className="mt-1">
            <PrimaryButton disabled={disabled}>
              {label}
              {!busy && <Glyph name="arrow" />}
            </PrimaryButton>
          </div>

          {step === 'forgot' && (
            <button type="button" className={clsx(linkCls, 'self-center')} onClick={restart}>
              Retour à la connexion
            </button>
          )}

          {step === 'code' && (
            <div className="flex items-center justify-between pt-1">
              <button type="button" className={linkCls} onClick={restart}>
                Changer de compte
              </button>
              {!setup && (
                <button
                  type="button"
                  className={linkCls}
                  onClick={() => {
                    setUseRecovery((v) => !v);
                    setCode('');
                    setError(null);
                  }}
                >
                  {useRecovery ? 'Utiliser l’application' : 'Téléphone perdu ?'}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="relative mt-7 flex items-center gap-3 text-[11px] text-ink-faint">
          <span className="h-px flex-1 border-t border-dashed border-line" />
          Réservé à l’équipe BAZILA
          <span className="h-px flex-1 border-t border-dashed border-line" />
        </div>
        <p className="relative mt-3 text-center text-[11px] text-ink-faint">
          Connexion chiffrée · double vérification · chaque accès est journalisé
        </p>
      </form>
    </main>
  );
}
