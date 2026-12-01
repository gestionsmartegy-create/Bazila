import { describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/app', () => ({ App: {} }));
vi.mock('@capacitor/splash-screen', () => ({ SplashScreen: {} }));
vi.mock('@capacitor/status-bar', () => ({ StatusBar: {}, Style: {} }));
const { appPathFromUrl } = await import('./native.js');

describe('appPathFromUrl', () => {
  const id = '5692533f-89bf-4139-a2da-ac9699bee189';
  it('retour de paiement → écran de suivi du paiement dans l’app', () => {
    expect(appPathFromUrl(`bazila://orders/${id}/payment?result=success`)).toBe(
      `/orders/${id}/payment?result=success`,
    );
    expect(appPathFromUrl(`bazila://orders/${id}/payment`)).toBe(`/orders/${id}/payment`);
  });
  it('refuse tout autre lien', () => {
    expect(appPathFromUrl('bazila://profile')).toBeNull();
    expect(appPathFromUrl(`bazila://orders/${id}/payment?result=x&next=//evil`)).toBeNull();
    expect(appPathFromUrl('https://evil.example/orders/x/payment')).toBeNull();
  });
});
