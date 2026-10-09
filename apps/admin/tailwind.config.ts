import type { Config } from 'tailwindcss';

/**
 * Charte de l'administration web (Figma admin, page « Livraison ») : vert action, texte presque noir,
 * fond blanc, accents Manus (lavande, ambre, corail, menthe). Distincte de la PWA.
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        action: { DEFAULT: '#007F40', dark: '#006532', soft: '#E8F5ED', line: '#BFE0CC' },
        ink: { DEFAULT: '#132019', muted: '#5E6661', faint: '#8A928D' },
        page: '#F5F7F5',
        surface: '#FFFFFF',
        line: { DEFAULT: '#DCE3DD', soft: '#ECF0ED' },
        lavender: { DEFAULT: '#F0EFFF', ink: '#6258A0' },
        amber: { DEFAULT: '#FFF5DA', ink: '#866315' },
        coral: { DEFAULT: '#FFF0ED', ink: '#B24F59' },
        mint: { DEFAULT: '#E7F8F0', ink: '#17784A' },
        night: '#132019',
        forest: '#254D36',
        plum: '#42396E',
      },
      fontFamily: { sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'] },
      fontSize: {
        title: ['28px', { lineHeight: '34px', fontWeight: '600' }],
        h2: ['18px', { lineHeight: '24px', fontWeight: '600' }],
        body: ['14px', { lineHeight: '20px' }],
        table: ['13px', { lineHeight: '18px' }],
        eyebrow: ['11px', { lineHeight: '14px', fontWeight: '600', letterSpacing: '0.06em' }],
      },
      borderRadius: { ctl: '8px', card: '12px', badge: '6px' },
      boxShadow: { card: '0 1px 2px rgba(19,32,25,.04)', pop: '0 20px 50px rgba(19,32,25,.18)' },
      width: { side: '248px' },
    },
  },
} satisfies Config;
