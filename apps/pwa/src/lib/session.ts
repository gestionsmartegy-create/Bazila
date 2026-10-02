/** Jeton d'accès de session (provisoire jusqu'à US-AUTH-001 : cookie de rafraîchissement). */
const KEY = 'bazila.accessToken';
export function getAccessToken(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}
export function setAccessToken(t: string | null) {
  try {
    if (t) sessionStorage.setItem(KEY, t);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
