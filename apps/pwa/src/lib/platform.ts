/**
 * Cible de build (ADR 003) : `web` (PWA) ou `native` (apps Android et iOS via Capacitor).
 * Le build natif n'a ni service worker, ni invite d'installation, ni passkey.
 */
export const isNative = (): boolean => import.meta.env.VITE_TARGET === 'native';

const DEVICE_KEY = 'bazila.deviceToken';

/**
 * Jeton d'appareil de l'app native (US-MOB-001, API-MOB-001) : dans la WebView, le cookie `bz_device`
 * de l'API est tiers et iOS le bloque. L'app crée son propre jeton (32 octets aléatoires) et l'envoie
 * dans l'en-tête `X-Bazila-Device`. Stockage web pour l'instant ; Keychain / Keystore avec US-MOB-003.
 */
export function nativeDeviceToken(): string | null {
  if (!isNative()) return null;
  try {
    let t = localStorage.getItem(DEVICE_KEY);
    if (!t) {
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      t = btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
      localStorage.setItem(DEVICE_KEY, t);
    }
    return t;
  } catch {
    return null;
  }
}
