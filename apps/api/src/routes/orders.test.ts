import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { MemoryOtpStore } from '../auth/otp-store.js';
import { MemorySessionStore } from '../auth/session-store.js';
import { signOnboardingToken } from '../auth/tokens.js';
import { MemoryCartRepo } from '../cart/repo.js';
import { MemoryCatalogRepo, normalize, type ProductRecord } from '../catalog/repo.js';
import { MemoryFranchiseRepo } from '../franchise/repo.js';
import { MemoryNotificationsRepo } from '../notifications/repo.js';
import { MemoryOrdersRepo } from '../orders/repo.js';
import { payCashCommission } from '../orders/pay-commission.testutil.js';
import { MemoryProducerRepo } from '../producer/repo.memory.js';
import { MemoryStorage } from '../storage/s3.js';
import { MemoryUsersRepo } from '../users/repo.js';
import { deliveryCode } from '../orders/confirm-link.js';

const env = {
  NODE_ENV: 'test' as const,
  PORT: 0,
  HOST: '127.0.0.1',
  API_PUBLIC_URL: 'http://localhost:3001',
  PWA_PUBLIC_URL: 'http://localhost:5173',
  SMS_PROVIDER: 'console' as const,
  LOG_LEVEL: 'error' as const,
  OTP_PEPPER: 'test-pepper-test-pepper-test-pepper-test',
  JWT_SECRET: 'test-jwt-secret-test-jwt-secret-test-jwt',
  OTP_EXPOSE_CODE: true,
  S3_REGION: 'garage',
  S3_BUCKET: 'bazila',
  REMEMBER_DAYS: 30,
  WAVE_PROVIDER: 'mock' as const,
};
const users = new MemoryUsersRepo();
const catalog = new MemoryCatalogRepo([]);
const kiosk = {
  id: 'k1',
  name: 'Kiosque BAZILA Parcelles',
  address: 'Rue 10',
  commune: 'Parcelles Assainies',
  region: 'dakar' as const,
  lat: 14.76,
  lng: -17.42,
  openingHours: '7h–20h',
  phone: '+221770000201',
  isActive: true,
};
const cartRepo = new MemoryCartRepo([kiosk]);
const franchiseRepo = new MemoryFranchiseRepo([{ ...kiosk, franchiseeId: null }]);
const ordersRepo = new MemoryOrdersRepo();
const inbox = new MemoryNotificationsRepo();
const sent: string[] = [];

describe('commandes et paiements (US-ACH-007..010, US-PROD-009, US-FRA-002)', () => {
  const appP = buildApp({
    env,
    logger: false,
    otpStore: new MemoryOtpStore(),
    sms: { send: async (_to, m) => void sent.push(m) },
    usersRepo: users,
    storage: new MemoryStorage(),
    sessionStore: new MemorySessionStore(),
    catalogRepo: catalog,
    cartRepo,
    producerRepo: new MemoryProducerRepo(catalog, users),
    franchiseRepo,
    ordersRepo,
    notificationsRepo: inbox,
  });
  let buyer: Record<string, string> = {},
    producer: Record<string, string> = {},
    franchise: Record<string, string> = {},
    producerId = '';
  const reg = async (phone: string, first: string, role: string) => {
    const app = await appP;
    const onb = await signOnboardingToken({ phone, isNewUser: true }, env.JWT_SECRET);
    const r = await app.inject({
      method: 'POST',
      url: '/v1/register',
      headers: { authorization: `Bearer ${onb}` },
      payload: { firstName: first, lastName: 'Test', language: 'fr', role },
    });
    return {
      auth: { authorization: `Bearer ${r.json().accessToken}` },
      id: r.json().user.id as string,
    };
  };
  beforeAll(async () => {
    const app = await appP;
    await app.ready();
    const b = await reg('+221776000001', 'Fatou', 'acheteur');
    buyer = b.auth;
    const p = await reg('+221776000002', 'Modou', 'producteur');
    producer = p.auth;
    producerId = p.id;
    const f = await reg('+221776000003', 'Awa', 'franchise');
    franchise = f.auth;
    franchiseRepo.kiosks[0]!.franchiseeId = f.id;
    const mk = (id: string, name: string, price: number, qty: number): ProductRecord => ({
      id,
      producerId,
      name,
      searchName: normalize(name),
      category: 'legumes',
      description: null,
      pricePerKg: price,
      quantityKg: qty,
      minOrderKg: 1,
      deliveryAvailable: true,
      pickupAvailable: true,
      deliveryDelay: '24–48h',
      photoKeys: [],
      status: 'active',
      ratingAvgX10: null,
      ratingCount: 0,
      createdAt: new Date(),
      producer: {
        id: producerId,
        firstName: 'Modou',
        lastName: 'Test',
        region: 'dakar',
        commune: 'Niayes',
        isCertified: false,
        isVerified: false,
        memberSince: new Date(),
        avatarKey: null,
      },
    });
    catalog.products.push(
      mk('p1', 'Tomates fraîches', 500, 100),
      mk('p2', 'Oignons violets', 350, 50),
    );
    await app.inject({
      method: 'POST',
      url: '/v1/me/addresses',
      headers: buyer,
      payload: {
        label: 'Maison',
        type: 'home',
        region: 'dakar',
        department: 'Dakar',
        line: 'Villa 12, Cité Keur Gorgui, Dakar',
        contactPhone: '+221771234567',
        isDefault: true,
      },
    });
  });
  afterAll(async () => (await appP).close());
  const setCart = async (
    items: { productId: string; qtyKg: number }[],
    mode: 'delivery' | 'pickup',
  ) => {
    const app = await appP;
    await app.inject({ method: 'DELETE', url: '/v1/me/cart', headers: buyer });
    await app.inject({
      method: 'POST',
      url: '/v1/me/cart/merge',
      headers: buyer,
      payload: { items },
    });
    await app.inject({
      method: 'PATCH',
      url: '/v1/me/cart',
      headers: buyer,
      payload: mode === 'pickup' ? { mode, kioskId: 'k1' } : { mode },
    });
  };

  it('refuse un panier vide, le paiement à la livraison hors livraison et au-dessus du plafond', async () => {
    const app = await appP;
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/orders/checkout',
          headers: buyer,
          payload: { method: 'wave' },
        })
      ).json().error,
    ).toBe('cart_empty');
    await setCart([{ productId: 'p1', qtyKg: 5 }], 'pickup');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/orders/checkout',
          headers: buyer,
          payload: { method: 'cash_on_delivery' },
        })
      ).json().error,
    ).toBe('cod_delivery_only');
    await setCart(
      [
        { productId: 'p1', qtyKg: 100 },
        { productId: 'p2', qtyKg: 10 },
      ],
      'delivery',
    ); // 50 000 + 3 500 + 1 500 > 50 000
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/orders/checkout',
          headers: buyer,
          payload: { method: 'cash_on_delivery' },
        })
      ).json().error,
    ).toBe('cod_over_cap');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/orders/checkout',
          headers: buyer,
          payload: { method: 'orange_money' },
        })
      ).json().error,
    ).toBe('method_unavailable');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/orders/checkout',
          payload: { method: 'wave' },
        })
      ).statusCode,
    ).toBe(401);
  });

  it('paiement à la livraison : commande confirmée, stock décrémenté, panier vidé, notifications + SMS', async () => {
    const app = await appP;
    await setCart([{ productId: 'p1', qtyKg: 10 }], 'delivery');
    const r = await app.inject({
      method: 'POST',
      url: '/v1/me/orders/checkout',
      headers: buyer,
      payload: { method: 'cash_on_delivery' },
    });
    expect(r.statusCode, r.body).toBe(201);
    const o = r.json().order;
    expect(o).toMatchObject({
      status: 'confirmed',
      mode: 'delivery',
      paymentMethod: 'cash_on_delivery',
      subtotalFcfa: 5000,
      deliveryFeeFcfa: 2000,
      totalFcfa: 7000,
      itemCount: 10,
    });
    expect(o.reference).toMatch(/^BZ-\d{4,}$/);
    expect(o.address.line).toContain('Keur Gorgui');
    expect(o.events.map((e: { status: string }) => e.status)).toEqual([
      'pending_payment',
      'confirmed',
    ]);
    expect((await catalog.findById('p1'))!.quantityKg).toBe(90);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/cart', headers: buyer })).json().lines,
    ).toHaveLength(0);
    expect(sent.at(-1)).toContain(o.reference);
    const pin = (
      await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: producer })
    ).json();
    // Paiement à la livraison : le producteur doit régler la commission (5 % de 5 000) pour valider
    expect(pin.items[0]).toMatchObject({
      title: 'Nouvelle commande à valider',
      link: `/producer/orders/${o.id}`,
    });
    expect(pin.items[0].body).toContain('Payez 250 FCFA de commission');
    const locked = (
      await app.inject({
        method: 'GET',
        url: `/v1/me/producer/orders/${o.id}`,
        headers: producer,
      })
    ).json();
    // Commande non validée : ni adresse ni numéro de l'acheteur
    expect(locked.commission).toMatchObject({ amountFcfa: 250, status: 'due' });
    expect(locked.address).toBeNull();
    expect(locked.buyer.phone).toBeNull();
    const early = await app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${o.id}/status`,
      headers: producer,
      payload: { status: 'preparing' },
    });
    expect(early.statusCode).toBe(409);
    expect(early.json().error).toBe('commission_due');
    expect(
      (await app.inject({ method: 'GET', url: `/v1/me/orders/${o.id}`, headers: buyer })).json()
        .cash.producers[0].validated,
    ).toBe(false);
    await payCashCommission(app, o.id, producer);
    const unlocked = (
      await app.inject({
        method: 'GET',
        url: `/v1/me/producer/orders/${o.id}`,
        headers: producer,
      })
    ).json();
    expect(unlocked.commission.status).toBe('paid');
    expect(unlocked.address.line).toContain('Keur Gorgui');
    expect(
      (await app.inject({ method: 'GET', url: `/v1/me/orders/${o.id}`, headers: buyer })).json()
        .cash.producers[0].validated,
    ).toBe(true);
    // cycle producteur : préparation → livraison (agent) → livrée ; l'acheteur suit
    const prep = await app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${o.id}/status`,
      headers: producer,
      payload: { status: 'preparing' },
    });
    expect(prep.json().status).toBe('preparing');
    const ship = await app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${o.id}/status`,
      headers: producer,
      payload: {
        status: 'in_transit',
        agentName: 'Abdou Ndiaye',
        agentPhone: '+221779876543',
        etaLabel: '14h–16h',
      },
    });
    expect(ship.json()).toMatchObject({
      status: 'in_transit',
      agent: { name: 'Abdou Ndiaye' },
      etaLabel: '14h–16h',
    });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/me/producer/orders/${o.id}/status`,
          headers: producer,
          payload: { status: 'preparing' },
        })
      ).statusCode,
    ).toBe(409);
    // Code de livraison : l'acheteur le voit (et l'a reçu « en route »), jamais le producteur.
    const code = deliveryCode(o.id, env.JWT_SECRET);
    expect(ship.json().deliveryCode).toBeUndefined();
    const seen = (
      await app.inject({ method: 'GET', url: `/v1/me/orders/${o.id}`, headers: buyer })
    ).json();
    expect(seen.deliveryCode).toBe(code);
    expect(seen.agent).toEqual({ name: 'Abdou Ndiaye', phone: '+221779876543' });
    const inbox = (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: buyer })).json()
      .items as { body: string }[];
    expect(inbox.some((n) => n.body.includes(`Donnez le code ${code}`))).toBe(true);
    const deliver = (deliveryCode?: string) =>
      app.inject({
        method: 'POST',
        url: `/v1/me/producer/orders/${o.id}/status`,
        headers: producer,
        payload: { status: 'delivered', ...(deliveryCode ? { deliveryCode } : {}) },
      });
    expect((await deliver()).json()).toEqual({ error: 'delivery_code_required' });
    const wrong = code === '0000' ? '1111' : '0000';
    expect((await deliver(wrong)).json()).toEqual({ error: 'delivery_code_invalid' });
    const del = await deliver(code);
    expect(del.json().status).toBe('delivered');
    const mine = (
      await app.inject({ method: 'GET', url: '/v1/me/orders/' + o.id, headers: buyer })
    ).json();
    expect(mine.events.map((e: { status: string }) => e.status)).toEqual([
      'pending_payment',
      'confirmed',
      'confirmed', // commission réglée : commande validée
      'preparing',
      'in_transit',
      'delivered',
    ]);
    // L'acheteur reçoit par SMS le lien de confirmation de réception
    expect(sent.at(-1)).toMatch(/Confirmez la réception ici : http:\/\/localhost:5173\/c\/\S+/);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: buyer })).json().items[0]
        .title,
    ).toBe('Livrée');
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/orders?status=done', headers: buyer })).json()
        .items,
    ).toHaveLength(1);
    // un autre utilisateur ne voit pas la commande
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/orders/' + o.id, headers: producer }))
        .statusCode,
    ).toBe(404);
  });

  it('Wave simulé : session de paiement, échec puis nouvelle tentative, succès idempotent, retrait au kiosque par code', async () => {
    const app = await appP;
    await setCart([{ productId: 'p2', qtyKg: 20 }], 'pickup');
    const r = await app.inject({
      method: 'POST',
      url: '/v1/me/orders/checkout',
      headers: buyer,
      payload: { method: 'wave' },
    });
    expect(r.statusCode, r.body).toBe(201);
    const { order: o, launchUrl, paymentId } = r.json();
    expect(o.status).toBe('pending_payment');
    expect(launchUrl).toBe(`http://localhost:5173/pay/mock/${paymentId}`);
    expect((await catalog.findById('p2'))!.quantityKg).toBe(50); // pas encore décrémenté
    // écran portefeuille : refus
    expect(
      (
        await app.inject({ method: 'GET', url: `/v1/payments/mock/${paymentId}`, headers: buyer })
      ).json(),
    ).toMatchObject({ amountFcfa: 7000, reference: o.reference });
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/payments/mock/${paymentId}`,
          headers: producer,
        })
      ).statusCode,
    ).toBe(404);
    const ko = await app.inject({
      method: 'POST',
      url: `/v1/payments/mock/${paymentId}/settle`,
      headers: buyer,
      payload: { outcome: 'failed' },
    });
    expect(ko.json().status).toBe('pending_payment');
    // nouvelle tentative → nouvelle session
    const retry = await app.inject({
      method: 'POST',
      url: `/v1/me/orders/${o.id}/pay`,
      headers: buyer,
    });
    expect(retry.json().paymentId).not.toBe(paymentId);
    const ok = await app.inject({
      method: 'POST',
      url: `/v1/payments/mock/${retry.json().paymentId}/settle`,
      headers: buyer,
      payload: { outcome: 'succeeded' },
    });
    expect(ok.json().status).toBe('confirmed');
    expect((await catalog.findById('p2'))!.quantityKg).toBe(30);
    // idempotence : second règlement sans effet, pas de double décrément
    await app.inject({
      method: 'POST',
      url: `/v1/payments/mock/${retry.json().paymentId}/settle`,
      headers: buyer,
      payload: { outcome: 'succeeded' },
    });
    expect((await catalog.findById('p2'))!.quantityKg).toBe(30);
    expect(
      (await app.inject({ method: 'POST', url: `/v1/me/orders/${o.id}/pay`, headers: buyer }))
        .statusCode,
    ).toBe(409);
    // producteur : préparé → en route ; kiosque : reçu → disponible ; code → récupéré
    await app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${o.id}/status`,
      headers: producer,
      payload: { status: 'preparing' },
    });
    await app.inject({
      method: 'POST',
      url: `/v1/me/producer/orders/${o.id}/status`,
      headers: producer,
      payload: { status: 'in_transit' },
    });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/me/producer/orders/${o.id}/status`,
          headers: producer,
          payload: { status: 'delivered' },
        })
      ).statusCode,
    ).toBe(409);
    const queue = (
      await app.inject({ method: 'GET', url: '/v1/me/franchise/orders', headers: franchise })
    ).json();
    expect(queue.kiosk.name).toBe('Kiosque BAZILA Parcelles');
    expect(queue.items[0]).toMatchObject({ id: o.id, status: 'in_transit' });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/franchise/pickup',
          headers: franchise,
          payload: { code: o.reference },
        })
      ).json().error,
    ).toBe('not_ready');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/me/franchise/orders/${o.id}/ready`,
          headers: franchise,
        })
      ).json().status,
    ).toBe('ready_for_pickup');
    expect(sent.at(-1)).toContain('disponible au kiosque');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/franchise/pickup',
          headers: franchise,
          payload: { code: 'BZ-0000' },
        })
      ).statusCode,
    ).toBe(404);
    const picked = await app.inject({
      method: 'POST',
      url: '/v1/me/franchise/pickup',
      headers: franchise,
      payload: { code: o.reference.toLowerCase() },
    });
    expect(picked.json().status).toBe('picked_up');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/franchise/pickup',
          headers: franchise,
          payload: { code: o.reference },
        })
      ).json().error,
    ).toBe('already_used');
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/orders', headers: buyer })).json().counts,
    ).toMatchObject({ all: 2, done: 2, active: 0 });
  });

  it('annulation acheteur : seulement avant préparation, stock restitué', async () => {
    const app = await appP;
    await setCart([{ productId: 'p1', qtyKg: 5 }], 'delivery');
    const o = (
      await app.inject({
        method: 'POST',
        url: '/v1/me/orders/checkout',
        headers: buyer,
        payload: { method: 'cash_on_delivery' },
      })
    ).json().order;
    expect((await catalog.findById('p1'))!.quantityKg).toBe(85);
    const c = await app.inject({
      method: 'POST',
      url: `/v1/me/orders/${o.id}/cancel`,
      headers: buyer,
    });
    expect(c.json().status).toBe('cancelled');
    expect((await catalog.findById('p1'))!.quantityKg).toBe(90);
    expect(
      (await app.inject({ method: 'POST', url: `/v1/me/orders/${o.id}/cancel`, headers: buyer }))
        .statusCode,
    ).toBe(409);
    expect(
      (
        await app.inject({ method: 'GET', url: '/v1/me/orders?status=cancelled', headers: buyer })
      ).json().items,
    ).toHaveLength(1);
  });

  it('webhook non signé refusé (401)', async () => {
    const app = await appP;
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/payments/wave/webhook',
          payload: { type: 'x', data: { id: 'y' } },
        })
      ).statusCode,
    ).toBe(401);
  });
  it('commande à deux producteurs : chacun avance sa part, la commande suit la plus lente', async () => {
    const app = await appP;
    const p2 = await reg('+221776000009', 'Aminata', 'producteur');
    const base = (await catalog.findById('p1'))!;
    catalog.products.push({
      ...base,
      id: 'p9',
      producerId: p2.id,
      name: 'Mangues Kent',
      searchName: normalize('Mangues Kent'),
      quantityKg: 40,
      producer: { ...base.producer, id: p2.id, firstName: 'Aminata' },
    });
    await setCart(
      [
        { productId: 'p1', qtyKg: 2 },
        { productId: 'p9', qtyKg: 3 },
      ],
      'delivery',
    );
    const o = (
      await app.inject({
        method: 'POST',
        url: '/v1/me/orders/checkout',
        headers: buyer,
        payload: { method: 'cash_on_delivery' },
      })
    ).json().order;
    expect(o.status).toBe('confirmed');
    // Chaque producteur valide sa part en réglant sa propre commission
    await payCashCommission(app, o.id, producer);
    await payCashCommission(app, o.id, p2.auth);
    const step = (h: Record<string, string>, status: string) =>
      app.inject({
        method: 'POST',
        url: `/v1/me/producer/orders/${o.id}/status`,
        headers: h,
        payload: { status, deliveryCode: deliveryCode(o.id, env.JWT_SECRET) },
      });
    const buyerView = async () =>
      (await app.inject({ method: 'GET', url: `/v1/me/orders/${o.id}`, headers: buyer })).json();

    // Modou livre sa part sans attendre Aminata
    expect((await step(producer, 'preparing')).json().status).toBe('preparing');
    expect((await step(producer, 'in_transit')).json().status).toBe('in_transit');
    const done = (await step(producer, 'delivered')).json();
    expect(done).toMatchObject({ status: 'delivered', orderStatus: 'preparing' });
    expect(done.items.every((i: { productName: string }) => i.productName !== 'Mangues Kent')).toBe(
      true,
    );
    let v = await buyerView();
    expect(v.status).toBe('preparing');
    expect(
      v.producers.map((p: { name: string; status: string }) => [p.name.split(' ')[0], p.status]),
    ).toEqual(
      expect.arrayContaining([
        ['Modou', 'delivered'],
        ['Aminata', 'confirmed'],
      ]),
    );
    // la part d'Aminata n'a pas bougé : elle repart de « confirmée »
    const aminata = (
      await app.inject({ method: 'GET', url: `/v1/me/producer/orders/${o.id}`, headers: p2.auth })
    ).json();
    expect(aminata.status).toBe('confirmed');
    expect((await step(p2.auth, 'in_transit')).statusCode).toBe(409); // pas d'étape sautée
    // revenu : la part livrée de Modou est disponible, celle d'Aminata en attente
    const rev2 = (
      await app.inject({ method: 'GET', url: '/v1/me/producer/revenue', headers: p2.auth })
    ).json();
    expect(rev2.balanceFcfa).toBe(0);
    expect(rev2.pendingFcfa).toBeGreaterThan(0);

    await step(p2.auth, 'preparing');
    await step(p2.auth, 'in_transit');
    expect((await buyerView()).status).toBe('in_transit');
    await step(p2.auth, 'delivered');
    v = await buyerView();
    expect(v.status).toBe('delivered');
    expect(v.events.map((e: { status: string }) => e.status)).toEqual([
      'pending_payment',
      'confirmed',
      'confirmed', // commission de Modou réglée
      'confirmed', // commission d'Aminata réglée
      'preparing',
      'in_transit',
      'delivered',
    ]);
    const inbox = (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: buyer })).json()
      .items as { title: string; body: string }[];
    expect(
      inbox.some((n) => n.body.includes('Les produits de Modou Test ont été livrés (1/2')),
    ).toBe(true);
    expect(inbox[0]!.title).toBe('Livrée');
  });
  it('administration : liste des commandes, onglets, avancement par producteur, accès réservé', async () => {
    const app = await appP;
    const staff = await reg('+221776000010', 'Khady', 'acheteur');
    await users.addRole(staff.id, 'admin');
    const denied = await app.inject({ method: 'GET', url: '/v1/admin/orders', headers: buyer });
    expect(denied.statusCode).toBe(403);
    const r = await app.inject({
      method: 'GET',
      url: '/v1/admin/orders?period=tout',
      headers: staff.auth,
    });
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json();
    expect(body.total).toBeGreaterThan(0);
    expect(body.counts.toutes).toBe(body.total);
    const multi = body.items.find((o: { producers: unknown[] }) => o.producers.length === 2);
    expect(multi.status).toBe('delivered');
    expect(multi.producers.map((p: { status: string }) => p.status)).toEqual([
      'delivered',
      'delivered',
    ]);
    const done = (
      await app.inject({
        method: 'GET',
        url: '/v1/admin/orders?period=tout&tab=terminees&q=' + multi.reference,
        headers: staff.auth,
      })
    ).json();
    expect(done.items.map((o: { id: string }) => o.id)).toEqual([multi.id]);
    const d = (
      await app.inject({ method: 'GET', url: `/v1/admin/orders/${multi.id}`, headers: staff.auth })
    ).json();
    expect(d.items).toHaveLength(2);
    expect(d.events.at(-1).status).toBe('delivered');
    expect(d.buyer.name).toContain('Fatou');
  });
  it('paiement reçu après annulation : la commande est réactivée, le panier en cours est conservé', async () => {
    const app = await appP;
    await setCart([{ productId: 'p2', qtyKg: 2 }], 'delivery');
    const r = (
      await app.inject({
        method: 'POST',
        url: '/v1/me/orders/checkout',
        headers: buyer,
        payload: { method: 'wave' },
      })
    ).json();
    const cancel = await app.inject({
      method: 'POST',
      url: `/v1/me/orders/${r.order.id}/cancel`,
      headers: buyer,
    });
    expect(cancel.json().status).toBe('cancelled');
    // l'acheteur remplit un nouveau panier entre-temps
    await setCart([{ productId: 'p1', qtyKg: 1 }], 'delivery');
    const stock = (await catalog.findById('p2'))!.quantityKg;
    const paid = await app.inject({
      method: 'POST',
      url: `/v1/payments/mock/${r.paymentId}/settle`,
      headers: buyer,
      payload: { outcome: 'succeeded' },
    });
    expect(paid.json().status).toBe('confirmed');
    const o = (
      await app.inject({ method: 'GET', url: `/v1/me/orders/${r.order.id}`, headers: buyer })
    ).json();
    expect(o.events.at(-1).note).toContain('après annulation');
    expect((await catalog.findById('p2'))!.quantityKg).toBe(stock - 2);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/cart', headers: buyer })).json().lines,
    ).toHaveLength(1);
  });

  it('admin : réactiver une commande annulée mais payée, refusé sinon', async () => {
    const app = await appP;
    const staff = await reg('+221776000011', 'Ibou', 'acheteur');
    await users.addRole(staff.id, 'admin');
    await setCart([{ productId: 'p2', qtyKg: 1 }], 'delivery');
    const r = (
      await app.inject({
        method: 'POST',
        url: '/v1/me/orders/checkout',
        headers: buyer,
        payload: { method: 'wave' },
      })
    ).json();
    await app.inject({ method: 'POST', url: `/v1/me/orders/${r.order.id}/cancel`, headers: buyer });
    const reactivate = () =>
      app.inject({
        method: 'POST',
        url: `/v1/admin/orders/${r.order.id}/reactivate`,
        headers: staff.auth,
      });
    expect((await reactivate()).statusCode).toBe(409); // aucun paiement abouti
    // ancien cas : le paiement a été marqué réussi sans réactiver la commande
    const pay = ordersRepo.payments.find((p) => p.id === r.paymentId)!;
    pay.status = 'succeeded';
    const d = (
      await app.inject({
        method: 'GET',
        url: `/v1/admin/orders/${r.order.id}`,
        headers: staff.auth,
      })
    ).json();
    expect(d.paidAfterCancel).toBe(true);
    const ok = await reactivate();
    expect(ok.json().status).toBe('confirmed');
    expect((await reactivate()).statusCode).toBe(409);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/admin/orders/${r.order.id}/reactivate`,
          headers: buyer,
        })
      ).statusCode,
    ).toBe(403);
  });
  it('commande payée : demande d’annulation, décision de l’équipe, remboursement suivi', async () => {
    const app = await appP;
    const staff = await reg('+221776000012', 'Ndeye', 'acheteur');
    await users.addRole(staff.id, 'admin');
    await setCart([{ productId: 'p2', qtyKg: 2 }], 'delivery');
    const r = (
      await app.inject({
        method: 'POST',
        url: '/v1/me/orders/checkout',
        headers: buyer,
        payload: { method: 'wave' },
      })
    ).json();
    const id = r.order.id;
    await app.inject({
      method: 'POST',
      url: `/v1/payments/mock/${r.paymentId}/settle`,
      headers: buyer,
      payload: { outcome: 'succeeded' },
    });
    const stock = (await catalog.findById('p2'))!.quantityKg;
    // payée : plus d'annulation directe
    const direct = await app.inject({
      method: 'POST',
      url: `/v1/me/orders/${id}/cancel`,
      headers: buyer,
    });
    expect(direct.statusCode).toBe(409);
    expect(direct.json().error).toBe('paid_cancel_request');
    // Modou a commencé : la demande part chez l'équipe, la préparation est en pause
    const prepare = (status: string) =>
      app.inject({
        method: 'POST',
        url: `/v1/me/producer/orders/${id}/status`,
        headers: producer,
        payload: { status },
      });
    expect((await prepare('preparing')).json().status).toBe('preparing');
    const ask = (reason = 'Je me suis trompé d’adresse') =>
      app.inject({
        method: 'POST',
        url: `/v1/me/orders/${id}/cancel-request`,
        headers: buyer,
        payload: { reason },
      });
    const asked = await ask();
    expect(asked.json()).toMatchObject({
      paidOnline: true,
      cancelRequest: { reason: 'Je me suis trompé d’adresse' },
    });
    expect((await ask()).json().error).toBe('already_requested');
    const paused = await prepare('in_transit');
    expect(paused.json().error).toBe('cancel_pending');
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: producer })).json().items[0]
        .title,
    ).toBe('Annulation demandée');
    const tab = async (t: string) =>
      (
        await app.inject({
          method: 'GET',
          url: `/v1/admin/orders?period=tout&tab=${t}`,
          headers: staff.auth,
        })
      )
        .json()
        .items.map((o: { id: string }) => o.id);
    expect(await tab('annulation_demandee')).toContain(id);
    expect(
      (await app.inject({ method: 'GET', url: '/v1/admin/inbox', headers: staff.auth })).json()
        .counts.orders,
    ).toBeGreaterThan(0);
    const decide = (approve: boolean, note?: string) =>
      app.inject({
        method: 'POST',
        url: `/v1/admin/orders/${id}/cancel-decision`,
        headers: staff.auth,
        payload: { approve, ...(note ? { note } : {}) },
      });
    // refus : la commande continue, l'acheteur est prévenu
    expect((await decide(false, 'Déjà en préparation')).json().status).toBe('preparing');
    const inbox = (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: buyer })).json();
    expect(inbox.items[0].body).toContain('Déjà en préparation');
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: producer })).json().items[0]
        .title,
    ).toBe('Commande maintenue');
    // nouvelle demande, acceptée : annulée, stock rendu, à rembourser
    await ask('Finalement je ne suis pas à Dakar');
    const ok = (await decide(true)).json();
    expect(ok).toMatchObject({ status: 'cancelled', refundStatus: 'to_refund' });
    expect((await catalog.findById('p2'))!.quantityKg).toBe(stock + 2);
    expect(await tab('a_rembourser')).toContain(id);
    const pinbox = (
      await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: producer })
    ).json();
    expect(pinbox.items[0].title).toBe('Commande annulée');
    const refunded = await app.inject({
      method: 'POST',
      url: `/v1/admin/orders/${id}/refunded`,
      headers: staff.auth,
      payload: { ref: 'MP261202.1200.A00001' },
    });
    expect(refunded.json().refundStatus).toBe('refunded');
    expect(sent.at(-1)).toContain('remboursée');
    const mine = (
      await app.inject({ method: 'GET', url: `/v1/me/orders/${id}`, headers: buyer })
    ).json();
    expect(mine.refund).toMatchObject({ status: 'refunded', ref: 'MP261202.1200.A00001' });
    expect(await tab('a_rembourser')).not.toContain(id);
    // l'acheteur ne peut pas décider lui-même
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/admin/orders/${id}/refunded`,
          headers: buyer,
          payload: { ref: 'x123' },
        })
      ).statusCode,
    ).toBe(403);
  });
  it('commande payée pas encore commencée : la demande d’annulation annule tout de suite', async () => {
    const app = await appP;
    await setCart([{ productId: 'p2', qtyKg: 1 }], 'delivery');
    const r = (
      await app.inject({
        method: 'POST',
        url: '/v1/me/orders/checkout',
        headers: buyer,
        payload: { method: 'wave' },
      })
    ).json();
    await app.inject({
      method: 'POST',
      url: `/v1/payments/mock/${r.paymentId}/settle`,
      headers: buyer,
      payload: { outcome: 'succeeded' },
    });
    const done = (
      await app.inject({
        method: 'POST',
        url: `/v1/me/orders/${r.order.id}/cancel-request`,
        headers: buyer,
        payload: { reason: 'Commande en double' },
      })
    ).json();
    expect(done).toMatchObject({ status: 'cancelled', refund: { status: 'to_refund' } });
    expect(done.cancelRequest).toBeNull();
    expect(
      (await app.inject({ method: 'GET', url: '/v1/me/inbox', headers: producer })).json().items[0]
        .title,
    ).toBe('Commande annulée');
  });
});
