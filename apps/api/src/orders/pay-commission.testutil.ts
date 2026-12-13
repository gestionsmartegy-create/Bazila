import type { FastifyInstance } from 'fastify';

/**
 * Tests : le producteur règle la commission de sa part d'une commande payée à la livraison, via le
 * simulateur de paiement (jamais un vrai encaisseur). Renvoie l'identifiant du paiement.
 */
export async function payCashCommission(
  app: FastifyInstance,
  orderId: string,
  producer: Record<string, string>,
  outcome: 'succeeded' | 'failed' | 'cancelled' = 'succeeded',
): Promise<string> {
  const pay = await app.inject({
    method: 'POST',
    url: `/v1/me/producer/orders/${orderId}/commission/pay`,
    headers: producer,
    payload: { method: 'wave' },
  });
  if (pay.statusCode !== 200) throw new Error(`commission/pay ${pay.statusCode} ${pay.body}`);
  const { paymentId } = pay.json() as { paymentId: string };
  const settle = await app.inject({
    method: 'POST',
    url: `/v1/payments/mock/${paymentId}/settle`,
    headers: producer,
    payload: { outcome },
  });
  if (settle.statusCode !== 200) throw new Error(`settle ${settle.statusCode} ${settle.body}`);
  return paymentId;
}
