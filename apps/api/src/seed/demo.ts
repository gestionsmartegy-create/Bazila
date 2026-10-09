/**
 * Jeu de données de démonstration (staging) : producteurs + produits du catalogue.
 * Idempotent : les producteurs sont retrouvés par numéro, les produits par (producteur, nom).
 *   DATABASE_URL=... pnpm --filter @bazila/api seed:demo
 */
import { and, eq } from 'drizzle-orm';
import { createDb } from '../db/client.js';
import { kiosks, marketPrices, products, userRoles, users } from '../db/schema.js';
import { normalize } from '../catalog/repo.js';
import { hashPin } from '../auth/pin.js';
import { DEMO_KIOSKS, DEMO_MARKET_PRICES, DEMO_PRODUCERS, DEMO_PRODUCTS } from './demo-data.js';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL manquant');
  process.exit(1);
}
const db = createDb(url);
const ids = new Map<string, string>();

for (const p of DEMO_PRODUCERS) {
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.phone, p.phone))
    .limit(1);
  let id = existing?.id;
  if (!id) {
    const [row] = await db
      .insert(users)
      .values({
        phone: p.phone,
        firstName: p.firstName,
        lastName: p.lastName,
        language: 'wo',
        region: p.region,
        commune: p.commune,
        bio: p.bio,
        isCertified: p.certified,
        kycStatus: p.certified ? 'approved' : 'none',
      })
      .returning({ id: users.id });
    id = row!.id;
    await db.insert(userRoles).values({ userId: id, role: 'producteur' }).onConflictDoNothing();
  } else {
    await db
      .update(users)
      .set({ isCertified: p.certified, region: p.region, commune: p.commune, bio: p.bio })
      .where(eq(users.id, id));
  }
  ids.set(p.phone, id);
}

// Compte administrateur de démonstration (US-ADM-*) : +221770000100, PIN 482913
{
  const phone = '+221770000100';
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.phone, phone))
    .limit(1);
  let adminId = existing?.id;
  if (!adminId) {
    const [row] = await db
      .insert(users)
      .values({
        phone,
        firstName: 'Admin',
        lastName: 'BAZILA',
        language: 'fr',
        region: 'dakar',
        pinHash: await hashPin('482913'),
      })
      .returning({ id: users.id });
    adminId = row!.id;
  }
  // Admin et Super Admin (administration web, API-WEB-002) ; user_roles n'a pas de contrainte d'unicité.
  const have = await db
    .select({ role: userRoles.role })
    .from(userRoles)
    .where(eq(userRoles.userId, adminId));
  for (const role of ['admin', 'super_admin'] as const)
    if (!have.some((r) => r.role === role))
      await db.insert(userRoles).values({ userId: adminId, role });
  console.log('seed démo : admin et super admin +221770000100 (PIN 482913)');
}

// Franchisée de démonstration : +221770000110, PIN 482913, rattachée au premier kiosque
{
  const phone = '+221770000110';
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.phone, phone))
    .limit(1);
  let fid = existing?.id;
  if (!fid) {
    const [row] = await db
      .insert(users)
      .values({
        phone,
        firstName: 'Fatou',
        lastName: 'Sarr',
        language: 'fr',
        region: 'dakar',
        commune: 'Parcelles Assainies',
        pinHash: await hashPin('482913'),
      })
      .returning({ id: users.id });
    fid = row!.id;
  }
  await db.insert(userRoles).values({ userId: fid, role: 'franchise' }).onConflictDoNothing();
  ids.set(phone, fid);
  console.log('seed démo : franchisée +221770000110 (PIN 482913)');
}

let created = 0;
for (const pr of DEMO_PRODUCTS) {
  const producerId = ids.get(pr.producer)!;
  const [existing] = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.producerId, producerId), eq(products.name, pr.name)))
    .limit(1);
  const values = {
    producerId,
    name: pr.name,
    searchName: normalize(pr.name),
    category: pr.category,
    description: pr.description,
    pricePerKg: pr.price,
    quantityKg: pr.qty,
    deliveryAvailable: pr.delivery ?? true,
    pickupAvailable: pr.pickup ?? true,
    ratingAvg: pr.rating?.[0] ?? null,
    ratingCount: pr.rating?.[1] ?? 0,
    status: 'active' as const,
    updatedAt: new Date(),
  };
  if (existing) await db.update(products).set(values).where(eq(products.id, existing.id));
  else {
    await db.insert(products).values(values);
    created++;
  }
}
let kiosksCreated = 0;
for (const k of DEMO_KIOSKS) {
  const [existing] = await db
    .select({ id: kiosks.id })
    .from(kiosks)
    .where(eq(kiosks.name, k.name))
    .limit(1);
  const values = {
    name: k.name,
    address: k.address,
    commune: k.commune,
    region: k.region,
    lat: Math.round(k.lat * 1e6),
    lng: Math.round(k.lng * 1e6),
    phone: k.phone,
    isActive: true,
  };
  if (existing) await db.update(kiosks).set(values).where(eq(kiosks.id, existing.id));
  else {
    await db.insert(kiosks).values(values);
    kiosksCreated++;
  }
}
console.log(`seed démo : ${DEMO_KIOSKS.length} kiosques (${kiosksCreated} créés)`);
for (const mp of DEMO_MARKET_PRICES) {
  const values = {
    productName: mp.name,
    searchName: normalize(mp.name),
    category: mp.category,
    pricePerKg: mp.price,
    trendPct: mp.trend,
    updatedAt: new Date(),
  };
  await db
    .insert(marketPrices)
    .values(values)
    .onConflictDoUpdate({ target: marketPrices.searchName, set: values });
}
{
  const first = DEMO_KIOSKS[0];
  const fid = ids.get('+221770000110');
  if (first && fid)
    await db.update(kiosks).set({ franchiseeId: fid }).where(eq(kiosks.name, first.name));
}
console.log(`seed démo : ${DEMO_MARKET_PRICES.length} prix du marché`);
console.log(
  `seed démo : ${DEMO_PRODUCERS.length} producteurs, ${DEMO_PRODUCTS.length} produits (${created} créés)`,
);
process.exit(0);
