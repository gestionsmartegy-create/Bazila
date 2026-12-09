import { ArrowLeft, Check, MessageSquare, Volume2 } from 'lucide-react';
import { maskPhone } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation } from '@tanstack/react-query';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../lib/api.js';
import { requestOtp, verifyOtp, type OtpRequestResponse } from '../lib/auth-api.js';
import { setOnboarding, useOnboarding } from './store.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

const LENGTH = 6;
const MAX_RESENDS = 3;

/** US-ONB-004 · Vérification du code SMS : 6 cases, auto-remplissage WebOTP / iOS, renvoi, verrouillage. */
export function OtpScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const { phone } = useOnboarding();
  const initial = useRouterState({
    select: (s) => (s.location.state as { otp?: OtpRequestResponse }).otp,
  });

  const [code, setCode] = useState('');
  const [meta, setMeta] = useState<OtpRequestResponse | undefined>(initial);
  const [resendIn, setResendIn] = useState(initial?.resendInSec ?? 60);
  const [resends, setResends] = useState(0);
  const [message, setMessage] = useState<{
    key: string;
    params?: Record<string, unknown>;
    kind: 'error' | 'locked';
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!phone) void navigate({ to: '/onboarding/phone', replace: true });
  }, [phone, navigate]);

  // Compte à rebours du renvoi
  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setInterval(() => setResendIn((s) => s - 1), 1000);
    return () => clearInterval(id);
  }, [resendIn]);

  const verify = useMutation({
    mutationFn: (c: string) => verifyOtp(phone!, c),
    onSuccess: (data) => {
      setOnboarding({ onboardingToken: data.onboardingToken, isNewUser: data.isNewUser });
      void navigate({ to: '/onboarding/verified', replace: true });
    },
    onError: (err) => {
      setCode('');
      if (err instanceof ApiError && err.status === 423) {
        const b = err.body as { retryInSec: number };
        setMessage({
          key: 'otp.errors.locked',
          params: { min: Math.ceil(b.retryInSec / 60) },
          kind: 'locked',
        });
      } else if (err instanceof ApiError && err.status === 400) {
        const b = err.body as { error: 'invalid' | 'expired'; attemptsLeft?: number };
        setMessage(
          b.error === 'expired'
            ? { key: 'otp.errors.expired', kind: 'error' }
            : { key: 'otp.errors.invalid', params: { n: b.attemptsLeft ?? 0 }, kind: 'error' },
        );
      } else setMessage({ key: 'phone.errors.network', kind: 'error' });
      inputRef.current?.focus();
    },
  });

  const resend = useMutation({
    mutationFn: () => requestOtp(phone!),
    onSuccess: (data) => {
      setMeta(data);
      setResendIn(data.resendInSec);
      setResends((n) => n + 1);
      setMessage(null);
      setCode('');
    },
    onError: () => setMessage({ key: 'otp.errors.tooMany', kind: 'error' }),
  });

  const submit = useCallback(
    (c: string) => {
      if (c.length === LENGTH && !verify.isPending) verify.mutate(c);
    },
    [verify],
  );

  // Soumission automatique quand les 6 chiffres sont saisis
  useEffect(() => {
    if (code.length === LENGTH) submit(code);
  }, [code, submit]);

  // WebOTP (Android Chrome) : lecture automatique du SMS
  useEffect(() => {
    if (!('OTPCredential' in window)) return;
    const ac = new AbortController();
    void (
      navigator.credentials as unknown as { get(o: unknown): Promise<{ code?: string } | null> }
    )
      .get({ otp: { transport: ['sms'] }, signal: ac.signal })
      .then((cred) => cred?.code && setCode(cred.code.replace(/\D/g, '').slice(0, LENGTH)))
      .catch(() => {});
    return () => ac.abort();
  }, []);

  useEffect(() => inputRef.current?.focus(), []);

  const locked = message?.kind === 'locked';

  return (
    <main
      className="flex h-full flex-col bg-surface px-page safe-top safe-bottom"
      onClick={() => inputRef.current?.focus()}
    >
      <header className="mt-4 flex items-center gap-3">
        <button
          type="button"
          aria-label={t('common.back')}
          onClick={() => void navigate({ to: '/onboarding/phone' })}
          className="flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-bg"
        >
          <ArrowLeft size={20} strokeWidth={1.75} aria-hidden />
        </button>
        <h1 className="text-title1">{t('otp.title')}</h1>
        <button
          type="button"
          aria-label={t('common.listen')}
          className="ml-auto flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-surface text-ink-secondary shadow-card"
        >
          <Volume2 size={20} strokeWidth={1.75} aria-hidden />
        </button>
      </header>

      <section className="mt-8 text-center">
        <MessageSquare size={40} strokeWidth={1.5} className="mx-auto text-primary" aria-hidden />
        <h2 className="mt-4 text-title2">{t('otp.heading')}</h2>
        <p className="mt-1 text-body text-ink-secondary">
          {t('otp.subtitle')}{' '}
          <strong className="whitespace-nowrap text-ink">{phone ? maskPhone(phone) : ''}</strong>
        </p>
      </section>

      {/* Champ réel (invisible) : autocomplete one-time-code pour iOS, inputmode numérique */}
      <input
        ref={inputRef}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, LENGTH))}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d*"
        maxLength={LENGTH}
        aria-label={t('otp.fieldLabel')}
        disabled={locked || verify.isPending}
        className="absolute h-px w-px opacity-0"
      />
      <div className="mt-7 flex justify-center gap-2" aria-hidden>
        {Array.from({ length: LENGTH }, (_, i) => {
          const d = code[i];
          const active = i === code.length;
          return (
            <span
              key={i}
              className={`flex h-14 w-11 items-center justify-center rounded-button text-title1 font-bold ${
                d ? 'bg-primary text-white' : active ? 'bg-bg ring-2 ring-primary' : 'bg-bg'
              }`}
            >
              {d ?? ''}
            </span>
          );
        })}
      </div>

      {meta?.devCode ? (
        <p className="mt-3 text-center text-caption text-ink-secondary">
          {t('otp.devCode')}{' '}
          <code className="rounded bg-gold-soft px-1.5 py-0.5 text-ink">{meta.devCode}</code>
        </p>
      ) : null}

      {message ? (
        <p className="mt-3 text-center text-caption text-destructive" role="alert">
          {t(message.key, message.params ?? {})}
        </p>
      ) : null}

      <p className="mt-6 text-center text-body text-ink-secondary">
        {t('otp.notReceived')}{' '}
        {resendIn > 0 ? (
          <span className="font-semibold text-primary">{t('otp.resendIn', { s: resendIn })}</span>
        ) : (
          <button
            type="button"
            className="font-semibold text-primary underline-offset-2 hover:underline disabled:opacity-50"
            disabled={resend.isPending || resends >= MAX_RESENDS || locked}
            onClick={(e) => {
              e.stopPropagation();
              resend.mutate();
            }}
          >
            {t('otp.resend')}
          </button>
        )}
      </p>

      <div className="mt-auto pt-5">
        <Button
          icon={<Check size={18} strokeWidth={2} />}
          disabled={code.length !== LENGTH || locked}
          loading={verify.isPending}
          onClick={() => submit(code)}
        >
          {t('otp.cta')}
        </Button>
      </div>
    </main>
  );
}
