import type { Config } from 'tailwindcss';

/**
 * Tokens du design system BAZILA (docs/design/design-system.md).
 * Police : Inter. Couleurs, rayons, hauteurs et espacements issus des maquettes v2.0.
 */
const preset: Omit<Config, 'content'> = {
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: '#00A550', dark: '#0B6B3A', soft: '#E6F6EE', muted: '#8FD1AE' },
        gold: { DEFAULT: '#FFB800', soft: '#FFF4D6' },
        destructive: { DEFAULT: '#FF3B30', soft: '#FFE5E3' },
        info: { DEFAULT: '#007AFF', soft: '#E5F1FF' },
        bg: '#F2F2F7',
        surface: '#FFFFFF',
        ink: { DEFAULT: '#1D1D1F', secondary: '#6E6E73' },
      },
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
      fontSize: {
        display: ['32px', { lineHeight: '38px', fontWeight: '800' }],
        title1: ['24px', { lineHeight: '30px', fontWeight: '700' }],
        title2: ['20px', { lineHeight: '26px', fontWeight: '700' }],
        body: ['16px', { lineHeight: '22px', fontWeight: '500' }],
        caption: ['12px', { lineHeight: '16px', fontWeight: '600' }],
        price: ['32px', { lineHeight: '36px', fontWeight: '900' }],
        badge: ['11px', { lineHeight: '14px', fontWeight: '700', letterSpacing: '0.04em' }],
      },
      borderRadius: { card: '20px', button: '16px', pill: '100px' },
      spacing: { page: '20px', cardgap: '12px', section: '28px' },
      height: { cta: '56px', listitem: '64px', iconbtn: '44px' },
      width: { iconbtn: '44px' },
      minHeight: { cta: '56px' },
      boxShadow: { card: '0 2px 12px rgba(29, 29, 31, 0.06)' },
    },
  },
};

export default preset;
