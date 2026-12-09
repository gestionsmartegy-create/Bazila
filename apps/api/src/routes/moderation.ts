import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { accessGuard, getAuth } from '../auth/guards.js';
import type { CatalogRepo } from '../catalog/repo.js';
import type { BlocksRepo } from '../moderation/repo.js';
import type { SupportRepo } from '../support/repo.js';
import type { UsersRepo } from '../users/repo.js';

/**
 * Règle App Store 1.2 (contenu publié par les utilisateurs) : signaler une annonce ou un producteur,
 * bloquer un utilisateur. Un signalement devient un ticket de support prioritaire, traité sous 24 h
 * depuis l'administration (retrait de l'annonce, suspension du compte).
 */
export const REPORT_REASONS = {
  inappropriate: 'Contenu choquant ou inapproprié',
  scam: 'Arnaque ou fraude',
  misleading: 'Annonce trompeuse (produit, prix, photo)',
  prohibited: 'Produit interdit ou dangereux',
  harassment: 'Harcèlement ou comportement abusif',
  other: 'Autre',
} as const;
type Reason = keyof typeof REPORT_REASONS;

export const moderationRoutes: FastifyPluginAsyncZod<{
  support: SupportRepo;
  users: UsersRepo;
  catalog: CatalogRepo;
  blocks: BlocksRepo;
  jwtSecret: string;
}> = async (app, opts) => {
  const guard = accessGuard(opts.jwtSecret);
  const fullName = (u: { firstName: string | null; lastName: string | null } | null) =>
    [u?.firstName, u?.lastName].filter(Boolean).join(' ') || 'Utilisateur';

  app.post(
    '/reports',
    {
      preHandler: guard,
      config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
      schema: {
        body: z.object({
          target: z.enum(['product', 'user']),
          id: z.string().min(1).max(64),
          reason: z.enum(Object.keys(REPORT_REASONS) as [Reason, ...Reason[]]),
          details: z.string().trim().max(500).optional(),
        }),
        response: {
          201: z.object({ reference: z.string() }),
          404: z.object({ error: z.literal('not_found') }),
          409: z.object({ error: z.literal('self') }),
        },
      },
    },
    async (req, reply) => {
      const me = getAuth(req).userId;
      const b = req.body;
      let subjectId: string;
      let what: string;
      if (b.target === 'product') {
        const p = await opts.catalog.findById(b.id);
        if (!p) return reply.code(404).send({ error: 'not_found' });
        subjectId = p.producer.id;
        what = `l'annonce « ${p.name} » (produit ${p.id}) de ${fullName(p.producer)}`;
      } else {
        const u = await opts.users.findById(b.id);
        if (!u) return reply.code(404).send({ error: 'not_found' });
        subjectId = u.id;
        what = `le compte de ${fullName(u)}`;
      }
      if (subjectId === me) return reply.code(409).send({ error: 'self' });
      const reporter = await opts.users.findById(me);
      const t = await opts.support.createTicket({
        userId: subjectId,
        contactPhone: null,
        request:
          `[Signalement] ${REPORT_REASONS[b.reason]} : ${what}. ` +
          `Signalé par ${fullName(reporter)} (${reporter?.phone ?? me}). À traiter sous 24 h.` +
          (b.details ? `\n\n${b.details}` : ''),
        control: 'info',
        priority: 'haute',
        createdBy: null,
      });
      req.log.info({ ticket: `SUP-${t.number}`, target: b.target }, 'content report');
      return reply.code(201).send({ reference: `SUP-${t.number}` });
    },
  );

  app.get('/me/blocks', { preHandler: guard }, async (req) => {
    const rows = await opts.blocks.list(getAuth(req).userId);
    const items = await Promise.all(
      rows.map(async (r) => ({
        userId: r.blockedId,
        name: fullName(await opts.users.findById(r.blockedId)),
        blockedAt: r.createdAt.toISOString(),
      })),
    );
    return { items };
  });

  app.put(
    '/me/blocks/:userId',
    { preHandler: guard, schema: { params: z.object({ userId: z.string().min(1).max(64) }) } },
    async (req, reply) => {
      const me = getAuth(req).userId;
      if (req.params.userId === me) return reply.code(409).send({ error: 'self' });
      if (!(await opts.users.findById(req.params.userId)))
        return reply.code(404).send({ error: 'not_found' });
      await opts.blocks.block(me, req.params.userId);
      return reply.code(204).send();
    },
  );

  app.delete(
    '/me/blocks/:userId',
    { preHandler: guard, schema: { params: z.object({ userId: z.string().min(1).max(64) }) } },
    async (req, reply) => {
      await opts.blocks.unblock(getAuth(req).userId, req.params.userId);
      return reply.code(204).send();
    },
  );
};
