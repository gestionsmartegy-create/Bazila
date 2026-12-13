import {
  GrantablePermission,
  maskPhone,
  permissionsFor,
  REVOKED_PREFIX,
  ROLE_PERMISSIONS,
  TogglablePermission,
  SenegalMobile,
  STAFF_ROLE_LABEL,
  StaffRole,
  staffRoleOf,
} from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AdminRepo, AuditEntry } from '../admin/repo.js';
import { clearFailures } from '../auth/pin.js';
import type { SessionStore } from '../auth/session-store.js';
import { getStaff, staffGuard } from '../auth/staff-guard.js';
import { normalize } from '../catalog/repo.js';
import { activePromo, promoDto } from '../catalog/promo.js';
import type { CatalogRepo } from '../catalog/repo.js';
import { alertsOf } from '../kiosk/alerts.js';
import type { KioskRepo } from '../kiosk/repo.js';
import type { ProducerRepo } from '../producer/repo.js';
import { stockDto } from './kiosk.js';
import { KIOSK_STEPS, type KioskNetworkRepo, type NetworkKiosk } from '../network/repo.js';
import type { Notifier } from '../notifications/repo.js';
import type { OrdersRepo } from '../orders/repo.js';
import type { WithdrawalsRepo } from '../revenue/repo.js';
import type { SmsProvider } from '../sms/provider.js';
import type { SupportRepo, Ticket } from '../support/repo.js';
import type { UserRecord, UsersRepo } from '../users/repo.js';
import { normalizeEmail, type StaffCredentialsRepo } from '../auth/staff-credentials.js';
import {
  SETUP_LINK_TTL_HOURS,
  setupUrl,
  signSetupToken,
  unusablePassword,
} from '../auth/staff-setup.js';
import { hashPassword } from './staff-auth.js';
import { sendAccessEmail } from '../auth/staff-mail.js';
import type { EmailProvider } from '../sms/provider.js';

export interface AdminOpsRoutesOptions {
  admin: AdminRepo;
  users: UsersRepo;
  sessions: SessionStore;
  orders: OrdersRepo;
  withdrawals: WithdrawalsRepo;
  network: KioskNetworkRepo;
  kiosk: KioskRepo;
  /** Promotions des producteurs (modération). */
  catalog?: CatalogRepo;
  producer?: ProducerRepo;
  support: SupportRepo;
  notify: Notifier;
  sms: SmsProvider;
  /** Adresse de l'administration web, citée dans le SMS d'invitation. */
  adminUrl: string | null;
  /** Identifiants email + 2FA de l'équipe (API-WEB-017). */
  credentials: StaffCredentialsRepo;
  /** Envoi du lien d'activation par email (Resend en staging/production). */
  email: EmailProvider;
  jwtSecret: string;
}

const DAY = 86_400_000;
const name = (u: UserRecord | null | undefined) =>
  u ? [u.firstName, u.lastName].filter(Boolean).join(' ') || u.phone : '—';
const STAFF_ROLES = StaffRole.options;
const STEP_LABEL = {
  pre_dossier: 'Pré-dossier',
  audit_terrain: 'Audit terrain',
  test_encaissement: "Test d'encaissement",
  activation: 'Activation',
} as const;
/** Les 14 régions administratives du Sénégal. */
const REGIONS = [
  'Dakar',
  'Thiès',
  'Saint-Louis',
  'Louga',
  'Kaolack',
  'Fatick',
  'Kaffrine',
  'Diourbel',
  'Tambacounda',
  'Kédougou',
  'Kolda',
  'Sédhiou',
  'Ziguinchor',
  'Matam',
];
/** NINEA : 7 à 9 chiffres, suivis éventuellement du code de cotation fiscale (ex. 0012345 2G3). */
const NINEA = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[0-9]{7,9}( ?[0-9][A-Z][0-9])?$/, 'NINEA invalide');
const parse = (a: AuditEntry) =>
  a.details ? (JSON.parse(a.details) as Record<string, unknown>) : {};

/**
 * Opérations et gouvernance de l'administration web (M11) : réseau de kiosques (API-WEB-009),
 * support (API-WEB-010), équipe interne (API-WEB-011), sécurité et registre (API-WEB-012), rapports (API-WEB-013).
 */
export const adminOpsRoutes: FastifyPluginAsyncZod<AdminOpsRoutesOptions> = async (app, opts) => {
  const g = (p: Parameters<typeof staffGuard>[2]) => staffGuard(opts.jwtSecret, opts.users, p);
  const log = (adminId: string, action: string, targetUserId: string | null, details: unknown) =>
    opts.admin.log({ adminId, action, targetUserId, details: JSON.stringify(details) });
  const userName = async (id: string | null) => (id ? name(await opts.users.findById(id)) : '—');
  const revokeDevices = async (userId: string) => {
    const devices = await opts.sessions.listRemembered(userId);
    for (const d of devices) await opts.sessions.revokeRemembered(d.id, new Date());
    return devices.length;
  };

  // ======================================================================
  // API-WEB-009 · Réseau de kiosques (A10 / A11)
  // ======================================================================
  const blocking = (k: NetworkKiosk) =>
    KIOSK_STEPS.filter((s) => s !== 'activation').filter(
      (s) => k.checks.find((c) => c.step === s)?.state !== 'ok',
    );
  const kioskDto = async (k: NetworkKiosk) => {
    const missing = blocking(k);
    const lastCheck = [...k.checks].sort(
      (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
    )[0];
    return {
      id: k.id,
      name: k.name,
      address: k.address,
      commune: k.commune,
      region: k.region,
      phone: k.phone,
      operator: k.franchiseeId
        ? { id: k.franchiseeId, name: await userName(k.franchiseeId) }
        : null,
      status: k.networkStatus,
      activatedAt: k.activatedAt?.toISOString() ?? null,
      followUpUntil: k.followUpUntil?.toISOString() ?? null,
      surveillanceReason: k.surveillanceReason,
      checks: KIOSK_STEPS.map((step) => {
        const c = k.checks.find((x) => x.step === step);
        return {
          step,
          label: STEP_LABEL[step],
          state: c?.state ?? (k.networkStatus === 'actif' && !k.checks.length ? 'ok' : 'manquant'),
          note: c?.note ?? null,
          at: c?.updatedAt.toISOString() ?? null,
        };
      }),
      currentControl:
        k.networkStatus === 'sous_surveillance'
          ? (k.surveillanceReason ?? 'Sous surveillance')
          : k.networkStatus === 'actif'
            ? k.followUpUntil && k.followUpUntil > new Date()
              ? 'Suivi renforcé (30 jours)'
              : 'Réseau opérationnel'
            : missing.length
              ? `${STEP_LABEL[missing[0]!]} : ${k.checks.find((c) => c.step === missing[0])?.note ?? 'à contrôler'}`
              : 'Prêt pour activation',
      ninea: k.ninea ?? null,
      canActivate: k.networkStatus !== 'actif' && missing.length === 0,
      updatedAt: (lastCheck?.updatedAt ?? k.activatedAt ?? k.createdAt).toISOString(),
    };
  };

  /** Couverture par région : les noms saisis (« dakar », « Thies ») sont rapprochés des régions officielles. */
  const coverage = (all: NetworkKiosk[]) => {
    const display = new Map(REGIONS.map((r) => [normalize(r), r]));
    for (const k of all)
      if (k.region && !display.has(normalize(k.region)))
        display.set(normalize(k.region), k.region.charAt(0).toUpperCase() + k.region.slice(1));
    return [...display.entries()].map(([key, region]) => ({
      region,
      active: all.filter((k) => normalize(k.region ?? '') === key && k.networkStatus === 'actif')
        .length,
      total: all.filter((k) => normalize(k.region ?? '') === key).length,
    }));
  };

  app.get(
    '/kiosks',
    {
      preHandler: g('kiosks.view'),
      schema: {
        querystring: z.object({
          tab: z.enum(['a_valider', 'en_audit', 'actif', 'sous_surveillance']).optional(),
          region: z.string().optional(),
          q: z.string().trim().max(60).optional(),
        }),
      },
    },
    async (req) => {
      const all = await opts.network.list();
      const { tab, region, q } = req.query;
      const list = all
        .filter((k) => !tab || k.networkStatus === tab)
        .filter((k) => !region || normalize(k.region ?? '') === normalize(region))
        .filter(
          (k) =>
            !q ||
            `${k.name} ${k.region ?? ''} ${k.commune ?? ''}`
              .toLowerCase()
              .includes(q.toLowerCase()),
        );
      const items = await Promise.all(list.map(kioskDto));
      const count = (s: string) => all.filter((k) => k.networkStatus === s).length;
      const blockers = [];
      for (const k of all.filter((x) => x.networkStatus !== 'actif')) {
        const m = blocking(k)[0];
        if (m)
          blockers.push({
            kioskId: k.id,
            label:
              m === 'test_encaissement'
                ? 'Test de paiement requis'
                : m === 'audit_terrain'
                  ? 'Audit terrain à faire'
                  : 'Justificatif manquant',
            detail: `${k.name}${k.checks.find((c) => c.step === m)?.note ? ` · ${k.checks.find((c) => c.step === m)!.note}` : ''}`,
          });
      }
      for (const k of all.filter(
        (x) => x.networkStatus === 'actif' && x.followUpUntil && x.followUpUntil > new Date(),
      ))
        blockers.push({
          kioskId: k.id,
          label: 'Visite de suivi due',
          detail: `${k.name} · suivi jusqu'au ${k.followUpUntil!.toLocaleDateString('fr-FR')}`,
        });
      return {
        items,
        counts: {
          a_valider: count('a_valider'),
          en_audit: count('en_audit'),
          actif: count('actif'),
          sous_surveillance: count('sous_surveillance'),
        },
        coverage: coverage(all),
        blockers: blockers.slice(0, 8),
        // Carte du réseau : tous les kiosques, quel que soit l'onglet.
        map: all.map((k) => ({
          id: k.id,
          name: k.name,
          commune: k.commune,
          region: k.region,
          status: k.networkStatus,
          lat: k.lat / 1e6,
          lng: k.lng / 1e6,
        })),
      };
    },
  );

  app.post(
    '/kiosks',
    {
      preHandler: g('kiosks.view'),
      schema: {
        body: z.object({
          name: z.string().trim().min(2).max(80),
          address: z.string().trim().min(3).max(160),
          commune: z.string().trim().max(60).optional(),
          region: z.string().trim().max(60),
          phone: SenegalMobile.optional(),
          operatorPhone: SenegalMobile.optional(),
          ninea: NINEA.optional(),
        }),
      },
    },
    async (req, reply) => {
      const b = req.body;
      const operator = b.operatorPhone ? await opts.users.findByPhone(b.operatorPhone) : null;
      if (b.operatorPhone && !operator)
        return reply.code(404).send({ error: 'operator_not_found' });
      const k = await opts.network.create({
        name: b.name,
        address: b.address,
        commune: b.commune ?? null,
        region: b.region,
        phone: b.phone ?? null,
        franchiseeId: operator?.id ?? null,
        ninea: b.ninea ?? null,
      });
      await opts.network.setCheck(
        k.id,
        'pre_dossier',
        'en_cours',
        'Dossier créé',
        getStaff(req).user.id,
      );
      await log(getStaff(req).user.id, 'kiosk_created', operator?.id ?? null, {
        kiosk: k.id,
        name: k.name,
      });
      return reply.code(201).send(await kioskDto((await opts.network.find(k.id))!));
    },
  );

  app.post(
    '/kiosks/:id/checks/:step',
    {
      preHandler: g('kiosks.view'),
      schema: {
        params: z.object({
          id: z.string(),
          step: z.enum(['pre_dossier', 'audit_terrain', 'test_encaissement']),
        }),
        body: z.object({
          state: z.enum(['ok', 'manquant', 'en_cours']),
          note: z.string().trim().max(200).optional(),
          lat: z.number().min(12).max(17).optional(),
          lng: z.number().min(-18).max(-11).optional(),
        }),
      },
    },
    async (req, reply) => {
      const k = await opts.network.find(req.params.id);
      if (!k) return reply.code(404).send({ error: 'not_found' });
      if (k.networkStatus === 'actif') return reply.code(409).send({ error: 'already_active' });
      const me = getStaff(req).user.id;
      await opts.network.setCheck(k.id, req.params.step, req.body.state, req.body.note ?? null, me);
      const patch: Parameters<KioskNetworkRepo['update']>[1] = {};
      if (
        req.params.step === 'audit_terrain' &&
        req.body.lat !== undefined &&
        req.body.lng !== undefined
      ) {
        patch.lat = Math.round(req.body.lat * 1e6);
        patch.lng = Math.round(req.body.lng * 1e6);
      }
      if (k.networkStatus === 'a_valider' && req.params.step !== 'pre_dossier')
        patch.networkStatus = 'en_audit';
      if (Object.keys(patch).length) await opts.network.update(k.id, patch);
      await log(me, 'kiosk_check', k.franchiseeId, {
        kiosk: k.id,
        step: req.params.step,
        state: req.body.state,
      });
      return kioskDto((await opts.network.find(k.id))!);
    },
  );

  // A11 · « Valider et activer » : refusé par le serveur tant qu'un contrôle bloquant manque.
  app.post(
    '/kiosks/:id/activate',
    { preHandler: g('kiosks.activate'), schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const k = await opts.network.find(req.params.id);
      if (!k) return reply.code(404).send({ error: 'not_found' });
      if (k.networkStatus === 'actif') return reply.code(409).send({ error: 'already_active' });
      const missing = blocking(k);
      if (missing.length) return reply.code(409).send({ error: 'blocked', missing });
      const me = getStaff(req).user.id;
      const now = new Date();
      await opts.network.setCheck(k.id, 'activation', 'ok', 'Accord final', me);
      await opts.network.update(k.id, {
        networkStatus: 'actif',
        isActive: true,
        activatedAt: now,
        followUpUntil: new Date(now.getTime() + 30 * DAY),
        surveillanceReason: null,
      });
      await log(me, 'kiosk_activated', k.franchiseeId, { kiosk: k.id, name: k.name });
      if (k.franchiseeId)
        await opts.notify({
          userId: k.franchiseeId,
          type: 'system',
          title: 'Votre kiosque est ouvert ✓',
          body: `${k.name} est activé sur BAZILA : les acheteurs peuvent y retirer leurs commandes. Suivi renforcé pendant 30 jours.`,
          link: '/home',
        });
      return kioskDto((await opts.network.find(k.id))!);
    },
  );

  app.post(
    '/kiosks/:id/surveillance',
    {
      preHandler: g('kiosks.activate'),
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({ on: z.boolean(), reason: z.string().trim().min(3).max(160).optional() }),
      },
    },
    async (req, reply) => {
      const k = await opts.network.find(req.params.id);
      if (!k) return reply.code(404).send({ error: 'not_found' });
      if (req.body.on && k.networkStatus !== 'actif')
        return reply.code(409).send({ error: 'not_active' });
      if (!req.body.on && k.networkStatus !== 'sous_surveillance')
        return reply.code(409).send({ error: 'not_watched' });
      await opts.network.update(k.id, {
        networkStatus: req.body.on ? 'sous_surveillance' : 'actif',
        surveillanceReason: req.body.on ? (req.body.reason ?? 'Contrôle à faire') : null,
      });
      await log(
        getStaff(req).user.id,
        req.body.on ? 'kiosk_watched' : 'kiosk_unwatched',
        k.franchiseeId,
        {
          kiosk: k.id,
          reason: req.body.reason ?? null,
        },
      );
      return kioskDto((await opts.network.find(k.id))!);
    },
  );

  app.patch(
    '/kiosks/:id/ninea',
    {
      preHandler: g('kiosks.view'),
      schema: { params: z.object({ id: z.string() }), body: z.object({ ninea: NINEA }) },
    },
    async (req, reply) => {
      const k = await opts.network.find(req.params.id);
      if (!k) return reply.code(404).send({ error: 'not_found' });
      await opts.network.update(k.id, { ninea: req.body.ninea });
      await log(getStaff(req).user.id, 'kiosk_ninea', k.franchiseeId, {
        kiosk: k.id,
        ninea: req.body.ninea,
      });
      return kioskDto((await opts.network.find(k.id))!);
    },
  );

  // ======================================================================
  // Stocks du réseau : ruptures, seuils minimum et périssables à écouler
  // ======================================================================
  app.get(
    '/stocks',
    {
      preHandler: g('kiosks.view'),
      schema: {
        querystring: z.object({
          kioskId: z.string().optional(),
          region: z.string().optional(),
          q: z.string().trim().max(60).optional(),
        }),
      },
    },
    async (req) => {
      const { kioskId, region, q } = req.query;
      const kiosks = (await opts.network.list()).filter((k) => k.networkStatus !== 'a_valider');
      const lines = await opts.kiosk.listAllStock();
      const byKiosk = new Map<string, typeof lines>();
      for (const l of lines) byKiosk.set(l.kioskId, [...(byKiosk.get(l.kioskId) ?? []), l]);
      const scoped = kiosks
        .filter((k) => !kioskId || k.id === kioskId)
        .filter((k) => !region || normalize(k.region ?? '') === normalize(region));
      const match = (name: string) => !q || normalize(name).includes(normalize(q));
      const now = Date.now();
      const alerts = scoped
        .flatMap((k) =>
          (byKiosk.get(k.id) ?? [])
            .filter((l) => match(l.productName))
            .flatMap((l) =>
              alertsOf(l, now).map((a) => ({
                kioskId: k.id,
                kioskName: k.name,
                region: k.region,
                key: l.key,
                productName: l.productName,
                stockKg: l.stockKg,
                minKg: l.minKg,
                ...a,
              })),
            ),
        )
        .sort(
          (a, b) =>
            ['out', 'overdue', 'below_min', 'sell_soon'].indexOf(a.kind) -
            ['out', 'overdue', 'below_min', 'sell_soon'].indexOf(b.kind),
        );
      // Disponibilité par produit dans le réseau : combien de kiosques en ont, et où
      const products = new Map<
        string,
        { key: string; productName: string; category: string; totalKg: number; kiosks: number }
      >();
      for (const k of scoped)
        for (const l of byKiosk.get(k.id) ?? []) {
          if (!match(l.productName)) continue;
          const p = products.get(l.key) ?? {
            key: l.key,
            productName: l.productName,
            category: l.category,
            totalKg: 0,
            kiosks: 0,
          };
          p.totalKg += l.stockKg;
          if (l.stockKg > 0) p.kiosks += 1;
          products.set(l.key, p);
        }
      const count = (kind: string) => alerts.filter((a) => a.kind === kind).length;
      return {
        summary: {
          kiosks: scoped.length,
          totalKg: scoped.reduce(
            (n, k) => n + (byKiosk.get(k.id) ?? []).reduce((m, l) => m + l.stockKg, 0),
            0,
          ),
          out: count('out'),
          belowMin: count('below_min'),
          overdue: count('overdue'),
          sellSoon: count('sell_soon'),
        },
        alerts: alerts.slice(0, 50),
        products: [...products.values()].sort((a, b) => b.totalKg - a.totalKg),
        kiosks: scoped.map((k) => {
          const items = (byKiosk.get(k.id) ?? []).filter((l) => match(l.productName));
          return {
            id: k.id,
            name: k.name,
            region: k.region,
            commune: k.commune,
            status: k.networkStatus,
            totalKg: items.reduce((n, l) => n + l.stockKg, 0),
            alertCount: items.reduce((n, l) => n + alertsOf(l, now).length, 0),
            lines: items.map(stockDto),
          };
        }),
        // Liste complète pour le filtre « Kiosque »
        options: kiosks.map((k) => ({ id: k.id, name: k.name, region: k.region })),
      };
    },
  );
  /** Seuil minimum et délai d'écoulement fixés depuis le Control Room. */
  app.patch(
    '/kiosks/:id/stock/:key',
    {
      preHandler: g('kiosks.activate'),
      schema: {
        params: z.object({ id: z.string(), key: z.string() }),
        body: z
          .object({
            minKg: z.number().int().nonnegative().max(100_000),
            sellWithinDays: z.number().int().min(1).max(365).nullable(),
          })
          .partial()
          .refine((b) => Object.keys(b).length > 0, 'vide'),
      },
    },
    async (req, reply) => {
      const line = await opts.kiosk.updateLine(req.params.id, req.params.key, req.body);
      if (!line) return reply.code(404).send({ error: 'not_found' });
      const k = await opts.network.find(req.params.id);
      await log(getStaff(req).user.id, 'stock_threshold', k?.franchiseeId ?? null, {
        kiosk: req.params.id,
        product: line.productName,
        ...req.body,
      });
      return stockDto(line);
    },
  );

  // ======================================================================
  // Promotions : invendus bradés par les producteurs
  // ======================================================================
  app.get('/promotions', { preHandler: g('kiosks.view') }, async () => {
    const list = opts.catalog ? await opts.catalog.listPromotions() : [];
    return {
      items: list.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        quantityKg: p.quantityKg,
        harvestedAt: p.harvestedAt?.toISOString() ?? null,
        producer: {
          id: p.producer.id,
          name: [p.producer.firstName, p.producer.lastName].filter(Boolean).join(' '),
          region: p.producer.region,
        },
        promo: promoDto(p),
      })),
    };
  });
  app.post(
    '/promotions/:productId/stop',
    {
      preHandler: g('users.manage'),
      schema: {
        params: z.object({ productId: z.string() }),
        body: z.object({ reason: z.string().trim().min(3).max(160) }),
      },
    },
    async (req, reply) => {
      const p = opts.catalog ? await opts.catalog.findById(req.params.productId) : null;
      if (!p || !opts.producer) return reply.code(404).send({ error: 'not_found' });
      if (!activePromo(p)) return reply.code(409).send({ error: 'no_promotion' });
      await opts.producer.update(p.id, p.producerId, {
        promoPricePerKg: null,
        promoUntil: null,
        promoNote: null,
      });
      await log(getStaff(req).user.id, 'promotion_stopped', p.producerId, {
        product: p.id,
        name: p.name,
        reason: req.body.reason,
      });
      await opts.notify({
        userId: p.producerId,
        type: 'system',
        title: 'Promotion arrêtée',
        body: `La promotion sur ${p.name} a été arrêtée par l'équipe BAZILA : ${req.body.reason}`,
        link: `/producteur/produits/${p.id}`,
      });
      return { ok: true };
    },
  );

  // ======================================================================
  // API-WEB-010 · Support (A12)
  // ======================================================================
  const ticketDto = async (t: Ticket, maskFor: boolean) => {
    // Ticket ouvert depuis un simple numéro : on retrouve le compte s'il existe
    const u = t.userId
      ? await opts.users.findById(t.userId)
      : t.contactPhone
        ? await opts.users.findByPhone(t.contactPhone)
        : null;
    return {
      id: t.id,
      reference: `SUP-${t.number}`,
      user: u ? { id: u.id, name: name(u), phone: maskFor ? maskPhone(u.phone) : u.phone } : null,
      contactPhone: t.contactPhone ? (maskFor ? maskPhone(t.contactPhone) : t.contactPhone) : null,
      request: t.request,
      control: t.control,
      priority: t.priority,
      status: t.status,
      assignee: t.assignedTo ? await userName(t.assignedTo) : null,
      createdAt: t.createdAt.toISOString(),
      firstResponseAt: t.firstResponseAt?.toISOString() ?? null,
    };
  };
  const recoveryDto = async (r: Awaited<ReturnType<SupportRepo['listRecoveries']>>[number]) => ({
    id: r.id,
    user: { id: r.userId, name: await userName(r.userId) },
    newPhone: maskPhone(r.newPhone),
    reason: r.reason,
    requestedBy: await userName(r.requestedBy),
    requestedById: r.requestedBy,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
  });

  app.get('/support', { preHandler: g('support.view') }, async (req) => {
    const s = getStaff(req);
    const tickets = await opts.support.listTickets();
    const open = tickets.filter((t) => t.status !== 'resolu');
    const prio = { haute: 0, moyenne: 1, normale: 2 } as const;
    open.sort(
      (a, b) =>
        prio[a.priority] - prio[b.priority] || a.createdAt.getTime() - b.createdAt.getTime(),
    );
    const week = tickets.filter(
      (t) => t.firstResponseAt && t.createdAt.getTime() > Date.now() - 7 * DAY,
    );
    const minutes = week.map(
      (t) => (t.firstResponseAt!.getTime() - t.createdAt.getTime()) / 60_000,
    );
    return {
      tickets: await Promise.all(open.map((t) => ticketDto(t, s.role === 'support'))),
      recoveries: await Promise.all(
        (await opts.support.listRecoveries())
          .filter((r) => r.status === 'en_attente')
          .map(recoveryDto),
      ),
      quality: {
        avgFirstResponseMinutes: minutes.length
          ? Math.round(minutes.reduce((n, m) => n + m, 0) / minutes.length)
          : null,
        within30Pct: minutes.length
          ? Math.round((minutes.filter((m) => m <= 30).length / minutes.length) * 100)
          : null,
      },
    };
  });

  app.post(
    '/support/tickets',
    {
      preHandler: g('support.view'),
      schema: {
        body: z.object({
          phone: SenegalMobile,
          request: z.string().trim().min(5).max(300),
          control: z.enum(['identite', 'double_verification', 'info']).default('info'),
          priority: z.enum(['haute', 'moyenne', 'normale']).default('normale'),
        }),
      },
    },
    async (req, reply) => {
      const u = await opts.users.findByPhone(req.body.phone);
      const t = await opts.support.createTicket({
        userId: u?.id ?? null,
        contactPhone: u ? null : req.body.phone,
        request: req.body.request,
        control: req.body.control,
        priority: req.body.priority,
        createdBy: getStaff(req).user.id,
      });
      await log(getStaff(req).user.id, 'ticket_created', u?.id ?? null, {
        ticket: `SUP-${t.number}`,
      });
      return reply.code(201).send(await ticketDto(t, getStaff(req).role === 'support'));
    },
  );

  app.post(
    '/support/tickets/:id/:action',
    {
      preHandler: g('support.view'),
      schema: { params: z.object({ id: z.string(), action: z.enum(['take', 'resolve']) }) },
    },
    async (req, reply) => {
      const t = await opts.support.findTicket(req.params.id);
      if (!t) return reply.code(404).send({ error: 'not_found' });
      const me = getStaff(req);
      const patch =
        req.params.action === 'take'
          ? {
              status: 'en_cours' as const,
              assignedTo: me.user.id,
              firstResponseAt: t.firstResponseAt ?? new Date(),
            }
          : {
              status: 'resolu' as const,
              resolvedAt: new Date(),
              firstResponseAt: t.firstResponseAt ?? new Date(),
            };
      const updated = (await opts.support.updateTicket(t.id, patch))!;
      await log(
        me.user.id,
        `ticket_${req.params.action === 'take' ? 'taken' : 'resolved'}`,
        t.userId,
        { ticket: `SUP-${t.number}` },
      );
      return ticketDto(updated, me.role === 'support');
    },
  );

  // Réinitialiser l'accès : aucun secret n'est défini ni lu par l'équipe. Le compte est débloqué et
  // l'utilisateur reçoit par SMS la marche à suivre (« Code PIN oublié » : OTP puis nouveau PIN choisi par lui).
  app.post(
    '/support/users/:userId/reset-access',
    {
      preHandler: g('support.account_actions'),
      schema: {
        params: z.object({ userId: z.string() }),
        body: z.object({ identityChecked: z.literal(true), ticketId: z.string().optional() }),
      },
    },
    async (req, reply) => {
      const u = await opts.users.findById(req.params.userId);
      if (!u) return reply.code(404).send({ error: 'not_found' });
      await clearFailures(opts.sessions, u.phone);
      await opts.sms.send(
        u.phone,
        "BAZILA : pour retrouver l'accès, ouvrez l'application et touchez « Code PIN oublié ». Un code SMS vous permettra de choisir un nouveau PIN. Personne chez BAZILA ne vous demandera votre code.",
      );
      await log(getStaff(req).user.id, 'support_reset_access', u.id, {
        ticket: req.body.ticketId ?? null,
      });
      return { userId: u.id, done: true };
    },
  );

  app.post(
    '/support/users/:userId/close-sessions',
    {
      preHandler: g('support.account_actions'),
      schema: {
        params: z.object({ userId: z.string() }),
        body: z.object({ ticketId: z.string().optional() }),
      },
    },
    async (req, reply) => {
      const u = await opts.users.findById(req.params.userId);
      if (!u) return reply.code(404).send({ error: 'not_found' });
      const n = await revokeDevices(u.id);
      await log(getStaff(req).user.id, 'support_close_sessions', u.id, {
        devices: n,
        ticket: req.body.ticketId ?? null,
      });
      return { userId: u.id, devices: n };
    },
  );

  // Récupérer un compte (changement de téléphone) : le support prépare, un autre membre confirme.
  app.post(
    '/support/recoveries',
    {
      preHandler: g('support.account_actions'),
      schema: {
        body: z.object({
          userId: z.string(),
          newPhone: SenegalMobile,
          reason: z.string().trim().min(5).max(200),
          ticketId: z.string().optional(),
        }),
      },
    },
    async (req, reply) => {
      const u = await opts.users.findById(req.body.userId);
      if (!u) return reply.code(404).send({ error: 'not_found' });
      if (await opts.users.findByPhone(req.body.newPhone))
        return reply.code(409).send({ error: 'phone_in_use' });
      const r = await opts.support.createRecovery({
        userId: u.id,
        newPhone: req.body.newPhone,
        reason: req.body.reason,
        ticketId: req.body.ticketId ?? null,
        requestedBy: getStaff(req).user.id,
      });
      await log(getStaff(req).user.id, 'recovery_requested', u.id, { recovery: r.id });
      return reply.code(201).send(await recoveryDto(r));
    },
  );

  app.post(
    '/support/recoveries/:id/:decision',
    {
      preHandler: g('users.manage'),
      schema: { params: z.object({ id: z.string(), decision: z.enum(['approve', 'reject']) }) },
    },
    async (req, reply) => {
      const r = await opts.support.findRecovery(req.params.id);
      if (!r) return reply.code(404).send({ error: 'not_found' });
      if (r.status !== 'en_attente') return reply.code(409).send({ error: 'decided' });
      const me = getStaff(req).user.id;
      if (r.requestedBy === me) return reply.code(409).send({ error: 'same_approver' });
      const u = await opts.users.findById(r.userId);
      if (!u) return reply.code(404).send({ error: 'not_found' });
      if (req.params.decision === 'approve') {
        if (await opts.users.findByPhone(r.newPhone))
          return reply.code(409).send({ error: 'phone_in_use' });
        const oldPhone = u.phone;
        await opts.users.setPhone(u.id, r.newPhone);
        await revokeDevices(u.id);
        await opts.sms.send(
          oldPhone,
          'BAZILA : le numéro de votre compte a été changé à votre demande. Si ce n’est pas vous, appelez le support.',
        );
        await opts.sms.send(
          r.newPhone,
          'BAZILA : votre compte est maintenant rattaché à ce numéro. Connectez-vous avec le code SMS puis votre PIN.',
        );
      }
      const decided = (await opts.support.decideRecovery(
        r.id,
        req.params.decision === 'approve' ? 'approuvee' : 'refusee',
        me,
      ))!;
      await log(
        me,
        req.params.decision === 'approve' ? 'recovery_approved' : 'recovery_rejected',
        u.id,
        { recovery: r.id },
      );
      return recoveryDto(decided);
    },
  );

  // ======================================================================
  // API-WEB-011 · Équipe interne (A13)
  // ======================================================================
  /** Accès à la console : email, 2FA par application, codes de secours restants (API-WEB-017). */
  const accessOf = async (userId: string) => {
    const c = await opts.credentials.findByUserId(userId);
    const access = {
      email: c?.email ?? null,
      totpEnabled: Boolean(c?.totpSecret),
      totpRequired: c?.totpRequired ?? true,
      recoveryCodesLeft: c?.totpSecret ? c.recoveryCodes.length : 0,
    };
    return {
      access,
      protection: !c
        ? 'Aucun accès'
        : access.totpEnabled
          ? 'Mot de passe + 2FA'
          : !access.totpRequired
            ? 'Mot de passe seul'
            : 'Activation en attente',
    };
  };
  /**
   * Prépare ou renouvelle l'accès email et envoie le lien d'activation (72 h, usage unique) par
   * email ; le collaborateur est prévenu par SMS. Un nouvel accès reçoit un mot de passe aléatoire
   * jamais communiqué ; un accès existant garde son mot de passe jusqu'à l'utilisation du lien.
   */
  const issueAccess = async (u: UserRecord, email: string, reset2fa: boolean) => {
    const prev = await opts.credentials.findByUserId(u.id);
    if (!prev)
      await opts.credentials.setPassword(u.id, email, await hashPassword(unusablePassword()), true);
    else if (prev.email !== email || reset2fa)
      await opts.credentials.setPassword(u.id, email, prev.passwordHash, reset2fa);
    const cred = (await opts.credentials.findByUserId(u.id))!;
    const url = setupUrl(opts.adminUrl, await signSetupToken(cred, opts.jwtSecret));
    let emailSent = true;
    try {
      await sendAccessEmail(opts.email, {
        to: cred.email,
        firstName: u.firstName,
        url,
        hours: SETUP_LINK_TTL_HOURS,
        kind: prev ? 'reset' : 'invite',
      });
    } catch {
      emailSent = false; // le lien reste affiché au Super Admin, qui peut le transmettre autrement
    }
    if (emailSent)
      await opts.sms.send(
        u.phone,
        `BAZILA : un lien d'accès à la Control Room vient d'être envoyé à ${cred.email}. Valable ${SETUP_LINK_TTL_HOURS} h.`,
      );
    return { setupUrl: url, expiresInHours: SETUP_LINK_TTL_HOURS, emailSent };
  };
  const teamDto = async (u: UserRecord, audit: AuditEntry[]) => {
    const role = staffRoleOf(u.roles)!;
    const logins = audit.filter((a) => a.adminId === u.id && a.action === 'staff_login');
    const review = audit.find((a) => a.targetUserId === u.id && a.action === 'access_review');
    const reviewAt = review?.createdAt ?? null;
    return {
      id: u.id,
      name: name(u),
      phone: u.phone,
      role,
      roleLabel: STAFF_ROLE_LABEL[role],
      grants: await opts.users.listGrants(u.id),
      permissions: permissionsFor(u.roles, await opts.users.listGrants(u.id)),
      ...(await accessOf(u.id)),
      lastActivityAt: logins[0]?.createdAt.toISOString() ?? null,
      lastReviewAt: reviewAt?.toISOString() ?? null,
      reviewDue: !reviewAt || Date.now() - reviewAt.getTime() > 90 * DAY,
      suspended: u.isSuspended,
    };
  };
  const staffList = async () => (await opts.users.listAll()).filter((u) => staffRoleOf(u.roles));

  app.get('/team', { preHandler: g('roles.manage') }, async () => {
    const audit = await opts.admin.listRecentAudit(2000);
    const staff = await staffList();
    const members = await Promise.all(staff.map((u) => teamDto(u, audit)));
    return {
      members: members.sort(
        (a, b) =>
          STAFF_ROLES.indexOf(a.role) - STAFF_ROLES.indexOf(b.role) || a.name.localeCompare(b.name),
      ),
      counts: {
        super_admin: members.filter((m) => m.role === 'super_admin').length,
        admin: members.filter((m) => m.role === 'admin').length,
        support: members.filter((m) => m.role === 'support').length,
        temporary: 0,
      },
    };
  });

  app.post(
    '/team/invite',
    {
      preHandler: g('roles.manage'),
      schema: {
        body: z.object({
          phone: SenegalMobile,
          role: StaffRole,
          firstName: z.string().trim().min(1).max(40).optional(),
          lastName: z.string().trim().min(1).max(40).optional(),
          email: z.string().trim().toLowerCase().email().max(254),
          require2fa: z.boolean().default(true),
        }),
      },
    },
    async (req, reply) => {
      const b = req.body;
      let u = await opts.users.findByPhone(b.phone);
      if (u && staffRoleOf(u.roles)) return reply.code(409).send({ error: 'already_staff' });
      const taken = await opts.credentials.findByEmail(b.email);
      if (taken && taken.userId !== u?.id) return reply.code(409).send({ error: 'email_taken' });
      if (!u)
        u = await opts.users.create({
          phone: b.phone,
          firstName: b.firstName ?? 'Collaborateur',
          lastName: b.lastName ?? 'BAZILA',
          language: 'fr',
          roles: [b.role],
        });
      else await opts.users.addRole(u.id, b.role);
      const require2fa = b.require2fa;
      await log(getStaff(req).user.id, 'staff_invited', u.id, {
        role: b.role,
        email: b.email,
        require2fa,
      });
      const link = await issueAccess(u, b.email, true);
      await opts.credentials.setTotpRequired(u.id, require2fa);
      return reply
        .code(201)
        .send({ ...(await teamDto((await opts.users.findById(u.id))!, [])), ...link });
    },
  );

  app.post(
    '/team/:id/role',
    {
      preHandler: g('roles.manage'),
      schema: { params: z.object({ id: z.string() }), body: z.object({ role: StaffRole }) },
    },
    async (req, reply) => {
      const me = getStaff(req).user.id;
      if (req.params.id === me) return reply.code(409).send({ error: 'self' });
      const u = await opts.users.findById(req.params.id);
      if (!u || !staffRoleOf(u.roles)) return reply.code(404).send({ error: 'not_found' });
      for (const r of STAFF_ROLES)
        if (r !== req.body.role && u.roles.includes(r)) await opts.users.removeRole(u.id, r);
      if (!u.roles.includes(req.body.role)) await opts.users.addRole(u.id, req.body.role);
      await log(me, 'staff_role_changed', u.id, { role: req.body.role });
      return teamDto((await opts.users.findById(u.id))!, await opts.admin.listRecentAudit(2000));
    },
  );

  app.post(
    '/team/:id/grants',
    {
      preHandler: g('roles.manage'),
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({ permission: GrantablePermission, on: z.boolean() }),
      },
    },
    async (req, reply) => {
      const u = await opts.users.findById(req.params.id);
      if (!u || !staffRoleOf(u.roles)) return reply.code(404).send({ error: 'not_found' });
      const me = getStaff(req).user.id;
      await opts.users.setGrant(u.id, req.body.permission, req.body.on, me);
      await log(me, req.body.on ? 'staff_grant_added' : 'staff_grant_removed', u.id, {
        permission: req.body.permission,
      });
      return teamDto(u, await opts.admin.listRecentAudit(2000));
    },
  );

  // Interrupteur par permission : accorde ou retire une permission à un membre, que son rôle la
  // donne ou non. Appliqué côté serveur à chaque requête ; un Super Admin garde tout.
  app.put(
    '/team/:id/permissions',
    {
      preHandler: g('roles.manage'),
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({ permission: TogglablePermission, on: z.boolean() }),
      },
    },
    async (req, reply) => {
      const me = getStaff(req).user.id;
      if (req.params.id === me) return reply.code(409).send({ error: 'self' });
      const u = await opts.users.findById(req.params.id);
      const role = u && staffRoleOf(u.roles);
      if (!u || !role) return reply.code(404).send({ error: 'not_found' });
      if (role === 'super_admin') return reply.code(409).send({ error: 'super_admin_all' });
      const p = req.body.permission;
      const byRole = ROLE_PERMISSIONS[role].includes(p);
      // Une seule ligne par permission : « p » ajoutée, « -p » retirée, rien = comme le rôle.
      await opts.users.setGrant(u.id, p, req.body.on && !byRole, me);
      await opts.users.setGrant(u.id, `${REVOKED_PREFIX}${p}`, !req.body.on && byRole, me);
      await log(me, req.body.on ? 'staff_grant_added' : 'staff_grant_removed', u.id, {
        permission: p,
      });
      return teamDto(u, await opts.admin.listRecentAudit(2000));
    },
  );

  app.post(
    '/team/:id/review',
    { preHandler: g('roles.manage'), schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const u = await opts.users.findById(req.params.id);
      if (!u || !staffRoleOf(u.roles)) return reply.code(404).send({ error: 'not_found' });
      await log(getStaff(req).user.id, 'access_review', u.id, { role: staffRoleOf(u.roles) });
      return teamDto(u, await opts.admin.listRecentAudit(2000));
    },
  );

  // Lien d'activation : premier accès email, ou mot de passe oublié (la 2FA peut être conservée).
  app.post(
    '/team/:id/access',
    {
      preHandler: g('roles.manage'),
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({
          email: z.string().trim().toLowerCase().email().max(254).optional(),
          reset2fa: z.boolean().default(false),
        }),
      },
    },
    async (req, reply) => {
      const me = getStaff(req).user.id;
      if (req.params.id === me) return reply.code(409).send({ error: 'self' });
      const u = await opts.users.findById(req.params.id);
      if (!u || !staffRoleOf(u.roles)) return reply.code(404).send({ error: 'not_found' });
      if (u.isSuspended) return reply.code(409).send({ error: 'suspended' });
      const current = await opts.credentials.findByUserId(u.id);
      const email = req.body.email ? normalizeEmail(req.body.email) : current?.email;
      if (!email) return reply.code(400).send({ error: 'email_required' });
      const taken = await opts.credentials.findByEmail(email);
      if (taken && taken.userId !== u.id) return reply.code(409).send({ error: 'email_taken' });
      const reset2fa = req.body.reset2fa || !current;
      const link = await issueAccess(u, email, reset2fa);
      await log(me, 'staff_access_link', u.id, { email, reset2fa });
      return {
        ...(await teamDto(u, await opts.admin.listRecentAudit(2000))),
        ...link,
      };
    },
  );

  // Téléphone perdu : la 2FA est réinitialisée, le mot de passe est conservé ; nouveau QR code à la
  // prochaine connexion.
  app.post(
    '/team/:id/reset-2fa',
    { preHandler: g('roles.manage'), schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const me = getStaff(req).user.id;
      if (req.params.id === me) return reply.code(409).send({ error: 'self' });
      const u = await opts.users.findById(req.params.id);
      if (!u || !staffRoleOf(u.roles)) return reply.code(404).send({ error: 'not_found' });
      const c = await opts.credentials.findByUserId(u.id);
      if (!c) return reply.code(409).send({ error: 'no_access' });
      await opts.credentials.setPassword(u.id, c.email, c.passwordHash, true);
      const devices = await revokeDevices(u.id);
      await log(me, 'staff_2fa_reset', u.id, { devices });
      return teamDto(u, await opts.admin.listRecentAudit(2000));
    },
  );

  // 2FA exigée ou non pour ce compte, sans le supprimer. La désactiver efface l'application
  // d'authentification ; la réactiver impose un nouveau QR code à la prochaine connexion.
  app.put(
    '/team/:id/2fa-required',
    {
      preHandler: g('roles.manage'),
      schema: { params: z.object({ id: z.string() }), body: z.object({ required: z.boolean() }) },
    },
    async (req, reply) => {
      const me = getStaff(req).user.id;
      if (req.params.id === me) return reply.code(409).send({ error: 'self' });
      const u = await opts.users.findById(req.params.id);
      if (!u || !staffRoleOf(u.roles)) return reply.code(404).send({ error: 'not_found' });
      const c = await opts.credentials.findByUserId(u.id);
      if (!c) return reply.code(409).send({ error: 'no_access' });
      if (c.totpRequired !== req.body.required) {
        await opts.credentials.setTotpRequired(u.id, req.body.required);
        await log(me, 'staff_2fa_required', u.id, { required: req.body.required });
      }
      return teamDto(u, await opts.admin.listRecentAudit(2000));
    },
  );

  app.delete(
    '/team/:id',
    { preHandler: g('roles.manage'), schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const me = getStaff(req).user.id;
      if (req.params.id === me) return reply.code(409).send({ error: 'self' });
      const u = await opts.users.findById(req.params.id);
      if (!u || !staffRoleOf(u.roles)) return reply.code(404).send({ error: 'not_found' });
      if (
        u.roles.includes('super_admin') &&
        (await staffList()).filter((x) => x.roles.includes('super_admin')).length <= 1
      )
        return reply.code(409).send({ error: 'last_super_admin' });
      for (const r of STAFF_ROLES) if (u.roles.includes(r)) await opts.users.removeRole(u.id, r);
      for (const p of await opts.users.listGrants(u.id))
        await opts.users.setGrant(u.id, p, false, me);
      const devices = await revokeDevices(u.id);
      await log(me, 'staff_removed', u.id, { devices });
      return reply.code(204).send(null);
    },
  );

  // ======================================================================
  // API-WEB-012 · Sécurité et registre d'audit (A14)
  // ======================================================================
  app.get('/security/overview', { preHandler: g('security.view') }, async () => {
    const staff = await staffList();
    const audit = await opts.admin.listRecentAudit(2000);
    const logins = audit.filter((a) => a.action === 'staff_login');
    // Nouvel appareil : une connexion depuis un appareil jamais vu auparavant pour ce membre.
    const newDevice = logins.filter((a, i) => {
      const dev = parse(a)['device'];
      return (
        a.createdAt.getTime() > Date.now() - 7 * DAY &&
        !logins.slice(i + 1).some((b) => b.adminId === a.adminId && parse(b)['device'] === dev)
      );
    });
    const recoveries = (await opts.support.listRecoveries()).filter(
      (r) => r.status === 'en_attente',
    );
    let twoFactor = 0;
    for (const u of staff) if ((await accessOf(u.id)).access.totpEnabled) twoFactor++;
    // Code de secours utilisé : le téléphone du collaborateur est peut-être perdu ou compromis.
    const recoveryUsed = audit.filter(
      (a) =>
        a.action === 'staff_recovery_code_used' && a.createdAt.getTime() > Date.now() - 7 * DAY,
    );
    const decisions = [
      ...(await Promise.all(
        recoveries.map(async (r) => ({
          kind: 'recovery',
          level: 'eleve' as const,
          title: 'Changement de téléphone demandé',
          detail: `${await userName(r.userId)} · ${r.reason}`,
          at: r.createdAt.toISOString(),
          id: r.id,
        })),
      )),
      ...(await Promise.all(
        recoveryUsed.slice(0, 10).map(async (a) => ({
          kind: 'recovery_code',
          level: 'eleve' as const,
          title: 'Code de secours utilisé',
          detail: `${await userName(a.adminId)} · ${String(parse(a)['remaining'] ?? '?')} code(s) restant(s)`,
          at: a.createdAt.toISOString(),
          id: a.id,
        })),
      )),
      ...(await Promise.all(
        newDevice.slice(0, 10).map(async (a) => ({
          kind: 'login',
          level: 'moyen' as const,
          title: 'Nouvelle session administrateur',
          detail: `${await userName(a.adminId)} · ${String(parse(a)['device'] ?? 'appareil inconnu')}`,
          at: a.createdAt.toISOString(),
          id: a.id,
        })),
      )),
    ];
    return {
      kpis: {
        protectedPct: staff.length ? Math.round((twoFactor / staff.length) * 1000) / 10 : null,
        twoFactor,
        staff: staff.length,
        recoveries: recoveries.length,
        loginAlerts: newDevice.length,
      },
      decisions,
      policies: [
        {
          title: 'Authentification',
          text: 'Email + mot de passe (12 caractères minimum) puis code de l’application d’authentification à chaque connexion',
          active: true,
        },
        {
          title: 'Codes de secours',
          text: '10 codes à usage unique remis à l’activation ; chaque utilisation est signalée',
          active: true,
        },
        { title: 'Retraits', text: 'Deux approbateurs distincts au-delà du seuil', active: true },
        {
          title: 'Blocage défensif',
          text: '5 essais de mot de passe ou de code, puis blocage de 15 minutes',
          active: true,
        },
      ],
    };
  });

  app.get(
    '/audit',
    {
      preHandler: g('security.view'),
      schema: {
        querystring: z.object({
          action: z.string().max(60).optional(),
          actor: z.string().optional(),
          page: z.coerce.number().int().min(1).default(1),
        }),
      },
    },
    async (req) => {
      const all = (await opts.admin.listRecentAudit(5000))
        .filter((a) => !req.query.action || a.action.startsWith(req.query.action))
        .filter((a) => !req.query.actor || a.adminId === req.query.actor);
      const size = 50;
      const page = all.slice((req.query.page - 1) * size, req.query.page * size);
      const names = new Map<string, string>();
      for (const a of page)
        for (const id of [a.adminId, a.targetUserId])
          if (id && !names.has(id)) names.set(id, await userName(id));
      return {
        items: page.map((a) => ({
          id: a.id,
          at: a.createdAt.toISOString(),
          action: a.action,
          actor: names.get(a.adminId) ?? '—',
          target: a.targetUserId ? (names.get(a.targetUserId) ?? '—') : null,
          details: parse(a),
        })),
        total: all.length,
        page: req.query.page,
        pageSize: size,
      };
    },
  );

  // ======================================================================
  // API-WEB-013 · Rapports (A15)
  // ======================================================================
  const REPORTS = {
    operationnel: {
      title: 'Synthèse opérationnelle',
      period: "Aujourd'hui",
      text: 'Suivi des volumes, commandes et exceptions',
    },
    paiements: {
      title: 'Rapport des paiements',
      period: '7 derniers jours',
      text: 'Statut des décaissements et contrôles',
    },
    kiosques: {
      title: 'Rapport réseau kiosques',
      period: '30 derniers jours',
      text: 'Ventes, disponibilité et alertes terrain',
    },
    conformite: {
      title: 'Journal de conformité',
      period: '30 derniers jours',
      text: 'Traçabilité des décisions KYC',
    },
  } as const;
  app.get('/reports', { preHandler: g('reports.view') }, async () => ({
    items: Object.entries(REPORTS).map(([type, r]) => ({ type, ...r })),
  }));

  app.get(
    '/reports/:type',
    {
      preHandler: g('reports.view'),
      schema: {
        params: z.object({ type: z.enum(['operationnel', 'paiements', 'kiosques', 'conformite']) }),
      },
    },
    async (req) => {
      const type = req.params.type;
      const meta = REPORTS[type];
      const now = Date.now();
      const fcfa = (n: number) => `${n.toLocaleString('fr-FR')} FCFA`;
      if (type === 'operationnel') {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        const orders = (await opts.orders.listAll({ unlimited: true })).filter(
          (o) => o.createdAt >= start,
        );
        const statuses = [...new Set(orders.map((o) => o.status))];
        return {
          ...meta,
          summary: [
            { label: 'Commandes', value: String(orders.length) },
            {
              label: 'Montant',
              value: fcfa(
                orders.filter((o) => o.status !== 'cancelled').reduce((n, o) => n + o.totalFcfa, 0),
              ),
            },
            {
              label: 'Annulées',
              value: String(orders.filter((o) => o.status === 'cancelled').length),
            },
          ],
          columns: ['Statut', 'Commandes', 'Montant'],
          rows: statuses.map((s) => {
            const l = orders.filter((o) => o.status === s);
            return [s, String(l.length), fcfa(l.reduce((n, o) => n + o.totalFcfa, 0))];
          }),
        };
      }
      if (type === 'paiements') {
        const list = (await opts.withdrawals.listAll()).filter(
          (w) => w.createdAt.getTime() > now - 7 * DAY,
        );
        return {
          ...meta,
          summary: [
            { label: 'Demandes', value: String(list.length) },
            {
              label: 'Décaissé',
              value: fcfa(
                list.filter((w) => w.status === 'done').reduce((n, w) => n + w.amountFcfa, 0),
              ),
            },
            {
              label: 'Double approbation',
              value: String(list.filter((w) => w.firstApprovedBy).length),
            },
          ],
          columns: ['Référence', 'Bénéficiaire', 'Montant', 'Statut', 'Approuvé par'],
          rows: await Promise.all(
            list.map(async (w) => [
              `PAY-${w.createdAt.getFullYear()}-${String(w.number ?? 0).padStart(4, '0')}`,
              await userName(w.userId),
              fcfa(w.amountFcfa),
              w.status,
              w.approvedBy ? await userName(w.approvedBy) : '—',
            ]),
          ),
        };
      }
      if (type === 'kiosques') {
        const from = new Date(now - 30 * DAY);
        const to = new Date();
        const list = await opts.network.list();
        const rows = [];
        for (const k of list) {
          const sales = await opts.kiosk.listSales(k.id, from, to);
          const stock = await opts.kiosk.listStock(k.id);
          const low = stock.filter(
            (l) => l.capacityKg > 0 && l.stockKg < l.capacityKg * 0.2,
          ).length;
          rows.push([
            k.name,
            k.region ?? '—',
            k.networkStatus,
            fcfa(sales.reduce((n, s) => n + s.totalFcfa, 0)),
            String(low),
          ]);
        }
        return {
          ...meta,
          summary: [
            {
              label: 'Kiosques actifs',
              value: String(list.filter((k) => k.networkStatus === 'actif').length),
            },
            {
              label: 'Sous surveillance',
              value: String(list.filter((k) => k.networkStatus === 'sous_surveillance').length),
            },
          ],
          columns: ['Kiosque', 'Région', 'État', 'Ventes comptoir', 'Produits sous seuil'],
          rows,
        };
      }
      const decisions = (await opts.admin.listRecentAudit(5000)).filter(
        (a) => a.action.startsWith('kyc_') && a.createdAt.getTime() > now - 30 * DAY,
      );
      const LABEL: Record<string, string> = {
        kyc_approved: 'Validé',
        kyc_first_approval: 'Première validation',
        kyc_rejected: 'Refusé',
        kyc_info_requested: 'Complément demandé',
      };
      return {
        ...meta,
        summary: [
          { label: 'Décisions', value: String(decisions.length) },
          {
            label: 'Validés',
            value: String(decisions.filter((d) => d.action === 'kyc_approved').length),
          },
          {
            label: 'Refusés',
            value: String(decisions.filter((d) => d.action === 'kyc_rejected').length),
          },
        ],
        columns: ['Date', 'Dossier', 'Décision', 'Par'],
        rows: await Promise.all(
          decisions.map(async (d) => [
            d.createdAt.toISOString().slice(0, 16).replace('T', ' '),
            await userName(d.targetUserId),
            LABEL[d.action] ?? d.action,
            await userName(d.adminId),
          ]),
        ),
      };
    },
  );
};
