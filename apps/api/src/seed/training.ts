/**
 * Données de formation du Control Room (staging uniquement) : à lancer APRÈS seed:demo.
 *   DATABASE_URL=... pnpm --filter @bazila/api seed:training
 *
 * Crée, de façon déterministe :
 *   - 12 producteurs (KYC validés, en attente, en second contrôle, refusés, non soumis) avec produits
 *     et pièces « SPÉCIMEN – FORMATION » ;
 *   - 24 acheteurs, 6 franchisés, 2 agents, 10 kiosques dans tout le Sénégal (tous les états) ;
 *   - ~12 mois de commandes payées par Wave, Orange Money ou en espèces, commission BAZILA 3 % ;
 *   - des retraits dans tous les états, des litiges, des tickets support, une récupération de compte,
 *     des demandes de franchise et deux relevés de compte (dont un avec un écart volontaire).
 *
 * Idempotent : les comptes, produits et kiosques sont mis à jour ; l'activité (commandes, retraits,
 * litiges, tickets, relevés) n'est créée qu'une fois (repère : commandes « BZ-9xxxx »).
 */
import { and, eq, inArray, like, sql } from 'drizzle-orm';
import { DrizzleAdminRepo } from '../admin/repo.drizzle.js';
import { normalize } from '../catalog/repo.js';
import { createDb } from '../db/client.js';
import {
  accountRecoveries,
  adminAuditLog,
  disputes,
  franchiseRequests,
  kioskChecks,
  kioskStock,
  kiosks,
  kycDocuments,
  orderEvents,
  orderItems,
  orders,
  payments,
  products,
  supportTickets,
  userRoles,
  users,
  withdrawals,
} from '../db/schema.js';
import { storageFromEnv } from '../storage/s3.js';
import { env } from '../env.js';
import {
  TRAINING_AGENTS,
  TRAINING_BUYERS,
  TRAINING_DISPUTES,
  TRAINING_KIOSKS,
  TRAINING_PRODUCERS,
  TRAINING_TICKETS,
  buyerPhone,
  type TrainingProducer,
} from './training-data.js';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL manquant');
  process.exit(1);
}
const db = createDb(url);
const storage = storageFromEnv(env);
const COMMISSION = 3;
const DAY = 86_400_000;
const HOUR = 3_600_000;
const NOW = Date.now();

// Générateur pseudo-aléatoire déterministe : les mêmes données à chaque exécution.
let seed = 20261206;
const rnd = () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
  return seed / 2 ** 31;
};
const pick = <T>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!;
const between = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

// ---------- Comptes

type Role = 'producteur' | 'acheteur' | 'franchise' | 'agent' | 'admin' | 'super_admin';
async function upsertUser(
  phone: string,
  v: Partial<typeof users.$inferInsert>,
  roles: Role[],
): Promise<string> {
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.phone, phone))
    .limit(1);
  let id = existing?.id;
  if (id) await db.update(users).set(v).where(eq(users.id, id));
  else {
    const [row] = await db
      .insert(users)
      .values({ phone, language: 'fr', ...v })
      .returning({ id: users.id });
    id = row!.id;
  }
  const have = await db
    .select({ role: userRoles.role })
    .from(userRoles)
    .where(eq(userRoles.userId, id));
  for (const role of roles)
    if (!have.some((r) => r.role === role)) await db.insert(userRoles).values({ userId: id, role });
  return id;
}

const [admin] = await db
  .select({ id: users.id })
  .from(users)
  .where(eq(users.phone, '+221770000100'))
  .limit(1);
if (!admin) {
  console.error('Lancez d’abord seed:demo (compte admin +221770000100 introuvable).');
  process.exit(1);
}
const adminId = admin.id;
const audit = (
  action: string,
  targetUserId: string | null,
  details: Record<string, unknown>,
  at: number,
) =>
  db.insert(adminAuditLog).values({
    adminId,
    action,
    targetUserId,
    details: JSON.stringify(details),
    createdAt: new Date(at),
  });

// Commission BAZILA à 3 % et second contrôle des KYC à risque élevé (paramètres historisés)
await new DrizzleAdminRepo(db).setSettings(
  { producerCommissionPercent: COMMISSION, kycDualControlHighRisk: true },
  adminId,
);

// ---------- Producteurs, pièces KYC et produits

const producerIds = new Map<string, string>();
for (const p of TRAINING_PRODUCERS) {
  const submitted =
    p.kyc === 'none'
      ? null
      : new Date(NOW - (p.submittedHoursAgo ? p.submittedHoursAgo * HOUR : between(1, 20) * DAY));
  const id = await upsertUser(
    p.phone,
    {
      firstName: p.firstName,
      lastName: p.lastName,
      language: pick(['wo', 'fr'] as const),
      region: p.region,
      commune: p.commune,
      surfaceHa: p.surfaceDha,
      bio: p.bio,
      isCertified: p.certified ?? false,
      kycStatus:
        p.kyc === 'approved'
          ? 'approved'
          : p.kyc === 'rejected'
            ? 'rejected'
            : p.kyc === 'none'
              ? 'none'
              : 'pending',
      kycRejectionReason: p.rejection ? `${p.rejection.label} — ${p.rejection.details}` : null,
      kycSubmittedAt: submitted,
      createdAt: new Date(NOW - between(120, 360) * DAY),
    },
    ['producteur'],
  );
  producerIds.set(p.phone, id);
  if (p.kyc !== 'none') await kycDocs(id, p);
  for (const pr of p.products) {
    const [existing] = await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.producerId, id), eq(products.name, pr.name)))
      .limit(1);
    const values = {
      producerId: id,
      name: pr.name,
      searchName: normalize(pr.name),
      category: pr.category,
      description: `${pr.name} — ${p.commune}. Données de formation.`,
      pricePerKg: pr.price,
      quantityKg: pr.qty,
      minOrderKg: 5,
      deliveryAvailable: true,
      pickupAvailable: true,
      status: pr.status ?? ('active' as const),
      updatedAt: new Date(),
    };
    if (existing) await db.update(products).set(values).where(eq(products.id, existing.id));
    else await db.insert(products).values(values);
  }
}

async function kycDocs(userId: string, p: TrainingProducer) {
  const have = await db
    .select({ id: kycDocuments.id })
    .from(kycDocuments)
    .where(eq(kycDocuments.userId, userId));
  if (have.length || !storage) return;
  const blur = p.rejection?.code === 'illisible';
  const expired = p.rejection?.code === 'expire';
  const docs = {
    cni_front: idFront(p, blur, expired),
    cni_back: idBack(p, blur),
    selfie: selfie(p),
    farm: farm(p),
  };
  for (const [type, svg] of Object.entries(docs)) {
    const key = `kyc/${userId}/${type}`;
    await storage.put(key, Buffer.from(svg), 'image/svg+xml');
    await db.insert(kycDocuments).values({
      userId,
      type: type as keyof typeof docs,
      objectKey: key,
      contentType: 'image/svg+xml',
    });
  }
}

// ---------- Acheteurs, franchisés, agents

const buyerIds: string[] = [];
for (const [i, [firstName, lastName, region, commune]] of TRAINING_BUYERS.entries())
  buyerIds.push(
    await upsertUser(
      buyerPhone(i),
      {
        firstName,
        lastName,
        region,
        commune,
        createdAt: new Date(NOW - between(30, 365) * DAY),
        kycStatus: i % 5 === 0 ? 'approved' : 'none',
      },
      ['acheteur'],
    ),
  );
for (const [phone, firstName, lastName] of TRAINING_AGENTS)
  await upsertUser(phone, { firstName, lastName, region: 'dakar' }, ['agent']);

// ---------- Kiosques : statut réseau, contrôles d'ouverture, franchisé

const STEPS = ['pre_dossier', 'audit_terrain', 'test_encaissement', 'activation'] as const;
const CHECKS: Record<string, string[]> = {
  a_valider: ['ok', 'manquant', 'manquant', 'manquant'],
  en_audit: ['ok', 'en_cours', 'manquant', 'manquant'],
  actif: ['ok', 'ok', 'ok', 'ok'],
  sous_surveillance: ['ok', 'ok', 'ok', 'ok'],
};
const NOTES: Record<string, string> = {
  pre_dossier: 'Bail, NINEA et pièce du gérant reçus',
  audit_terrain: 'Visite de l’agent terrain, photos de l’étalage',
  test_encaissement: 'Encaissement test Wave et espèces réussi',
  activation: 'Kiosque ouvert aux retraits',
};
async function setChecks(kioskId: string, status: string) {
  for (const [i, step] of STEPS.entries()) {
    const state = CHECKS[status]![i]!;
    const values = {
      kioskId,
      step,
      state,
      note: state === 'ok' ? NOTES[step]! : state === 'en_cours' ? 'Visite planifiée' : null,
      byUserId: state === 'manquant' ? null : adminId,
      updatedAt: new Date(NOW - (STEPS.length - i) * 3 * DAY),
    };
    await db
      .insert(kioskChecks)
      .values(values)
      .onConflictDoUpdate({ target: [kioskChecks.kioskId, kioskChecks.step], set: values });
  }
}
// Les 4 kiosques de seed:demo deviennent des kiosques actifs « complets »
for (const k of await db.select().from(kiosks)) {
  if (TRAINING_KIOSKS.some((t) => t.name === k.name)) continue;
  await db
    .update(kiosks)
    .set({ networkStatus: 'actif', activatedAt: k.activatedAt ?? new Date(NOW - 200 * DAY) })
    .where(eq(kiosks.id, k.id));
  await setChecks(k.id, 'actif');
}
for (const k of TRAINING_KIOSKS) {
  const franchiseeId = k.franchisee
    ? await upsertUser(
        k.franchisee.phone,
        {
          firstName: k.franchisee.firstName,
          lastName: k.franchisee.lastName,
          commune: k.commune,
          kycStatus: 'approved',
        },
        ['franchise'],
      )
    : null;
  const live = k.status === 'actif' || k.status === 'sous_surveillance';
  const values = {
    name: k.name,
    address: k.address,
    commune: k.commune,
    region: k.region,
    lat: Math.round(k.lat * 1e6),
    lng: Math.round(k.lng * 1e6),
    phone: k.phone,
    franchiseeId,
    isActive: live,
    networkStatus: k.status,
    activatedAt: live ? new Date(NOW - between(40, 250) * DAY) : null,
    surveillanceReason: k.surveillance ?? null,
    createdAt: new Date(NOW - between(10, 260) * DAY),
  };
  const [existing] = await db
    .select({ id: kiosks.id })
    .from(kiosks)
    .where(eq(kiosks.name, k.name))
    .limit(1);
  const id = existing
    ? (await db.update(kiosks).set(values).where(eq(kiosks.id, existing.id)), existing.id)
    : (await db.insert(kiosks).values(values).returning({ id: kiosks.id }))[0]!.id;
  await setChecks(id, k.status);
}

// ---------- NINEA, stocks des kiosques, récoltes et promotions (rejoué à chaque seed)

{
  const all = await db.select().from(kiosks).orderBy(kiosks.name);
  // NINEA : tous les kiosques ouverts ou en audit ; parmi les dossiers à valider, un seul l'a fourni
  let waiting = 0;
  for (const [i, k] of all.entries()) {
    const has = k.networkStatus !== 'a_valider' || waiting++ === 0;
    await db
      .update(kiosks)
      .set({ ninea: has ? `${String(4512300 + i * 137).padStart(7, '0')} 2G3` : null })
      .where(eq(kiosks.id, k.id));
  }
  // Stock : huit produits de référence, avec des scénarios d'alerte voulus pour la formation
  const REF = [
    { key: 'tomates', productName: 'Tomates', category: 'legumes', price: 450 },
    { key: 'oignons', productName: 'Oignons', category: 'legumes', price: 350 },
    { key: 'pommes', productName: 'Pommes de terre', category: 'tubercules', price: 400 },
    { key: 'mangues', productName: 'Mangues', category: 'fruits', price: 600 },
    { key: 'gombo', productName: 'Gombo', category: 'legumes', price: 700 },
    { key: 'arachides', productName: 'Arachides', category: 'legumineuses', price: 900 },
    { key: 'mil', productName: 'Mil', category: 'cereales', price: 300 },
    { key: 'piment', productName: 'Piment', category: 'epices', price: 1500 },
  ] as const;
  const PERISHABLE = new Set(['legumes', 'fruits', 'tubercules']);
  const live = all.filter(
    (k) => k.networkStatus === 'actif' || k.networkStatus === 'sous_surveillance',
  );
  for (const [i, k] of live.entries()) {
    for (const [j, r] of REF.entries()) {
      let stockKg = 25 + ((i * 37 + j * 53) % 160);
      let harvestedDaysAgo = PERISHABLE.has(r.category) ? 1 + ((i + j) % 3) : null;
      // Scénarios : rupture, sous le seuil, lot hors délai, lot à écouler sous 48 h
      if (i === 0 && r.key === 'tomates') stockKg = 0;
      if (i === 0 && r.key === 'oignons') stockKg = 12;
      if (i === 0 && r.key === 'mangues') harvestedDaysAgo = 7;
      if (i === 1 && r.key === 'gombo') harvestedDaysAgo = 6;
      if (i === 2 && r.key === 'mil') stockKg = 0;
      if (i === 3 && r.key === 'piment') stockKg = 6;
      if (i === 4 && r.key === 'pommes') harvestedDaysAgo = 23;
      const values = {
        kioskId: k.id,
        key: r.key,
        productName: r.productName,
        category: r.category,
        stockKg,
        capacityKg: 200,
        minKg: r.key === 'piment' ? 10 : 20,
        harvestedAt:
          harvestedDaysAgo !== null && stockKg > 0 ? new Date(NOW - harvestedDaysAgo * DAY) : null,
        sellWithinDays: null,
        alertedAt: null,
        lastPricePerKg: r.price,
        updatedAt: new Date(NOW - ((i + j) % 6) * HOUR),
      };
      await db
        .insert(kioskStock)
        .values(values)
        .onConflictDoUpdate({ target: [kioskStock.kioskId, kioskStock.key], set: values });
    }
  }
  // Récolte des produits périssables en vente, et quatre invendus bradés
  const selling = await db
    .select({
      id: products.id,
      category: products.category,
      price: products.pricePerKg,
      kyc: users.kycStatus,
    })
    .from(products)
    .innerJoin(users, eq(users.id, products.producerId))
    .where(eq(products.status, 'active'))
    .orderBy(products.name);
  const NOTES = ['Récolte abondante', 'Fin de saison', 'Lot à écouler rapidement', null];
  let promos = 0;
  for (const [i, pr] of selling.entries()) {
    const perishable = PERISHABLE.has(pr.category);
    const promo = perishable && pr.kyc === 'approved' && promos < 4 && i % 2 === 0;
    const pct = [25, 30, 20, 35][promos] ?? 25;
    await db
      .update(products)
      .set({
        harvestedAt: perishable ? new Date(NOW - (1 + (i % 4)) * DAY) : null,
        promoPricePerKg: promo ? Math.round((pr.price * (100 - pct)) / 100 / 5) * 5 : null,
        promoUntil: promo ? new Date(NOW + (2 + promos) * DAY) : null,
        promoNote: promo ? NOTES[promos] : null,
      })
      .where(eq(products.id, pr.id));
    if (promo) promos++;
  }
  console.log(`seed formation : stocks de ${live.length} kiosques, ${promos} promotions.`);
}

// ---------- Activité (une seule fois)

const [already] = await db
  .select({ id: orders.id })
  .from(orders)
  .where(like(orders.reference, 'BZ-9____'))
  .limit(1);
if (already) {
  console.log('seed formation : activité déjà présente, comptes et kiosques mis à jour.');
  process.exit(0);
}

// KYC : décisions au registre (validés, première validation, refus)
for (const p of TRAINING_PRODUCERS) {
  const id = producerIds.get(p.phone)!;
  if (p.kyc === 'approved') await audit('kyc_approved', id, {}, NOW - between(30, 200) * DAY);
  if (p.kyc === 'second') await audit('kyc_first_approval', id, {}, NOW - 5 * HOUR);
  if (p.resubmitted)
    await audit(
      'kyc_rejected',
      id,
      { reason: p.resubmitted.code, details: p.resubmitted.details },
      NOW - ((p.submittedHoursAgo ?? 0) + 48) * HOUR,
    );
  if (p.kyc === 'rejected')
    await audit(
      'kyc_rejected',
      id,
      { reason: p.rejection!.code, details: p.rejection!.details },
      NOW - between(1, 4) * DAY,
    );
}

const sellers = await db
  .select({
    id: products.id,
    producerId: products.producerId,
    name: products.name,
    category: products.category,
    price: products.pricePerKg,
    kyc: users.kycStatus,
  })
  .from(products)
  .innerJoin(users, eq(users.id, products.producerId))
  .where(eq(products.status, 'active'));
// Les producteurs validés vendent davantage (pondération x3)
const weighted = sellers.flatMap((s) => (s.kyc === 'approved' ? [s, s, s] : [s]));
const pickupKiosks = (
  await db
    .select({ id: kiosks.id })
    .from(kiosks)
    .where(inArray(kiosks.networkStatus, ['actif', 'sous_surveillance']))
).map((k) => k.id);
const AGENTS = ['Moustapha Gning', 'Ndèye Fatou Mbodj', 'Ibou Sène', 'Malick Diop'];

type Built = {
  id: string;
  createdAt: number;
  status: string;
  channel: 'wave' | 'orange_money' | 'cash';
  subtotal: number;
  producerId: string;
  buyerId: string;
};
const built: Built[] = [];
let n = 0;
for (let day = 365; day >= 0; day--) {
  // Croissance : ~0,6 commande/jour il y a un an, ~5,6 aujourd'hui
  const rate = 0.6 + 4.4 * (1 - day / 365) ** 1.4 + (day < 30 ? 0.6 : 0);
  const count = Math.floor(rate) + (rnd() < rate % 1 ? 1 : 0);
  for (let c = 0; c < count; c++) {
    n++;
    const createdAt = NOW - day * DAY - between(1, 12) * HOUR;
    const main = pick(weighted);
    const lines = [main];
    if (rnd() < 0.3) {
      const same = sellers.filter((s) => s.producerId === main.producerId && s.id !== main.id);
      if (same.length) lines.push(pick(same));
    }
    const items = lines.map((s) => {
      const qty = pick([10, 15, 20, 25, 25, 30, 50, 50, 75, 100, 100, 150, 200]);
      const line = qty * s.price;
      return { s, qty, line, commission: Math.round((line * COMMISSION) / 100) };
    });
    const subtotal = items.reduce((t, i) => t + i.line, 0);
    const commission = items.reduce((t, i) => t + i.commission, 0);
    const r = rnd();
    const channel = r < 0.55 ? 'wave' : r < 0.85 ? 'orange_money' : 'cash';
    const pickup = rnd() < 0.4 && pickupKiosks.length > 0;
    const buyerIdx = Math.floor(rnd() ** 1.6 * buyerIds.length); // quelques clients fidèles
    const buyerId = buyerIds[buyerIdx]!;
    const deliveryFee = pickup ? 0 : pick([1000, 1500, 1500, 2000, 2500]);
    // État selon l'âge de la commande
    const age = (NOW - createdAt) / DAY;
    const x = rnd();
    let status: string;
    if (age < 0.5) status = pick(['confirmed', 'preparing', 'pending_payment']);
    else if (age < 3)
      status = pick(
        pickup
          ? ['preparing', 'ready_for_pickup', 'picked_up', 'picked_up']
          : ['preparing', 'in_transit', 'delivered', 'delivered'],
      );
    else if (x < 0.05) status = 'cancelled';
    else if (x < 0.08 && channel !== 'cash')
      status = 'pending_payment'; // paiement abandonné
    else status = pickup ? 'picked_up' : 'delivered';
    const sold = status === 'delivered' || status === 'picked_up';
    const deliveredAt = sold ? createdAt + between(5, 40) * HOUR : null;
    const confirmedAt = status === 'pending_payment' ? null : createdAt + between(1, 20) * 60_000;
    const [o] = await db
      .insert(orders)
      .values({
        reference: `BZ-9${String(n).padStart(4, '0')}`,
        buyerId,
        status: status as 'confirmed',
        mode: pickup ? 'pickup' : 'delivery',
        paymentMethod: channel === 'cash' ? 'cash_on_delivery' : channel,
        addressLine: pickup
          ? null
          : `${TRAINING_BUYERS[buyerIdx]![3]}, ${pick(['villa', 'immeuble', 'restaurant'])} ${between(2, 180)}`,
        contactPhone: pickup ? null : buyerPhone(buyerIdx),
        kioskId: pickup ? pick(pickupKiosks) : null,
        subtotalFcfa: subtotal,
        deliveryFeeFcfa: deliveryFee,
        totalFcfa: subtotal + deliveryFee,
        commissionFcfa: commission,
        itemCount: items.length,
        etaLabel: pickup ? 'Retrait en kiosque' : pick(['9h–12h', '14h–16h', '16h–19h']),
        agentName: pickup ? null : pick(AGENTS),
        confirmedAt: confirmedAt ? new Date(confirmedAt) : null,
        deliveredAt: deliveredAt ? new Date(deliveredAt) : null,
        cancelledAt: status === 'cancelled' ? new Date(createdAt + 3 * HOUR) : null,
        // Espèces livrées : acheteur et producteurs ont confirmé à la livraison
        ...(channel === 'cash' && sold && deliveredAt
          ? {
              buyerConfirmedAt: new Date(deliveredAt),
              cashConfirmations: Object.fromEntries(
                items.map((i) => [i.s.producerId, new Date(deliveredAt).toISOString()]),
              ),
            }
          : {}),
        createdAt: new Date(createdAt),
        updatedAt: new Date(deliveredAt ?? confirmedAt ?? createdAt),
      })
      .returning({ id: orders.id });
    const orderId = o!.id;
    await db.insert(orderItems).values(
      items.map((i) => ({
        orderId,
        productId: i.s.id,
        producerId: i.s.producerId,
        productName: i.s.name,
        category: i.s.category,
        qtyKg: i.qty,
        unitPricePerKg: i.s.price,
        lineTotalFcfa: i.line,
        commissionFcfa: i.commission,
      })),
    );
    // Paiements : un échec de temps en temps avant la réussite (taux de réussite ~93 %)
    const total = subtotal + deliveryFee;
    const pay = (st: 'succeeded' | 'failed' | 'pending' | 'cancelled', at: number) =>
      db.insert(payments).values({
        orderId,
        provider: channel,
        providerRef:
          channel === 'cash'
            ? null
            : `${channel === 'wave' ? 'cos' : 'om'}-frm-${n}-${st}-${between(1000, 9999)}`,
        status: st,
        amountFcfa: total,
        createdAt: new Date(at),
        updatedAt: new Date(at + 60_000),
      });
    if (channel !== 'cash' && rnd() < 0.07) await pay('failed', createdAt);
    if (status === 'pending_payment')
      await pay(channel === 'cash' ? 'pending' : age < 0.5 ? 'pending' : 'failed', createdAt);
    else if (status === 'cancelled')
      await pay(channel === 'cash' ? 'cancelled' : rnd() < 0.3 ? 'succeeded' : 'failed', createdAt);
    else if (channel === 'cash')
      await pay(sold ? 'succeeded' : 'pending', deliveredAt ?? createdAt);
    else await pay('succeeded', createdAt + 60_000);
    // Chronologie de la commande
    const flow = [
      'pending_payment',
      ...(confirmedAt ? ['confirmed'] : []),
      ...(['preparing', 'in_transit', 'ready_for_pickup', 'delivered', 'picked_up'].includes(status)
        ? ['preparing']
        : []),
      ...(status === 'in_transit' || status === 'delivered' ? ['in_transit'] : []),
      ...(status === 'ready_for_pickup' || status === 'picked_up' ? ['ready_for_pickup'] : []),
      ...(sold || status === 'cancelled' ? [status] : []),
    ];
    const end = deliveredAt ?? (status === 'cancelled' ? createdAt + 3 * HOUR : createdAt + HOUR);
    await db.insert(orderEvents).values(
      flow.map((s, i) => ({
        orderId,
        status: s as 'confirmed',
        createdAt: new Date(createdAt + ((end - createdAt) * i) / Math.max(1, flow.length - 1)),
      })),
    );
    built.push({
      id: orderId,
      createdAt,
      status,
      channel,
      subtotal,
      producerId: main.producerId,
      buyerId,
    });
  }
}

// ---------- Litiges (sur des commandes livrées des 30 derniers jours)

const recentSold = built.filter(
  (b) => (b.status === 'delivered' || b.status === 'picked_up') && NOW - b.createdAt < 30 * DAY,
);
const [{ n: disputeStart } = { n: 1 }] = await db
  .select({ n: sql<number>`coalesce(max(${disputes.number}), 0)::int + 1` })
  .from(disputes);
for (const [i, d] of TRAINING_DISPUTES.entries()) {
  const o = recentSold[(i * 7 + 3) % recentSold.length]!;
  const opened = Math.min(NOW - HOUR, o.createdAt + 2 * DAY);
  const refund = d.refundShare ? Math.round(o.subtotal * d.refundShare) : 0;
  await db.insert(disputes).values({
    number: disputeStart + i,
    orderId: o.id,
    openedBy: o.buyerId,
    producerId: o.producerId,
    type: d.type,
    description: d.description,
    status: d.status,
    resolution: d.resolution ?? null,
    refundFcfa: refund,
    adminNote: d.note ?? null,
    assignedTo: d.status === 'open' ? null : adminId,
    firstResponseAt: d.status === 'open' ? null : new Date(opened + 2 * HOUR),
    createdAt: new Date(opened),
    resolvedAt: d.status === 'resolved' ? new Date(opened + DAY) : null,
  });
  if (d.status !== 'resolved')
    await db.update(orders).set({ status: 'disputed' }).where(eq(orders.id, o.id));
}

// ---------- Retraits : historique payé + demandes en cours dans tous les états

const earnedRows = await db
  .select({
    producerId: orderItems.producerId,
    net: sql<number>`sum(${orderItems.lineTotalFcfa} - ${orderItems.commissionFcfa})::int`,
  })
  .from(orderItems)
  .innerJoin(orders, eq(orders.id, orderItems.orderId))
  .where(inArray(orders.status, ['delivered', 'picked_up']))
  .groupBy(orderItems.producerId);
const refundRows = await db
  .select({
    producerId: disputes.producerId,
    r: sql<number>`sum(${disputes.refundFcfa})::int`,
  })
  .from(disputes)
  .where(eq(disputes.status, 'resolved'))
  .groupBy(disputes.producerId);
const balance = new Map(earnedRows.map((r) => [r.producerId, r.net]));
for (const r of refundRows)
  if (r.producerId) balance.set(r.producerId, (balance.get(r.producerId) ?? 0) - r.r);
const [{ n: wStart } = { n: 1 }] = await db
  .select({ n: sql<number>`coalesce(max(${withdrawals.number}), 0)::int + 1` })
  .from(withdrawals);
let wNum = wStart;
const phoneOf = new Map(
  (await db.select({ id: users.id, phone: users.phone }).from(users)).map((u) => [u.id, u.phone]),
);
const approvedProducers = new Set(
  (await db.select({ id: users.id }).from(users).where(eq(users.kycStatus, 'approved'))).map(
    (u) => u.id,
  ),
);
const round5k = (v: number) => Math.floor(v / 5000) * 5000;
const ranked = [...balance.entries()].sort((a, b) => b[1] - a[1]);
const top = ranked[0]?.[0];
const insertW = async (
  userId: string,
  amount: number,
  status: string,
  kind: 'wave' | 'orange_money',
  at: number,
  extra: Partial<typeof withdrawals.$inferInsert> = {},
) => {
  await db.insert(withdrawals).values({
    userId,
    amountFcfa: amount,
    destinationKind: kind,
    destinationPhone: phoneOf.get(userId) ?? '+221770000000',
    status,
    number: wNum++,
    createdAt: new Date(at),
    ...extra,
  });
  balance.set(userId, (balance.get(userId) ?? 0) - (RELEASED.has(status) ? 0 : amount));
};
const RELEASED = new Set(['failed', 'rejected']);
// Historique : retraits mensuels payés, on garde une réserve pour les demandes en cours
for (const [producerId, earned] of ranked) {
  const keep = producerId === top ? 700_000 : 150_000;
  let left = round5k(Math.max(0, earned - keep) * 0.7);
  let month = 10;
  while (left >= 20_000 && month >= 1) {
    const amount = Math.min(left, round5k(left / month + between(0, 3) * 5000));
    if (amount < 5000) break;
    const at = NOW - month * 30 * DAY + between(0, 10) * DAY;
    const kind = rnd() < 0.72 ? 'wave' : 'orange_money';
    await insertW(producerId, amount, 'done', kind, at, {
      approvedBy: adminId,
      approvedAt: new Date(at + 2 * HOUR),
      settledAt: new Date(at + 2 * HOUR + 5 * 60_000),
      providerRef: `${kind === 'wave' ? 'pt' : 'om'}-frm-${wNum}`,
    });
    await audit('payout_approved', producerId, { amountFcfa: amount }, at + 2 * HOUR);
    left -= amount;
    month--;
  }
}
// Demandes en cours : une par cas à montrer en formation
const ap = ranked.map(([id]) => id).filter((id) => approvedProducers.has(id) && id !== top);
const cases: [
  string | undefined,
  number,
  string,
  'wave' | 'orange_money',
  Record<string, unknown>,
][] = [
  [ap[0], 75_000, 'pending_review', 'wave', {}],
  [ap[1], 40_000, 'pending_review', 'orange_money', {}],
  [ap[2], 120_000, 'pending_review', 'wave', { destinationPhone: '+221770000198' }],
  [
    top,
    600_000,
    'second_review',
    'wave',
    { firstApprovedBy: adminId, firstApprovedAt: new Date(NOW - 2 * HOUR) },
  ],
  [
    ap[3],
    50_000,
    'pending',
    'orange_money',
    { approvedBy: adminId, approvedAt: new Date(NOW - HOUR) },
  ],
  [
    ap[4],
    30_000,
    'failed',
    'wave',
    {
      approvedBy: adminId,
      approvedAt: new Date(NOW - 26 * HOUR),
      settledAt: new Date(NOW - 26 * HOUR),
    },
  ],
  [
    ap[0],
    200_000,
    'rejected',
    'orange_money',
    { rejectedBy: adminId, rejectedReason: 'Numéro Orange Money au nom d’un tiers' },
  ],
];
for (const [i, [userId, amount, status, kind, extra]] of cases.entries()) {
  if (!userId) continue;
  const at = NOW - (cases.length - i) * 3 * HOUR - (status === 'rejected' ? 3 * DAY : 0);
  const fit = Math.min(amount, round5k(balance.get(userId) ?? 0));
  if (fit < 5000) continue;
  await insertW(userId, fit, status, kind, at, extra);
  if (status === 'second_review')
    await audit('payout_first_approval', userId, { amountFcfa: fit }, NOW - 2 * HOUR);
}

// ---------- Support, récupération de compte, demandes de franchise

const [{ n: tStart } = { n: 1 }] = await db
  .select({ n: sql<number>`coalesce(max(${supportTickets.number}), 0)::int + 1` })
  .from(supportTickets);
let firstTicket: string | null = null;
for (const [i, t] of TRAINING_TICKETS.entries()) {
  const userId = t.producer ? producerIds.get(t.producer)! : buyerIds[t.buyer!]!;
  const at = NOW - t.ageHours * HOUR;
  const [row] = await db
    .insert(supportTickets)
    .values({
      number: tStart + i,
      userId,
      contactPhone: phoneOf.get(userId) ?? null,
      request: t.request,
      control: t.control,
      priority: t.priority,
      status: t.status,
      assignedTo: t.status === 'ouvert' ? null : adminId,
      createdBy: adminId,
      firstResponseAt: t.status === 'ouvert' ? null : new Date(at + HOUR),
      resolvedAt: t.status === 'resolu' ? new Date(at + 5 * HOUR) : null,
      createdAt: new Date(at),
    })
    .returning({ id: supportTickets.id });
  if (i === 0) firstTicket = row!.id;
}
await db.insert(accountRecoveries).values([
  {
    userId: producerIds.get('+221770000123')!,
    newPhone: '+221770000199',
    ticketId: firstTicket,
    reason: 'Puce Orange perdue, identité vérifiée en visio avec la pièce du dossier KYC',
    requestedBy: adminId,
    status: 'en_attente',
    createdAt: new Date(NOW - 2 * HOUR),
  },
  {
    userId: buyerIds[6]!,
    newPhone: '+221770000197',
    reason: 'Changement d’opérateur, ancienne ligne résiliée',
    requestedBy: adminId,
    decidedBy: adminId,
    status: 'approuvee',
    createdAt: new Date(NOW - 12 * DAY),
    decidedAt: new Date(NOW - 12 * DAY + 3 * HOUR),
  },
]);
await db.insert(franchiseRequests).values([
  {
    userId: buyerIds[13]!,
    message: 'Je tiens une boutique au marché central de Mbour, je veux devenir point de retrait.',
    createdAt: new Date(NOW - 2 * DAY),
  },
  {
    userId: buyerIds[21]!,
    message: 'Local de 20 m² à Tambacounda, à côté de la gare routière.',
    createdAt: new Date(NOW - 5 * DAY),
  },
  {
    userId: buyerIds[4]!,
    message: 'Je peux ouvrir un kiosque à Pikine.',
    status: 'rejected',
    createdAt: new Date(NOW - 40 * DAY),
    decidedAt: new Date(NOW - 38 * DAY),
  },
]);

// ---------- Relevés de compte : Wave rapproché, Orange Money avec un écart à expliquer

const expected = await expectedBalances();
const yesterday = new Date(NOW - DAY).toISOString().slice(0, 10);
await audit(
  'finance_statement',
  null,
  {
    provider: 'wave',
    balanceFcfa: expected.wave,
    asOf: yesterday,
    note: 'Solde du portail Wave Business, 18 h',
  },
  NOW - 20 * HOUR,
);
await audit(
  'finance_statement',
  null,
  {
    provider: 'orange_money',
    balanceFcfa: Math.max(0, expected.orange_money - 12_500),
    asOf: yesterday,
    note: 'Relevé Orange Money Business — écart à expliquer (frais de retrait ?)',
  },
  NOW - 19 * HOUR,
);

console.log(
  `seed formation : ${TRAINING_PRODUCERS.length} producteurs, ${buyerIds.length} acheteurs, ` +
    `${TRAINING_KIOSKS.length} kiosques, ${built.length} commandes, ${wNum - wStart} retraits, ` +
    `${TRAINING_DISPUTES.length} litiges, ${TRAINING_TICKETS.length} tickets.`,
);
console.log(
  `soldes attendus : Wave ${expected.wave} · Orange Money ${expected.orange_money} · espèces ${expected.cash}`,
);
if (!storage) console.log('⚠ stockage S3 non configuré : pièces KYC non créées.');
process.exit(0);

/** Même calcul que GET /v1/admin/finance : encaissé − versé − remboursé, par canal. */
async function expectedBalances() {
  const os = await db.select({ id: orders.id, status: orders.status }).from(orders);
  const ps = await db.select().from(payments);
  const ws = await db
    .select()
    .from(withdrawals)
    .where(inArray(withdrawals.status, ['pending', 'done']));
  const ds = await db.select().from(disputes).where(eq(disputes.status, 'resolved'));
  const SOLD = ['delivered', 'picked_up'];
  const ch = (p?: string) =>
    p === 'orange_money' ? 'orange_money' : p === 'cash' ? 'cash' : ('wave' as const);
  const byOrder = new Map<string, (typeof ps)[number][]>();
  for (const p of ps) byOrder.set(p.orderId, [...(byOrder.get(p.orderId) ?? []), p]);
  const chanOf = new Map<string, 'wave' | 'orange_money' | 'cash'>();
  const out = { wave: 0, orange_money: 0, cash: 0 };
  for (const o of os) {
    const list = byOrder.get(o.id) ?? [];
    const c = ch((list.find((p) => p.status === 'succeeded') ?? list.at(-1))?.provider);
    chanOf.set(o.id, c);
    out[c] += list
      .filter((p) => p.status === 'succeeded' || (p.provider === 'cash' && SOLD.includes(o.status)))
      .reduce((t, p) => t + p.amountFcfa, 0);
  }
  for (const w of ws) {
    const c = ch(w.destinationKind);
    if (c !== 'cash') out[c] -= w.amountFcfa + w.feeFcfa;
  }
  for (const d of ds) if (d.refundFcfa > 0) out[chanOf.get(d.orderId) ?? 'wave'] -= d.refundFcfa;
  return out;
}

// ---------- Pièces « SPÉCIMEN – FORMATION » (SVG)

function frame(body: string, blur = false) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="860" height="540" viewBox="0 0 860 540">
<defs><filter id="b"><feGaussianBlur stdDeviation="${blur ? 5 : 0}"/></filter></defs>
<g filter="url(#b)">${body}</g>
<text x="430" y="300" text-anchor="middle" font-family="Arial" font-size="54" font-weight="700" fill="#C0392B" opacity="0.35" transform="rotate(-18 430 270)">SPÉCIMEN – FORMATION</text>
</svg>`;
}
function idFront(p: TrainingProducer, blur: boolean, expired: boolean) {
  const num = `1 ${p.phone.slice(-3)} 1990 ${p.phone.slice(-5)}`;
  return frame(
    `<rect width="860" height="540" rx="28" fill="#EAF2E3"/>
<rect width="860" height="86" rx="28" fill="#00853F"/><rect y="56" width="860" height="30" fill="#FDEF42"/>
<text x="40" y="52" font-family="Arial" font-size="26" font-weight="700" fill="#fff">RÉPUBLIQUE DU SÉNÉGAL · CARTE D'IDENTITÉ CEDEAO</text>
<rect x="40" y="120" width="220" height="280" rx="12" fill="#C9D6C0"/>
<circle cx="150" cy="215" r="58" fill="#8FA287"/><rect x="72" y="285" width="156" height="100" rx="60" fill="#8FA287"/>
<g font-family="Arial" fill="#1E2A22">
<text x="300" y="150" font-size="18" fill="#5C6B61">Nom</text><text x="300" y="180" font-size="30" font-weight="700">${p.lastName.toUpperCase()}</text>
<text x="300" y="225" font-size="18" fill="#5C6B61">Prénoms</text><text x="300" y="255" font-size="28">${p.firstName}</text>
<text x="300" y="300" font-size="18" fill="#5C6B61">Né(e) le</text><text x="300" y="330" font-size="24">12/04/1986 à ${p.commune}</text>
<text x="300" y="375" font-size="18" fill="#5C6B61">Date d'expiration</text><text x="300" y="405" font-size="24" ${expired ? 'fill="#C0392B" font-weight="700"' : ''}>${expired ? '14/03/2025' : '09/11/2031'}</text>
<text x="40" y="470" font-size="22" font-weight="700">N° ${num}</text></g>`,
    blur,
  );
}
function idBack(p: TrainingProducer, blur: boolean) {
  return frame(
    `<rect width="860" height="540" rx="28" fill="#EAF2E3"/>
<g font-family="Arial" fill="#1E2A22">
<text x="40" y="80" font-size="20" fill="#5C6B61">Adresse</text><text x="40" y="112" font-size="26">${p.commune}, région de ${p.region}</text>
<text x="40" y="170" font-size="20" fill="#5C6B61">Centre de délivrance</text><text x="40" y="202" font-size="26">Préfecture de ${p.commune}</text>
<rect x="40" y="380" width="780" height="110" rx="8" fill="#fff"/>
<text x="60" y="425" font-family="Courier New" font-size="24">IDSEN${p.phone.slice(-9)}&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;</text>
<text x="60" y="465" font-family="Courier New" font-size="24">${p.lastName.toUpperCase()}&lt;&lt;${p.firstName.toUpperCase().replace(/\s/g, '&lt;')}&lt;&lt;&lt;&lt;</text></g>`,
    blur,
  );
}
function selfie(p: TrainingProducer) {
  return frame(
    `<rect width="860" height="540" fill="#D9E3EC"/>
<circle cx="430" cy="220" r="110" fill="#8C6A52"/><rect x="270" y="330" width="320" height="230" rx="150" fill="#2F5D8C"/>
<rect x="470" y="300" width="250" height="160" rx="10" fill="#EAF2E3" transform="rotate(-8 595 380)"/>
<text x="40" y="510" font-family="Arial" font-size="22" fill="#1E2A22">Selfie de contrôle · ${p.firstName} ${p.lastName}</text>`,
  );
}
function farm(p: TrainingProducer) {
  const rows = Array.from(
    { length: 9 },
    (_, i) =>
      `<path d="M${-40 + i * 110} 540 L${330 + i * 25} 250" stroke="#4E7A2E" stroke-width="22"/>`,
  ).join('');
  return frame(
    `<rect width="860" height="250" fill="#BFE0F2"/><circle cx="720" cy="90" r="46" fill="#F6C343"/>
<rect y="250" width="860" height="290" fill="#B08654"/>${rows}
<text x="40" y="510" font-family="Arial" font-size="22" fill="#fff">Exploitation · ${p.commune} · ${(p.surfaceDha / 10).toLocaleString('fr-FR')} ha</text>`,
  );
}
