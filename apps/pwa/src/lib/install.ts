/**
 * Installation de la PWA (US-ONB-006).
 * - Android/Chrome : l'événement `beforeinstallprompt` est capturé au démarrage (il peut arriver avant
 *   le rendu React) et rejoué plus tard par notre propre bannière.
 * - iOS/Safari : aucun prompt natif n'existe ; on affiche un tutoriel « Partager → Sur l'écran d'accueil ».
 */
import { isNative } from './platform.js';

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

export function captureInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    try {
      localStorage.setItem('bazila.installed', '1');
    } catch {
      /* ignore */
    }
    listeners.forEach((l) => l());
  });
}

export const onInstallChange = (l: () => void) => (
  listeners.add(l),
  () => void listeners.delete(l)
);
export const getDeferredPrompt = () => deferred;

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function isIos(): boolean {
  const ua = navigator.userAgent;
  const iPadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return /iPhone|iPad|iPod/.test(ua) || iPadOs;
}

/** Safari iOS « classique » ; Chrome/Firefox iOS ne peuvent pas ajouter à l'écran d'accueil avant iOS 16.4. */
export function isIosSafari(): boolean {
  const ua = navigator.userAgent;
  return isIos() && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

const SNOOZE_KEY = 'bazila.installSnoozedUntil';
export function isSnoozed(): boolean {
  try {
    const until = Number(localStorage.getItem(SNOOZE_KEY) ?? 0);
    return Date.now() < until;
  } catch {
    return false;
  }
}
export function snooze(days = 7) {
  try {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + days * 86_400_000));
  } catch {
    /* ignore */
  }
}

export type InstallMode = 'android' | 'ios' | 'ios-other-browser' | 'unavailable';
export function installMode(): InstallMode {
  // L'app des stores est déjà installée (ADR 003).
  if (isNative() || isStandalone()) return 'unavailable';
  if (deferred) return 'android';
  if (isIosSafari()) return 'ios';
  if (isIos()) return 'ios-other-browser';
  return 'unavailable';
}
