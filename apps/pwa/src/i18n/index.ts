import type { Language } from '@bazila/shared';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import ff from './ff.json';
import fr from './fr.json';
import srr from './srr.json';
import wo from './wo.json';

const KEY = 'bazila.language';
function storedLanguage(): Language {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'wo' || v === 'fr' || v === 'ff' || v === 'srr') return v;
  } catch {
    /* ignore */
  }
  return 'fr';
}

/**
 * Wolof, pulaar et sérère : fichiers présents mais quasi vides → repli sur le français
 * tant que les traductions validées ne sont pas livrées (US-ONB-005, note produit).
 */
void i18n.use(initReactI18next).init({
  resources: {
    fr: { translation: fr },
    wo: { translation: wo },
    ff: { translation: ff },
    srr: { translation: srr },
  },
  lng: storedLanguage(),
  fallbackLng: 'fr',
  interpolation: { escapeValue: false },
});

export function persistLanguage(l: Language) {
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* ignore */
  }
  void i18n.changeLanguage(l);
  document.documentElement.lang = l;
}

export default i18n;
