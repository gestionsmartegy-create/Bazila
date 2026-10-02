import { useLayoutEffect } from 'react';

/**
 * iOS (PWA installée) peint la zone sous l'indicateur d'accueil et la barre de statut avec la
 * couleur de fond du document, pas avec celle de l'écran. Chaque écran déclare donc sa couleur,
 * appliquée à <html> et au meta theme-color.
 */
export const SCREEN_BG = { surface: '#FFFFFF', app: '#F2F2F7', brand: '#0B6B3A' } as const;

export function useScreenBackground(color: string) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const prev = root.style.backgroundColor;
    root.style.backgroundColor = color;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const prevMeta = meta?.content;
    if (meta) meta.content = color;
    return () => {
      root.style.backgroundColor = prev;
      if (meta && prevMeta) meta.content = prevMeta;
    };
  }, [color]);
}
