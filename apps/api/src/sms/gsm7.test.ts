import { describe, expect, it } from 'vitest';
import { toGsm7 } from './provider.js';

describe('toGsm7', () => {
  it('garde les accents GSM et remplace le reste', () => {
    const amount = (2900).toLocaleString('fr-FR');
    expect(
      toGsm7(`BAZILA : commande confirmée (${amount} FCFA), reçue dès l'envoi, équipe, être`),
    ).toBe("BAZILA : commande confirmée (2 900 FCFA), recue dès l'envoi, équipe, etre");
  });
  it('laisse un message OTP intact', () => {
    const m = 'Votre code BAZILA : 123456\nValable 5 min.\n\n@bazila.sn #123456';
    expect(toGsm7(m)).toBe(m);
  });
});
