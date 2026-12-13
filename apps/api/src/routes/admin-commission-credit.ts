import { COMMISSION_CREDIT_MAX_TOPUP_FCFA } from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AdminRepo } from '../admin/repo.js';
import { getStaff, staffGuard } from '../auth/staff-guard.js';
import type { CommissionCreditRepo } from '../orders/credit-repo.js';
import type { OrderService } from '../orders/service.js';
import type { UserRecord, UsersRepo } from '../users/repo.js';

export interface AdminCommissionCreditRoutesOptions {
  credit: CommissionCreditRepo;
  users: UsersRepo;
  admin: AdminRepo;
  service: OrderService;
  jwtSecret: string;
}

const nameOf = (u: UserRecord | null | undefined) =>
  u ? [u.firstName, u.lastName].filter(Boolean).join(' ') || u.phone : '—';

/**
 * Crédit commission prépayé des producteurs (administration web) : soldes, historique et
 * ajustement manuel avec motif obligatoire, inscrit au journal d'audit.
 */
export const adminCommissionCreditRoutes: FastifyPluginAsyncZod<
  AdminCommissionCreditRoutesOptions
> = async (app, opts) => {
  const g = staffGuard(opts.jwtSecret, opts.users, 'payouts.view');
  const gAdjust = staffGuard(opts.jwtSecret, opts.users, 'payouts.approve');

  app.get('/commission-credit', { preHandler: g }, async () => {
    const balances = await opts.credit.balances();
    const items = await Promise.all(
      balances.map(async (b) => {
        const u = await opts.users.findById(b.producerId);
        return {
          producerId: b.producerId,
          name: nameOf(u),
          phone: u?.phone ?? null,
          balanceFcfa: b.balanceFcfa,
          lastAt: b.lastAt.toISOString(),
        };
      }),
    );
    return {
      items,
      totalFcfa: balances.reduce((n, b) => n + b.balanceFcfa, 0),
    };
  });

  app.get(
    '/commission-credit/:producerId',
    { preHandler: g, schema: { params: z.object({ producerId: z.string() }) } },
    async (req, reply) => {
      const u = await opts.users.findById(req.params.producerId);
      if (!u || !u.roles.includes('producteur'))
        return reply.code(404).send({ error: 'not_found' });
      const [balance, entries, topups] = await Promise.all([
        opts.credit.balance(u.id),
        opts.credit.listEntries(u.id, 200),
        opts.credit.listTopups(u.id),
      ]);
      const staff = new Map<string, string>();
      for (const id of new Set(entries.map((e) => e.byUserId).filter((x): x is string => !!x)))
        staff.set(id, nameOf(await opts.users.findById(id)));
      return {
        producer: { id: u.id, name: nameOf(u), phone: u.phone },
        balanceFcfa: balance,
        entries: entries.map((e) => ({
          id: e.id,
          kind: e.kind,
          amountFcfa: e.amountFcfa,
          note: e.note,
          commissionId: e.commissionId,
          by: e.byUserId ? (staff.get(e.byUserId) ?? '—') : null,
          createdAt: e.createdAt.toISOString(),
        })),
        topups: topups.slice(0, 50).map((t) => ({
          id: t.id,
          amountFcfa: t.amountFcfa,
          provider: t.provider,
          providerRef: t.providerRef,
          status: t.status,
          createdAt: t.createdAt.toISOString(),
        })),
      };
    },
  );

  app.post(
    '/commission-credit/:producerId/adjust',
    {
      preHandler: gAdjust,
      schema: {
        params: z.object({ producerId: z.string() }),
        body: z.object({
          amountFcfa: z
            .number()
            .int()
            .min(-COMMISSION_CREDIT_MAX_TOPUP_FCFA)
            .max(COMMISSION_CREDIT_MAX_TOPUP_FCFA)
            .refine((n) => n !== 0, 'montant nul'),
          reason: z.string().trim().min(5).max(300),
        }),
      },
    },
    async (req, reply) => {
      const u = await opts.users.findById(req.params.producerId);
      if (!u || !u.roles.includes('producteur'))
        return reply.code(404).send({ error: 'not_found' });
      const staff = getStaff(req).user;
      const r = await opts.service.adjustCredit(
        u.id,
        req.body.amountFcfa,
        req.body.reason,
        staff.id,
      );
      if (r === 'insufficient') return reply.code(409).send({ error: 'credit_insufficient' });
      await opts.admin.log({
        adminId: staff.id,
        action: 'commission_credit_adjusted',
        targetUserId: u.id,
        details: JSON.stringify({
          amountFcfa: req.body.amountFcfa,
          reason: req.body.reason,
          balanceFcfa: r.balanceFcfa,
          entryId: r.entry.id,
        }),
      });
      return { balanceFcfa: r.balanceFcfa, entryId: r.entry.id };
    },
  );
};
