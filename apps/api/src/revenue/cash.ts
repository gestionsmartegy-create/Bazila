import { COMMISSION_PAID } from '../orders/commission-repo.js';
import type { OrderItemRecord, OrderRecord } from '../orders/repo.js';

const SOLD = ['delivered', 'picked_up'];

/**
 * Ventes d'un producteur qui comptent dans son solde. Une vente en espèces compte une fois que le
 * producteur a confirmé avoir reçu l'argent ; comme il garde le montant brut, son solde n'est
 * débité que de la commission (net − brut).
 *
 * `prepaid` : commandes payées à la livraison dont le producteur a déjà réglé la commission par
 * Wave / Orange Money pour les valider. Elle n'est alors pas reprise une seconde fois sur le solde.
 */
export function producerSales(
  producerId: string,
  items: OrderItemRecord[],
  byOrder: Map<string, OrderRecord>,
  prepaid: ReadonlySet<string> = new Set(),
) {
  const isCash = (i: OrderItemRecord) =>
    byOrder.get(i.orderId)?.paymentMethod === 'cash_on_delivery';
  const cashConfirmed = (i: OrderItemRecord) =>
    Boolean(byOrder.get(i.orderId)?.cashConfirmations[producerId]);
  // Part du producteur livrée ou remise, même si d'autres producteurs de la commande n'ont pas fini
  const delivered = (i: OrderItemRecord) => SOLD.includes(i.status);
  const net = (i: OrderItemRecord) => i.lineTotalFcfa - i.commissionFcfa;
  const sold = items.filter((i) => delivered(i) && (!isCash(i) || cashConfirmed(i)));
  const cashAwaiting = items.filter((i) => delivered(i) && isCash(i) && !cashConfirmed(i));
  const earned = sold.reduce((n, i) => n + net(i), 0);
  const cashCollected = sold.filter(isCash).reduce((n, i) => n + i.lineTotalFcfa, 0);
  const commissionPrepaid = sold
    .filter((i) => isCash(i) && prepaid.has(i.orderId))
    .reduce((n, i) => n + i.commissionFcfa, 0);
  return {
    sold,
    cashAwaiting,
    earned,
    cashCollected,
    credited: earned - cashCollected + commissionPrepaid,
    commissionPrepaid,
    net,
  };
}

/** Commandes dont le producteur a réglé la commission espèces (voir `producerSales`). */
export async function prepaidOrders(
  commissions:
    { listForProducer(id: string): Promise<{ orderId: string; status: string }[]> } | undefined,
  producerId: string,
): Promise<Set<string>> {
  if (!commissions) return new Set();
  return new Set(
    (await commissions.listForProducer(producerId))
      .filter((c) => (COMMISSION_PAID as readonly string[]).includes(c.status))
      .map((c) => c.orderId),
  );
}
