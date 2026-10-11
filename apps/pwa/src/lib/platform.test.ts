import { afterEach, describe, expect, it, vi } from 'vitest';
import { isNative, nativeDeviceToken } from './platform.js';

describe('cible native (US-MOB-001)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    localStorage.clear();
  });

  it('le build web n’envoie aucun jeton d’appareil', () => {
    expect(isNative()).toBe(false);
    expect(nativeDeviceToken()).toBeNull();
  });

  it('l’app native crée un jeton base64url de 43 caractères, puis le réutilise', () => {
    vi.stubEnv('VITE_TARGET', 'native');
    const t = nativeDeviceToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(nativeDeviceToken()).toBe(t);
  });
});
