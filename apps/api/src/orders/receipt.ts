import PDFDocument from 'pdfkit';
import type { OrderItemRecord, OrderRecord, PaymentRecord } from './repo.js';

/** Qui reçoit le reçu : l'acheteur (tout), un producteur (ses lignes, commission) ou le contrôle. */
export type ReceiptAudience =
  { kind: 'buyer' } | { kind: 'producer'; producerId: string } | { kind: 'admin' };

export interface ReceiptInput {
  order: OrderRecord;
  items: OrderItemRecord[];
  payments: PaymentRecord[];
  buyerName: string;
  producerNames: Record<string, string>;
  kioskName: string | null;
  audience: ReceiptAudience;
  issuedAt?: Date;
}

const METHOD: Record<string, string> = {
  wave: 'Wave',
  orange_money: 'Orange Money',
  free_money: 'Free Money',
  cash_on_delivery: 'Espèces à la livraison',
};
const PAYMENT_STATUS: Record<string, string> = {
  pending: 'En attente',
  succeeded: 'Payé',
  failed: 'Échoué',
  cancelled: 'Annulé',
};

/** Les polices PDF standard ne connaissent pas l'espace fine insécable de fr-FR. */
export const fcfa = (n: number) =>
  `${Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;
const day = (d: Date) =>
  `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** Statut du paiement tel qu'il figure sur le reçu (espèces : double confirmation). */
export const paymentState = (o: OrderRecord, payments: PaymentRecord[], producerIds: string[]) => {
  const latest = payments[0] ?? null;
  if (o.paymentMethod !== 'cash_on_delivery')
    return {
      label: PAYMENT_STATUS[latest?.status ?? 'pending'] ?? '—',
      settled: latest?.status === 'succeeded',
    };
  const allProducers = producerIds.every((id) => o.cashConfirmations[id]);
  const settled = Boolean(o.buyerConfirmedAt) && allProducers;
  return {
    label: settled
      ? 'Payé en espèces, confirmé par les deux parties'
      : o.buyerConfirmedAt
        ? 'Espèces : en attente de la confirmation du producteur'
        : allProducers
          ? "Espèces : en attente de la confirmation de l'acheteur"
          : 'Espèces : en attente des confirmations',
    settled,
  };
};

export interface ReceiptDeps {
  orders: Pick<import('./repo.js').OrdersRepo, 'listItems' | 'listPayments'>;
  users: Pick<import('../users/repo.js').UsersRepo, 'findById'>;
  cart: Pick<import('../cart/repo.js').CartRepo, 'findKiosk'>;
}

/** Rassemble les données d'une commande et produit son reçu PDF. */
export async function buildReceipt(
  d: ReceiptDeps,
  order: OrderRecord,
  audience: ReceiptAudience,
): Promise<Buffer> {
  const [items, payments, buyer, kiosk] = await Promise.all([
    d.orders.listItems(order.id),
    d.orders.listPayments(order.id),
    d.users.findById(order.buyerId),
    order.kioskId ? d.cart.findKiosk(order.kioskId) : null,
  ]);
  const fullName = (u: { firstName: string | null; lastName: string | null } | null) =>
    [u?.firstName, u?.lastName].filter(Boolean).join(' ') || '—';
  const producerNames: Record<string, string> = {};
  for (const id of new Set(items.map((i) => i.producerId)))
    producerNames[id] = fullName(await d.users.findById(id));
  return renderReceipt({
    order,
    items,
    payments,
    buyerName: fullName(buyer),
    producerNames,
    kioskName: kiosk?.name ?? null,
    audience,
  });
}

export const receiptFileName = (o: OrderRecord) => `recu-${o.reference}.pdf`;

export function renderReceipt(r: ReceiptInput): Promise<Buffer> {
  const { order: o, audience } = r;
  const items =
    audience.kind === 'producer'
      ? r.items.filter((i) => i.producerId === audience.producerId)
      : r.items;
  const producerIds = [...new Set(r.items.map((i) => i.producerId))];
  const state = paymentState(o, r.payments, producerIds);

  const doc = new PDFDocument({
    size: 'A4',
    margin: 48,
    info: { Title: `Reçu ${o.reference}`, Author: 'BAZILA' },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const ink = '#1f1f1f';
  const muted = '#6b6b6b';
  const line = '#dddddd';
  const green = '#00853F';
  const left = 48;
  const right = doc.page.width - 48;
  const width = right - left;

  // En-tête
  doc.fillColor(green).font('Helvetica-Bold').fontSize(20).text('BAZILA', left, 48);
  doc.fillColor(muted).font('Helvetica').fontSize(9).text('Marché agricole du Sénégal', left, 72);
  doc
    .fillColor(ink)
    .font('Helvetica-Bold')
    .fontSize(14)
    .text(audience.kind === 'producer' ? 'Reçu de vente' : 'Reçu de paiement', left, 48, {
      width,
      align: 'right',
    });
  doc
    .fillColor(muted)
    .font('Helvetica')
    .fontSize(9)
    .text(`${o.reference} · émis le ${day(r.issuedAt ?? new Date())}`, left, 68, {
      width,
      align: 'right',
    });
  doc.moveTo(left, 96).lineTo(right, 96).strokeColor(line).lineWidth(0.5).stroke();

  // Parties
  let y = 112;
  const field = (label: string, value: string, x: number, w: number) => {
    doc.fillColor(muted).font('Helvetica').fontSize(8).text(label, x, y, { width: w });
    doc
      .fillColor(ink)
      .font('Helvetica')
      .fontSize(10)
      .text(value, x, y + 11, { width: w });
  };
  const col = width / 3;
  field('Acheteur', r.buyerName, left, col - 8);
  field(
    audience.kind === 'producer'
      ? 'Producteur'
      : producerIds.length > 1
        ? 'Producteurs'
        : 'Producteur',
    (audience.kind === 'producer' ? [audience.producerId] : producerIds)
      .map((id) => r.producerNames[id] ?? '—')
      .join(', '),
    left + col,
    col - 8,
  );
  field('Commande du', day(o.createdAt), left + 2 * col, col);
  y += 36;
  field(
    o.mode === 'delivery' ? 'Livraison' : 'Retrait au kiosque',
    o.mode === 'delivery' ? (o.addressLine ?? '—') : (r.kioskName ?? '—'),
    left,
    2 * col - 8,
  );
  field('Moyen de paiement', METHOD[o.paymentMethod] ?? o.paymentMethod, left + 2 * col, col);
  y += 44;

  // Lignes
  const cols = [left, left + width * 0.5, left + width * 0.66, left + width * 0.82];
  doc.fillColor(muted).font('Helvetica').fontSize(8);
  doc.text('Produit', cols[0]!, y);
  doc.text('Quantité', cols[1]!, y, { width: width * 0.14, align: 'right' });
  doc.text('Prix / kg', cols[2]!, y, { width: width * 0.14, align: 'right' });
  doc.text('Montant', cols[3]!, y, { width: width * 0.18, align: 'right' });
  y += 14;
  doc.moveTo(left, y).lineTo(right, y).strokeColor(line).stroke();
  y += 8;
  doc.fillColor(ink).fontSize(10);
  for (const i of items) {
    if (y > doc.page.height - 160) {
      doc.addPage();
      y = 48;
    }
    doc.text(i.productName + (i.negotiated ? ' (prix négocié)' : ''), cols[0]!, y, {
      width: width * 0.48,
    });
    doc.text(`${i.qtyKg} kg`, cols[1]!, y, { width: width * 0.14, align: 'right' });
    doc.text(fcfa(i.unitPricePerKg), cols[2]!, y, { width: width * 0.14, align: 'right' });
    doc.text(fcfa(i.lineTotalFcfa), cols[3]!, y, { width: width * 0.18, align: 'right' });
    y += 20;
  }
  doc.moveTo(left, y).lineTo(right, y).strokeColor(line).stroke();
  y += 10;

  // Totaux
  const total = (label: string, value: string, bold = false) => {
    doc
      .fillColor(bold ? ink : muted)
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(bold ? 11 : 10);
    doc.text(label, left + width * 0.5, y, { width: width * 0.3 });
    doc.fillColor(ink).text(value, cols[3]!, y, { width: width * 0.18, align: 'right' });
    y += bold ? 20 : 16;
  };
  if (audience.kind === 'producer') {
    const gross = items.reduce((n, i) => n + i.lineTotalFcfa, 0);
    const commission = items.reduce((n, i) => n + i.commissionFcfa, 0);
    total('Ventes', fcfa(gross));
    total('Commission BAZILA', `- ${fcfa(commission)}`);
    total('Net producteur', fcfa(gross - commission), true);
    if (o.paymentMethod === 'cash_on_delivery') total('Encaissé en espèces', fcfa(gross));
  } else {
    total('Sous-total', fcfa(o.subtotalFcfa));
    total('Livraison', o.deliveryFeeToAgree ? 'À convenir' : fcfa(o.deliveryFeeFcfa));
    total('Total', fcfa(o.totalFcfa), true);
    if (audience.kind === 'admin') total('Commission BAZILA', fcfa(o.commissionFcfa));
  }
  y += 12;

  // Paiement
  doc.fillColor(muted).font('Helvetica').fontSize(8).text('Paiement', left, y);
  y += 12;
  doc
    .fillColor(state.settled ? green : ink)
    .font('Helvetica-Bold')
    .fontSize(10)
    .text(state.label, left, y, { width });
  y += 16;
  doc.fillColor(ink).font('Helvetica').fontSize(9);
  if (o.paymentMethod === 'cash_on_delivery') {
    doc.text(
      `Acheteur : ${o.buyerConfirmedAt ? `marchandise reçue et payée, confirmé le ${day(o.buyerConfirmedAt)}` : 'pas encore confirmé'}`,
      left,
      y,
      { width },
    );
    y += 14;
    for (const id of audience.kind === 'producer' ? [audience.producerId] : producerIds) {
      const at = o.cashConfirmations[id];
      doc.text(
        `${r.producerNames[id] ?? 'Producteur'} : ${at ? `espèces reçues, confirmé le ${day(new Date(at))}` : 'pas encore confirmé'}`,
        left,
        y,
        { width },
      );
      y += 14;
    }
  } else {
    const paid = r.payments.find((p) => p.status === 'succeeded');
    if (paid) {
      doc.text(
        `${METHOD[paid.provider] ?? paid.provider} · ${fcfa(paid.amountFcfa)} · ${day(paid.updatedAt)}${paid.providerRef ? ` · réf. ${paid.providerRef}` : ''}`,
        left,
        y,
        { width },
      );
      y += 14;
    }
  }

  // Pied de page
  doc
    .fillColor(muted)
    .font('Helvetica')
    .fontSize(8)
    .text(
      "Toutes les transactions passent par la plateforme BAZILA. En cas de problème, ouvrez un litige depuis la commande dans l'application.",
      left,
      doc.page.height - 84,
      { width, align: 'center' },
    );
  doc.end();
  return done;
}
