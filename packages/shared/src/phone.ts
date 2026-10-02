import { z } from 'zod';

/** Numéro mobile sénégalais au format E.164 : +221 suivi de 9 chiffres commençant par 7 (US-ONB-003). */
export const SenegalMobile = z
  .string()
  .transform((s) => s.replace(/[\s.-]/g, ''))
  .pipe(z.string().regex(/^\+2217\d{8}$/, 'Numéro mobile sénégalais attendu (+221 7X XXX XX XX)'));
export type SenegalMobile = z.infer<typeof SenegalMobile>;

/** Normalise une saisie locale « 77 123 45 67 » ou « 771234567 » en E.164. */
export function toE164Senegal(local: string): string {
  const digits = local.replace(/\D/g, '');
  const national = digits.startsWith('221') ? digits.slice(3) : digits;
  return `+221${national}`;
}

/** « +221 77 XXX XX XX » : masque d'affichage utilisé par les maquettes. */
export function maskPhone(e164: string): string {
  const m = /^\+221(\d{2})\d{7}$/.exec(e164);
  return m ? `+221 ${m[1]} XXX XX XX` : e164;
}
