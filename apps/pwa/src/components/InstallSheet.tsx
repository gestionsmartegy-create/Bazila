import { BrandMark, Button } from '@bazila/ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getDeferredPrompt,
  installMode,
  onInstallChange,
  snooze,
  type InstallMode,
} from '../lib/install.js';

interface Props {
  open: boolean;
  onClose: () => void;
}

/** Feuille d'installation (US-ONB-006) : bannière Android ou tutoriel iOS en 2 étapes. */
export function InstallSheet({ open, onClose }: Props) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<InstallMode>(() => installMode());
  useEffect(() => onInstallChange(() => setMode(installMode())), []);

  if (!open || mode === 'unavailable') return null;

  const later = () => {
    snooze(7);
    onClose();
  };

  const installAndroid = async () => {
    const p = getDeferredPrompt();
    if (!p) return;
    await p.prompt();
    const { outcome } = await p.userChoice;
    if (outcome === 'accepted') onClose();
    else later();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end bg-black/40"
      role="presentation"
      onClick={later}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-title"
        className="w-full rounded-t-[28px] bg-surface px-page pt-5 safe-bottom shadow-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-pill bg-black/15" aria-hidden />
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[16px] bg-primary-dark text-white">
            <BrandMark className="h-9 w-9" aria-hidden />
          </div>
          <div>
            <h2 id="install-title" className="text-title2">
              {t('install.title')}
            </h2>
            <p className="text-body text-ink-secondary">{t('install.subtitle')}</p>
          </div>
        </div>

        {mode === 'ios' || mode === 'ios-other-browser' ? (
          <ol className="mt-5 flex flex-col gap-3">
            {mode === 'ios-other-browser' ? (
              <li className="rounded-card bg-gold-soft px-4 py-3 text-body">
                {t('install.ios.openSafari')}
              </li>
            ) : null}
            <li className="flex items-center gap-3 rounded-card bg-bg px-4 py-3">
              <span
                className="flex h-10 w-10 items-center justify-center rounded-pill bg-info-soft text-info"
                aria-hidden
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-6 w-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 3v12" />
                  <path d="m8 7 4-4 4 4" />
                  <path d="M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8" />
                </svg>
              </span>
              <span className="text-body">
                <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-pill bg-primary text-badge text-white">
                  1
                </span>
                {t('install.ios.step1')}
              </span>
            </li>
            <li className="flex items-center gap-3 rounded-card bg-bg px-4 py-3">
              <span
                className="flex h-10 w-10 items-center justify-center rounded-pill bg-info-soft text-info"
                aria-hidden
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-6 w-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="4" y="4" width="16" height="16" rx="4" />
                  <path d="M12 8v8M8 12h8" />
                </svg>
              </span>
              <span className="text-body">
                <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-pill bg-primary text-badge text-white">
                  2
                </span>
                {t('install.ios.step2')}
              </span>
            </li>
          </ol>
        ) : null}

        <div className="mt-5 flex flex-col gap-2">
          {mode === 'android' ? (
            <Button icon="⤓" onClick={() => void installAndroid()}>
              {t('install.cta')}
            </Button>
          ) : null}
          <Button variant="ghost" onClick={later}>
            {t('install.later')}
          </Button>
        </div>
      </section>
    </div>
  );
}
