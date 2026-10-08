/**
 * Session de l'administration web : le jeton d'accès vit dans l'onglet (sessionStorage) et
 * disparaît à sa fermeture. Aucun compte n'est mémorisé : la console peut tourner sur un poste partagé.
 */
const KEY = 'bazila.admin.accessToken';
const listeners = new Set<() => void>();

export function getToken(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}
export function setToken(token: string | null) {
  try {
    if (token) sessionStorage.setItem(KEY, token);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* stockage indisponible : la session ne survivra pas au rechargement */
  }
  listeners.forEach((l) => l());
}
export function onSessionChange(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
