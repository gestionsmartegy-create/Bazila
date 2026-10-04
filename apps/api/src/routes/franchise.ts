import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { accessGuard, getAuth } from '../auth/guards.js';
import type { FranchiseRepo } from '../franchise/repo.js';
import type { Notifier } from '../notifications/repo.js';
import type { ObjectStorage } from '../storage/s3.js';
import type { KycDocument, UsersRepo } from '../users/repo.js';

export interface FranchiseRoutesOptions {
  franchise: FranchiseRepo;
  users: UsersRepo;
  storage: ObjectStorage | null;
  notify: Notifier;
  jwtSecret: string;
}

export const KIOSK_LABEL_STEPS = [
  'kiosk_photo',
  'identity',
  'display_photo',
  'agent_visit',
  'final',
] as const;
export type KioskLabelStep = (typeof KIOSK_LABEL_STEPS)[number];

/** US-FRA-006 · Critères du label kiosque : pièces (réutilisent le KYC), visite d'agent, validation finale. */
export function kioskLabel(input: {
  docs: KycDocument[];
  kycApproved: boolean;
  certified: boolean;
  visits: { status: string; slot: string; createdAt: Date }[];
}) {
  const has = (t: KycDocument['type']) => input.docs.some((d) => d.type === t);
  const visitDone = input.visits.some((v) => v.status === 'done');
  const steps: { key: KioskLabelStep; done: boolean; pending?: boolean }[] = [
    { key: 'kiosk_photo', done: has('farm') },
    { key: 'identity', done: input.kycApproved || (has('cni_front') && has('cni_back')) },
    { key: 'display_photo', done: has('display') },
    {
      key: 'agent_visit',
      done: visitDone || input.certified,
      pending: input.visits.some((v) => v.status === 'pending'),
    },
    { key: 'final', done: input.certified },
  ];
  if (input.certified) for (const s of steps) s.done = true;
  const done = steps.filter((s) => s.done).length;
  return {
    certified: input.certified,
    steps,
    done,
    total: steps.length,
    progressPct: Math.round((done / steps.length) * 100),
  };
}

export const franchiseRoutes: FastifyPluginAsyncZod<FranchiseRoutesOptions> = async (app, opts) => {
  const guard = accessGuard(opts.jwtSecret);
  const requireFranchise = async (req: Parameters<typeof getAuth>[0]) => {
    const u = await opts.users.findById(getAuth(req).userId);
    return u?.roles.includes('franchise') ? u : null;
  };
  const kioskDto = (k: NonNullable<Awaited<ReturnType<FranchiseRepo['kioskOf']>>>) => ({
    id: k.id,
    name: k.name,
    address: k.address,
    commune: k.commune,
    region: k.region,
    openingHours: k.openingHours,
    phone: k.phone,
  });
  const labelFor = async (userId: string, kycApproved: boolean, certified: boolean) => {
    const [docs, visits] = await Promise.all([
      opts.users.listKycDocuments(userId),
      opts.franchise.listVisitRequests(userId),
    ]);
    const label = kioskLabel({ docs, kycApproved, certified, visits });
    const open = visits.find((v) => v.status === 'pending') ?? null;
    return {
      ...label,
      photos: {
        kiosk: docs.find((d) => d.type === 'farm')?.id ?? null,
        display: docs.find((d) => d.type === 'display')?.id ?? null,
      },
      visitRequest: open
        ? { id: open.id, slot: open.slot, createdAt: open.createdAt.toISOString() }
        : null,
      lastVisit: visits.find((v) => v.status === 'done')?.decidedAt?.toISOString() ?? null,
    };
  };

  // ---- US-FRA-001 (socle) · Mon kiosque
  app.get('/me/franchise/kiosk', { preHandler: guard }, async (req, reply) => {
    const u = await requireFranchise(req);
    if (!u) return reply.code(403).send({ error: 'franchise_only' });
    const k = await opts.franchise.kioskOf(u.id);
    return {
      kiosk: k ? kioskDto(k) : null,
      salesTodayFcfa: 0,
      ordersToday: 0,
      pendingPickups: [],
      stockAlerts: [],
    };
  });

  // ---- US-FRA-006 · Label kiosque
  app.get('/me/franchise/label', { preHandler: guard }, async (req, reply) => {
    const u = await requireFranchise(req);
    if (!u) return reply.code(403).send({ error: 'franchise_only' });
    return labelFor(u.id, u.kycStatus === 'approved', u.isCertified);
  });
  // Photos du kiosque et de l'étalage (stockées avec les pièces KYC, mais hors verrou KYC : ce ne sont pas des pièces d'identité)
  app.post('/me/franchise/label/photos', { preHandler: guard }, async (req, reply) => {
    const u = await requireFranchise(req);
    if (!u) return reply.code(403).send({ error: 'franchise_only' });
    if (!opts.storage) return reply.code(503).send({ error: 'storage_unavailable' });
    const parts = req.parts();
    let kind: 'kiosk' | 'display' | null = null;
    let file: { buffer: Buffer; mimetype: string } | null = null;
    for await (const part of parts) {
      if (
        part.type === 'field' &&
        part.fieldname === 'type' &&
        (part.value === 'kiosk' || part.value === 'display')
      )
        kind = part.value;
      if (part.type === 'file') file = { buffer: await part.toBuffer(), mimetype: part.mimetype };
    }
    if (!kind || !file) return reply.code(400).send({ error: 'missing_fields' });
    if (!/^image\/(jpeg|png|webp|heic)$/.test(file.mimetype))
      return reply.code(415).send({ error: 'unsupported_type' });
    if (file.buffer.length > 8 * 1024 * 1024) return reply.code(413).send({ error: 'too_large' });
    const type = kind === 'kiosk' ? 'farm' : 'display';
    const key = `kyc/${u.id}/${type}`;
    await opts.storage.put(key, file.buffer, file.mimetype);
    await opts.users.addKycDocument({
      userId: u.id,
      type,
      objectKey: key,
      contentType: file.mimetype,
    });
    return reply.code(201).send(await labelFor(u.id, u.kycStatus === 'approved', u.isCertified));
  });
  app.post(
    '/me/franchise/visit-request',
    { preHandler: guard, schema: { body: z.object({ slot: z.string().trim().min(3).max(80) }) } },
    async (req, reply) => {
      const u = await requireFranchise(req);
      if (!u) return reply.code(403).send({ error: 'franchise_only' });
      const open = (await opts.franchise.listVisitRequests(u.id)).find(
        (v) => v.status === 'pending',
      );
      if (open)
        return reply
          .code(409)
          .send({ error: 'already_pending', request: { id: open.id, slot: open.slot } });
      const v = await opts.franchise.createVisitRequest(u.id, req.body.slot);
      await opts.notify({
        userId: u.id,
        type: 'label',
        title: 'Visite demandée',
        body: `Votre demande de visite d'un agent BAZILA (${v.slot}) est enregistrée. Un agent vous contactera pour confirmer.`,
        link: '/franchise/label',
      });
      return reply.code(201).send(await labelFor(u.id, u.kycStatus === 'approved', u.isCertified));
    },
  );
  app.delete('/me/franchise/visit-request', { preHandler: guard }, async (req, reply) => {
    const u = await requireFranchise(req);
    if (!u) return reply.code(403).send({ error: 'franchise_only' });
    const open = (await opts.franchise.listVisitRequests(u.id)).find((v) => v.status === 'pending');
    if (!open) return reply.code(404).send({ error: 'not_found' });
    await opts.franchise.setVisitStatus(open.id, 'cancelled');
    return labelFor(u.id, u.kycStatus === 'approved', u.isCertified);
  });
};
