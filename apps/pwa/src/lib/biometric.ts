/**
 * US-MOB-005 · Déverrouiller l'app avec la biométrie du téléphone (apps natives uniquement).
 *
 * Le PIN est rangé dans le Keychain (iOS) ou le Keystore (Android), protégé par la biométrie
 * (`BIOMETRY_CURRENT_SET`) : le système ne le rend qu'après Face ID / Touch ID / empreinte, et
 * l'invalide si une nouvelle empreinte ou un nouveau visage est enregistré. Le PIN reste le secours.
 *
 * - iOS : Face ID ou Touch ID selon l'appareil.
 * - Android : biométrie « forte » (classe 3) exigée par le Keystore, en pratique l'empreinte ;
 *   la reconnaissance faciale de la plupart des Android est « faible » et n'est pas proposée.
 */
import { isNative } from './platform.js';

export type BiometricKind = 'face-id' | 'touch-id' | 'fingerprint' | 'biometric';

const server = (userId: string) => `sn.bazila.market.pin.${userId}`;
const DECLINED = (userId: string) => `bazila.bioDeclined.${userId}`;

const plugin = () => import('@capgo/capacitor-native-biometric');

/** Type de biométrie utilisable pour protéger le PIN, ou null si indisponible (web, aucun capteur…). */
export async function biometricKind(): Promise<BiometricKind | null> {
  if (!isNative()) return null;
  try {
    const { NativeBiometric, BiometryType } = await plugin();
    const { Capacitor } = await import('@capacitor/core');
    const r = await NativeBiometric.isAvailable();
    if (Capacitor.getPlatform() === 'android') {
      // Le Keystore n'accepte que la biométrie forte pour une clé protégée.
      if (!r.strongBiometryIsAvailable) return null;
      return r.biometryType === BiometryType.FINGERPRINT ? 'fingerprint' : 'biometric';
    }
    if (!r.isAvailable) return null;
    if (r.biometryType === BiometryType.FACE_ID) return 'face-id';
    if (r.biometryType === BiometryType.TOUCH_ID) return 'touch-id';
    return null;
  } catch {
    return null;
  }
}

/** La biométrie est-elle activée pour ce compte sur cet appareil ? */
export async function biometricEnabled(userId: string): Promise<boolean> {
  if (!isNative()) return false;
  try {
    const { NativeBiometric } = await plugin();
    return (await NativeBiometric.isCredentialsSaved({ server: server(userId) })).isSaved;
  } catch {
    return false;
  }
}

/** Range le PIN derrière la biométrie (Android : demande une empreinte pour confirmer). */
export async function enableBiometric(userId: string, pin: string): Promise<void> {
  const { NativeBiometric, AccessControl } = await plugin();
  await NativeBiometric.setCredentials({
    server: server(userId),
    username: userId,
    password: pin,
    accessControl: AccessControl.BIOMETRY_CURRENT_SET,
  });
  setDeclined(userId, false);
}

export async function disableBiometric(userId: string): Promise<void> {
  if (!isNative()) return;
  try {
    const { NativeBiometric } = await plugin();
    await NativeBiometric.deleteCredentials({ server: server(userId) });
  } catch {
    /* rien à supprimer */
  }
}

export class BiometricCancelled extends Error {}

/**
 * Demande la biométrie et rend le PIN. Annulation → BiometricCancelled (rester sur l'écran).
 * Tout autre échec (biométrie changée, PIN supprimé) désactive la biométrie : le PIN prend le relais.
 */
export async function unlockWithBiometric(userId: string, reason: string): Promise<string> {
  const { NativeBiometric } = await plugin();
  try {
    const c = await NativeBiometric.getSecureCredentials({
      server: server(userId),
      reason,
      title: 'BAZILA',
      subtitle: reason,
      negativeButtonText: 'Code PIN',
    });
    return c.password;
  } catch (e) {
    const code = String((e as { code?: unknown }).code ?? '');
    // Annulation ou échec ponctuel (visage non reconnu, verrouillage temporaire, « Code PIN ») :
    // la biométrie reste active. Sinon (21 : PIN invalidé par un changement de biométrie, 1/3/14 :
    // biométrie retirée du téléphone), on la désactive.
    if (['2', '4', '10', '11', '13', '15', '16', '17'].includes(code))
      throw new BiometricCancelled(code);
    await disableBiometric(userId);
    throw e;
  }
}

/** L'utilisateur a refusé la proposition : on ne la répète pas à chaque connexion. */
export function biometricDeclined(userId: string): boolean {
  try {
    return localStorage.getItem(DECLINED(userId)) === '1';
  } catch {
    return false;
  }
}
export function setDeclined(userId: string, v: boolean) {
  try {
    if (v) localStorage.setItem(DECLINED(userId), '1');
    else localStorage.removeItem(DECLINED(userId));
  } catch {
    /* ignore */
  }
}

/**
 * PIN qui vient d'être validé, gardé en mémoire le temps de proposer la biométrie juste après
 * (jamais écrit sur disque, effacé à la lecture).
 */
let pending: { userId: string; pin: string } | null = null;
export function holdPinForBiometric(userId: string, pin: string) {
  pending = { userId, pin };
}
export function takeHeldPin(): { userId: string; pin: string } | null {
  const p = pending;
  pending = null;
  return p;
}

/** Proposer l'activation après une connexion par PIN réussie ? */
export async function shouldOfferBiometric(userId: string): Promise<boolean> {
  if (!isNative() || biometricDeclined(userId)) return false;
  if (!(await biometricKind())) return false;
  return !(await biometricEnabled(userId));
}

/**
 * Où aller après une connexion par PIN réussie dans l'app : proposer la biométrie si elle est
 * disponible, pas encore activée et pas refusée ; sinon l'accueil.
 */
export async function routeAfterPin(
  userId: string,
  pin: string,
): Promise<'/home' | '/onboarding/passkey'> {
  if (!(await shouldOfferBiometric(userId))) return '/home';
  holdPinForBiometric(userId, pin);
  return '/onboarding/passkey';
}
