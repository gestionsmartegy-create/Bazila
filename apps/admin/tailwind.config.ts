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
        action: { DEFAULT: '#007F40', dark: '#006532', soft: '#EEF6F1', line: '#BFE0CC' },
        // Couleurs du drapeau : réservées aux états (vert = bon, jaune = attente, rouge = problème)
        flag: { green: '#00853F', yellow: '#FDEF42', red: '#E31B23' },
        ink: { DEFAULT: '#171717', muted: '#525252', faint: '#737373' },
        page: '#FAFAFA',
        surface: '#FFFFFF',
        line: { DEFAULT: '#E8E8E8', soft: '#F2F2F2' },
        lavender: { DEFAULT: '#F4F4F5', ink: '#525252' },
        amber: { DEFAULT: '#FFFBE0', ink: '#6B5A00' },
        coral: { DEFAULT: '#FDEEEE', ink: '#C4161C' },
        mint: { DEFAULT: '#EEF6F1', ink: '#00753A' },
        night: '#171717',
        forest: '#171717',
        plum: '#171717',
      },
      fontFamily: { sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'] },
      fontSize: {
        title: ['28px', { lineHeight: '34px', fontWeight: '500' }],
        h2: ['16px', { lineHeight: '24px', fontWeight: '500' }],
        body: ['14px', { lineHeight: '20px' }],
        table: ['13px', { lineHeight: '18px' }],
        eyebrow: ['12px', { lineHeight: '16px', fontWeight: '400' }],
      },
      borderRadius: { ctl: '8px', card: '12px', badge: '6px' },
      boxShadow: { card: '0 1px 2px rgba(0,0,0,.04)', pop: '0 8px 24px rgba(0,0,0,.08)' },
      width: { side: '248px' },
    },
  },
} satisfies Config;
