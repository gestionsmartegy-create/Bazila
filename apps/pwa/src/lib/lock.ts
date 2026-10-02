/** US-AUTH-005 : le verrouillage persiste si l'app est relancée. */
const KEY = 'bazila.lockedUntil';
export function setLockedUntil(ts: number) {
  try {
    localStorage.setItem(KEY, String(ts));
  } catch {
    /* ignore */
  }
}
export function getLockedUntil(): number | null {
  try {
    const v = Number(localStorage.getItem(KEY) ?? 0);
    return v > Date.now() ? v : null;
  } catch {
    return null;
  }
}
export function clearLock() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
