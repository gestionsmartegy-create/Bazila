import type { Notifier } from '../notifications/repo.js';
import type { WithdrawalRecord, WithdrawalsRepo } from '../revenue/repo.js';
import type { SmsProvider } from '../sms/provider.js';
import type { PayoutProvider } from './payout.js';

/**
 * Décaissement d'un retrait approuvé (API-WEB-007) : envoi chez l'opérateur, statut final,
 * notification et SMS au producteur. Une erreur de l'opérateur termine le retrait en `failed`
 * (le montant revient sur le solde).
 */
export async function executePayout(
  w: WithdrawalRecord,
  deps: {
    withdrawals: WithdrawalsRepo;
    payout: PayoutProvider;
    notify: Notifier;
    sms: SmsProvider;
    producerPhone: string;
  },
): Promise<WithdrawalRecord> {
  let settled = w;
  try {
    const r = await deps.payout.send({
      withdrawalId: w.id,
      amountFcfa: w.amountFcfa,
      phone: w.destinationPhone,
    });
    settled = (await deps.withdrawals.settle(w.id, r.status, r.providerRef)) ?? w;
  } catch {
    settled = (await deps.withdrawals.settle(w.id, 'failed', null)) ?? w;
  }
  const amount = w.amountFcfa.toLocaleString('fr-FR');
  const dest = `Wave ${w.destinationPhone.slice(-2).padStart(4, '•')}`;
  const title =
    settled.status === 'done'
      ? 'Retrait effectué ✓'
      : settled.status === 'failed'
        ? 'Retrait échoué'
        : 'Retrait en cours';
  await deps.notify({
    userId: w.userId,
    type: 'payment',
    title,
    body:
      settled.status === 'failed'
        ? `Le retrait de ${amount} FCFA n'a pas pu être envoyé. Le montant est revenu sur votre solde.`
        : `${amount} FCFA vers ${dest}.`,
    link: '/producer/revenue',
  });
  await deps.sms.send(
    deps.producerPhone,
    settled.status === 'failed'
      ? `BAZILA : le retrait de ${amount} FCFA a échoué, le montant est revenu sur votre solde.`
      : `BAZILA : retrait de ${amount} FCFA vers Wave ${settled.status === 'done' ? 'effectué' : 'en cours'}.`,
  );
  return settled;
}
