import { permissionsFor, staffRoleOf } from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { staffGuard } from '../auth/staff-guard.js';
import { accessGuard, getAuth } from '../auth/guards.js';
import type { DisputeRecord, DisputesRepo } from '../disputes/repo.js';
import type { Notifier } from '../notifications/repo.js';
import type { OrdersRepo } from '../orders/repo.js';
import type { AdminRepo } from '../admin/repo.js';
import type { UsersRepo } from '../users/repo.js';

export interface DisputesRoutesOptions {
  disputes: DisputesRepo;
  orders: OrdersRepo;
  users: UsersRepo;
  admin: AdminRepo;
  notify: Notifier;
  jwtSecret: string;
}
export const DISPUTE_TYPE_LABEL = {
  quality: 'Qualité non conforme',
  quantity: 'Quantité incorrecte',
  payment: 'Paiement non reçu',
  other: 'Autre',
} as const;
const URGENT_FCFA = 100_000;
const URGENT_MS = 48 * 3600_000;
const DISPUTABLE = ['in_transit', 'ready_for_pickup', 'delivered', 'picked_up', 'disputed'];

/** US-ADM-004 · Litiges : ouverture par l'acheteur depuis la commande, traitement par l'Admin (remboursement / médiation). */
export const disputesRoutes: FastifyPluginAsyncZod<DisputesRoutesOptions> = async (app, opts) => {
  const guard = accessGuard(opts.jwtSecret);
  const admin = staffGuard(opts.jwtSecret, opts.users, 'disputes.manage');
  const nameOf = async (id: string | null) => {
    if (!id) return '—';
    const u = await opts.users.findById(id);
    return [u?.firstName, u?.lastName].filter(Boolean).join(' ') || u?.phone || '—';
  };
  const isUrgent = (d: DisputeRecord, total: number) =>
    d.status !== 'resolved' &&
    (total > URGENT_FCFA || Date.now() - d.createdAt.getTime() > URGENT_MS);
  const dto = async (d: DisputeRecord) => {
    const o = await opts.orders.findById(d.orderId);
    const items = o ? await opts.orders.listItems(o.id) : [];
    const first = items[0];
    return {
      id: d.id,
      reference: `LIT-${String(d.number).padStart(3, '0')}`,
      type: d.type,
      typeLabel: DISPUTE_TYPE_LABEL[d.type],
      description: d.description,
      status: d.status,
      resolution: d.resolution,
      refundFcfa: d.refundFcfa,
      adminNote: d.adminNote,
      urgent: isUrgent(d, o?.totalFcfa ?? 0),
      order: o
        ? {
            id: o.id,
            reference: o.reference,
            totalFcfa: o.totalFcfa,
            status: o.status,
            mode: o.mode,
            product: first ? `${first.productName} · ${first.qtyKg} kg` : '',
            itemCount: o.itemCount,
          }
        : null,
      buyer: { id: d.openedBy, name: await nameOf(d.openedBy) },
      producer: { id: d.producerId, name: await nameOf(d.producerId) },
      // API-WEB-008 : suivi par l'équipe
      assignee: d.assignedTo ? { id: d.assignedTo, name: await nameOf(d.assignedTo) } : null,
      firstResponseAt: d.firstResponseAt?.toISOString() ?? null,
      createdAt: d.createdAt.toISOString(),
      resolvedAt: d.resolvedAt?.toISOString() ?? null,
    };
  };
  /** Première réponse de l'équipe : posée une seule fois (médiation, complément ou résolution). */
  const firstResponse = (d: DisputeRecord) => d.firstResponseAt ?? new Date();

  // ---- Acheteur
  app.get(
    '/me/orders/:id/dispute',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const o = await opts.orders.findById(req.params.id);
      if (!o || o.buyerId !== getAuth(req).userId)
        return reply.code(404).send({ error: 'not_found' });
      const d = await opts.disputes.findByOrder(o.id);
      return {
        dispute: d ? await dto(d) : null,
        canOpen: DISPUTABLE.includes(o.status) && (!d || d.status === 'resolved'),
      };
    },
  );
  app.post(
    '/me/orders/:id/dispute',
    {
      preHandler: guard,
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({
          type: z.enum(['quality', 'quantity', 'payment', 'other']),
          description: z.string().trim().min(10).max(600),
        }),
      },
    },
    async (req, reply) => {
      const o = await opts.orders.findById(req.params.id);
      if (!o || o.buyerId !== getAuth(req).userId)
        return reply.code(404).send({ error: 'not_found' });
      if (!DISPUTABLE.includes(o.status)) return reply.code(409).send({ error: 'not_disputable' });
      const existing = await opts.disputes.findByOrder(o.id);
      if (existing && existing.status !== 'resolved')
        return reply.code(409).send({ error: 'already_open' });
      const items = await opts.orders.listItems(o.id);
      const d = await opts.disputes.create({
        orderId: o.id,
        openedBy: o.buyerId,
        producerId: items[0]?.producerId ?? null,
        type: req.body.type,
        description: req.body.description,
      });
      // les fonds de la commande sont gelés : statut « litige » jusqu'à résolution
      await opts.orders.update(o.id, { status: 'disputed' });
      await opts.orders.addEvent({
        orderId: o.id,
        status: 'disputed',
        note: DISPUTE_TYPE_LABEL[req.body.type],
        byUserId: o.buyerId,
      });
      if (items[0])
        await opts.notify({
          userId: items[0].producerId,
          type: 'system',
          title: 'Litige ouvert',
          body: `${await nameOf(o.buyerId)} a signalé un problème sur la commande ${o.reference} (${DISPUTE_TYPE_LABEL[req.body.type]}). Les fonds sont gelés le temps de l'examen par BAZILA.`,
          link: `/producer/orders/${o.id}`,
        });
      return reply.code(201).send(await dto(d));
    },
  );

  // ---- Admin
  app.get(
    '/admin/disputes',
    {
      preHandler: admin,
      schema: {
        querystring: z.object({
          status: z.enum(['open', 'in_progress', 'resolved', 'all']).default('open'),
        }),
      },
    },
    async (req) => {
      const list = await opts.disputes.list(
        req.query.status === 'all' ? undefined : req.query.status,
      );
      const items = await Promise.all(list.map(dto));
      items.sort(
        (a, b) => Number(b.urgent) - Number(a.urgent) || a.createdAt.localeCompare(b.createdAt),
      );
      const all = await opts.disputes.list();
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const resolvedToday = all.filter((d) => d.resolvedAt && d.resolvedAt >= today);
      return {
        items,
        counts: {
          open: all.filter((d) => d.status === 'open').length,
          in_progress: all.filter((d) => d.status === 'in_progress').length,
          resolved: all.filter((d) => d.status === 'resolved').length,
        },
        stats: {
          resolvedToday: resolvedToday.length,
          avgResolutionMinutes: resolvedToday.length
            ? Math.round(
                resolvedToday.reduce(
                  (n, d) => n + (d.resolvedAt!.getTime() - d.createdAt.getTime()),
                  0,
                ) /
                  resolvedToday.length /
                  60_000,
              )
            : null,
        },
      };
    },
  );
  app.post(
    '/admin/disputes/:id/mediate',
    {
      preHandler: admin,
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({ note: z.string().trim().min(5).max(600) }),
      },
    },
    async (req, reply) => {
      const d = await opts.disputes.findById(req.params.id);
      if (!d) return reply.code(404).send({ error: 'not_found' });
      if (d.status === 'resolved') return reply.code(409).send({ error: 'resolved' });
      const updated = (await opts.disputes.update(d.id, {
        status: 'in_progress',
        adminNote: req.body.note,
        firstResponseAt: firstResponse(d),
      }))!;
      await opts.admin.log({
        adminId: getAuth(req).userId,
        action: 'dispute_mediation',
        targetUserId: d.openedBy,
        details: JSON.stringify({ dispute: d.id, note: req.body.note }),
      });
      const o = await opts.orders.findById(d.orderId);
      for (const uid of [d.openedBy, d.producerId])
        if (uid)
          await opts.notify({
            userId: uid,
            type: 'system',
            title: `Médiation BAZILA · ${o?.reference ?? ''}`,
            body: req.body.note,
            link: uid === d.openedBy ? `/orders/${d.orderId}` : `/producer/orders/${d.orderId}`,
          });
      return dto(updated);
    },
  );
  /** Membres de l'équipe qui peuvent suivre un litige (permission disputes.manage). */
  const canHandle = async (u: { id: string; roles: string[] }) =>
    permissionsFor(u.roles, await opts.users.listGrants(u.id)).includes('disputes.manage');
  app.get('/admin/disputes/assignees', { preHandler: admin }, async () => {
    const staff = (await opts.users.listAll()).filter((u) => staffRoleOf(u.roles));
    const items = [];
    for (const u of staff)
      if (await canHandle(u))
        items.push({
          id: u.id,
          name: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.phone,
          role: staffRoleOf(u.roles)!,
        });
    return { items: items.sort((a, b) => a.name.localeCompare(b.name)) };
  });
  // ---- API-WEB-008 · Assigner un dossier à un membre de l'équipe (par défaut : soi-même)
  app.post(
    '/admin/disputes/:id/assign',
    {
      preHandler: admin,
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({ userId: z.string().nullable().optional() }),
      },
    },
    async (req, reply) => {
      const d = await opts.disputes.findById(req.params.id);
      if (!d) return reply.code(404).send({ error: 'not_found' });
      const to = req.body.userId === undefined ? getAuth(req).userId : req.body.userId;
      if (to) {
        const u = await opts.users.findById(to);
        if (!u || !(await canHandle(u))) return reply.code(400).send({ error: 'not_staff' });
      }
      const updated = (await opts.disputes.update(d.id, { assignedTo: to ?? null }))!;
      await opts.admin.log({
        adminId: getAuth(req).userId,
        action: 'dispute_assigned',
        targetUserId: d.openedBy,
        details: JSON.stringify({ dispute: d.id, assignedTo: to ?? null }),
      });
      return dto(updated);
    },
  );
  // ---- API-WEB-008 · Demander un complément à l'acheteur, au producteur ou aux deux
  app.post(
    '/admin/disputes/:id/request-info',
    {
      preHandler: admin,
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({
          to: z.enum(['buyer', 'producer', 'both']).default('buyer'),
          message: z.string().trim().min(5).max(600),
        }),
      },
    },
    async (req, reply) => {
      const d = await opts.disputes.findById(req.params.id);
      if (!d) return reply.code(404).send({ error: 'not_found' });
      if (d.status === 'resolved') return reply.code(409).send({ error: 'resolved' });
      const updated = (await opts.disputes.update(d.id, {
        status: 'in_progress',
        firstResponseAt: firstResponse(d),
      }))!;
      await opts.admin.log({
        adminId: getAuth(req).userId,
        action: 'dispute_info_requested',
        targetUserId: d.openedBy,
        details: JSON.stringify({ dispute: d.id, to: req.body.to, message: req.body.message }),
      });
      const o = await opts.orders.findById(d.orderId);
      const targets =
        req.body.to === 'both'
          ? [d.openedBy, d.producerId]
          : req.body.to === 'buyer'
            ? [d.openedBy]
            : [d.producerId];
      for (const uid of targets)
        if (uid)
          await opts.notify({
            userId: uid,
            type: 'system',
            title: `Litige ${o?.reference ?? ''} : complément demandé`,
            body: req.body.message,
            link: uid === d.openedBy ? `/orders/${d.orderId}` : `/producer/orders/${d.orderId}`,
          });
      return dto(updated);
    },
  );
  app.post(
    '/admin/disputes/:id/resolve',
    {
      preHandler: admin,
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({
          resolution: z.enum(['refund_full', 'refund_partial', 'rejected']),
          refundFcfa: z.number().int().nonnegative().optional(),
          note: z.string().trim().max(600).optional(),
        }),
      },
    },
    async (req, reply) => {
      const d = await opts.disputes.findById(req.params.id);
      if (!d) return reply.code(404).send({ error: 'not_found' });
      if (d.status === 'resolved') return reply.code(409).send({ error: 'resolved' });
      const o = await opts.orders.findById(d.orderId);
      const total = o?.totalFcfa ?? 0;
      const refund =
        req.body.resolution === 'refund_full'
          ? total
          : req.body.resolution === 'refund_partial'
            ? Math.min(total, req.body.refundFcfa ?? 0)
            : 0;
      if (req.body.resolution === 'refund_partial' && refund <= 0)
        return reply.code(400).send({ error: 'refund_required' });
      const updated = (await opts.disputes.update(d.id, {
        status: 'resolved',
        resolution: req.body.resolution,
        refundFcfa: refund,
        adminNote: req.body.note ?? d.adminNote,
        resolvedAt: new Date(),
        firstResponseAt: firstResponse(d),
      }))!;
      if (o) {
        const back = o.mode === 'pickup' ? 'picked_up' : 'delivered';
        await opts.orders.update(o.id, { status: back });
        await opts.orders.addEvent({
          orderId: o.id,
          status: back,
          note: `Litige résolu : ${req.body.resolution === 'rejected' ? 'aucun remboursement' : `remboursement ${refund.toLocaleString('fr-FR')} FCFA`}`,
          byUserId: getAuth(req).userId,
        });
      }
      await opts.admin.log({
        adminId: getAuth(req).userId,
        action: 'dispute_resolved',
        targetUserId: d.openedBy,
        details: JSON.stringify({
          dispute: d.id,
          resolution: req.body.resolution,
          refundFcfa: refund,
        }),
      });
      const msg =
        req.body.resolution === 'rejected'
          ? `Après examen, le litige sur la commande ${o?.reference ?? ''} est clos sans remboursement.${req.body.note ? ` ${req.body.note}` : ''}`
          : `Litige sur la commande ${o?.reference ?? ''} résolu : remboursement de ${refund.toLocaleString('fr-FR')} FCFA à l'acheteur.${req.body.note ? ` ${req.body.note}` : ''}`;
      for (const uid of [d.openedBy, d.producerId])
        if (uid)
          await opts.notify({
            userId: uid,
            type: 'payment',
            title: 'Litige résolu',
            body: msg,
            link: uid === d.openedBy ? `/orders/${d.orderId}` : '/producer/revenue',
          });
      return dto(updated);
    },
  );
};
