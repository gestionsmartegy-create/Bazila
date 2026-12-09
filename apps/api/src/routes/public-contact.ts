import { SenegalMobile, toE164Senegal } from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { SupportRepo } from '../support/repo.js';
import type { UsersRepo } from '../users/repo.js';

/**
 * Formulaires publics du site vitrine (bazila.sn) : assistance et demande de suppression de compte.
 * Chaque envoi devient un ticket de support traité depuis l'administration ; aucune donnée n'est
 * renvoyée au visiteur, hormis la référence du ticket.
 */
const Phone = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() ? toE164Senegal(v) : undefined),
  SenegalMobile.optional(),
);
const Email = z.string().trim().toLowerCase().email().max(254);

export const SITE_TAG = '[Site bazila.sn]';

export const publicContactRoutes: FastifyPluginAsyncZod<{
  support: SupportRepo;
  users: UsersRepo;
}> = async (app, opts) => {
  app.post(
    '/contact',
    {
      config: { rateLimit: { max: 5, timeWindow: '15 minutes' } },
      schema: {
        body: z.discriminatedUnion('kind', [
          z.object({
            kind: z.literal('support'),
            email: Email,
            phone: Phone,
            message: z.string().trim().min(10).max(2000),
            website: z.string().max(200).optional(),
          }),
          z.object({
            kind: z.literal('deletion'),
            email: Email,
            phone: z.preprocess(
              (v) => (typeof v === 'string' ? toE164Senegal(v) : v),
              SenegalMobile,
            ),
            confirm: z.literal(true),
            website: z.string().max(200).optional(),
          }),
        ]),
        response: { 201: z.object({ reference: z.string() }) },
      },
    },
    async (req, reply) => {
      const b = req.body;
      // Champ piège invisible : un robot le remplit, un visiteur jamais. Réponse identique, rien d'enregistré.
      if (b.website) return reply.code(201).send({ reference: 'SUP-0' });

      const user = b.phone ? await opts.users.findByPhone(b.phone) : null;
      const request =
        b.kind === 'deletion'
          ? `${SITE_TAG} Demande de suppression du compte. E-mail de contact : ${b.email}. ` +
            `Vérifier l'identité par téléphone avant de lancer la suppression.`
          : `${SITE_TAG} Demande d'assistance. E-mail : ${b.email}.\n\n${b.message}`;
      const t = await opts.support.createTicket({
        userId: user?.id ?? null,
        contactPhone: user ? null : (b.phone ?? null),
        request,
        control: b.kind === 'deletion' ? 'identite' : 'info',
        priority: b.kind === 'deletion' ? 'haute' : 'normale',
        createdBy: null,
      });
      req.log.info({ ticket: `SUP-${t.number}`, kind: b.kind }, 'public contact');
      return reply.code(201).send({ reference: `SUP-${t.number}` });
    },
  );
};
