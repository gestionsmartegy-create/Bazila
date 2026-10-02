import { Language, OnboardingRole } from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { accessGuard, getAuth, getOnboarding, onboardingGuard } from '../auth/guards.js';
import { signAccessToken } from '../auth/tokens.js';
import type { ObjectStorage } from '../storage/s3.js';
import type { UserRecord, UsersRepo } from '../users/repo.js';

export interface UsersRoutesOptions {
  users: UsersRepo;
  storage: ObjectStorage | null;
  jwtSecret: string;
}

const Name = z.string().trim().min(2).max(60);
const UserDto = z.object({
  id: z.string(),
  phone: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  language: Language,
  roles: z.array(z.string()),
  kycStatus: z.string(),
  avatarUrl: z.string().nullable(),
});

const toDto = (u: UserRecord) => ({
  id: u.id,
  phone: u.phone,
  firstName: u.firstName,
  lastName: u.lastName,
  language: u.language,
  roles: u.roles,
  kycStatus: u.kycStatus,
  avatarUrl: u.avatarKey ? `/v1/avatars/${u.id}` : null,
});

export const usersRoutes: FastifyPluginAsyncZod<UsersRoutesOptions> = async (app, opts) => {
  // US-ONB-005 · Création du profil minimal (jeton d'onboarding requis)
  app.post(
    '/register',
    {
      preHandler: onboardingGuard(opts.jwtSecret),
      schema: {
        body: z.object({
          firstName: Name,
          lastName: Name,
          language: Language,
          role: OnboardingRole,
        }),
        response: {
          201: z.object({ user: UserDto, accessToken: z.string() }),
          409: z.object({ error: z.literal('already_registered') }),
        },
      },
    },
    async (req, reply) => {
      const { phone } = getOnboarding(req);
      if (await opts.users.findByPhone(phone))
        return reply.code(409).send({ error: 'already_registered' });
      const user = await opts.users.create({ phone, ...req.body, roles: [req.body.role] });
      const accessToken = await signAccessToken(
        { userId: user.id, roles: user.roles },
        opts.jwtSecret,
      );
      return reply.code(201).send({ user: toDto(user), accessToken });
    },
  );

  // Profil courant
  app.get(
    '/me',
    {
      preHandler: accessGuard(opts.jwtSecret),
      schema: { response: { 200: UserDto, 404: z.object({ error: z.string() }) } },
    },
    async (req, reply) => {
      const u = await opts.users.findById(getAuth(req).userId);
      if (!u) return reply.code(404).send({ error: 'not_found' });
      return toDto(u);
    },
  );

  // Avatar : upload (multipart, ≤ 2 Mo, image) puis lecture publique en cache privé
  app.post('/me/avatar', { preHandler: accessGuard(opts.jwtSecret) }, async (req, reply) => {
    if (!opts.storage) return reply.code(503).send({ error: 'storage_unavailable' });
    const file = await req.file({ limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
    if (!file) return reply.code(400).send({ error: 'file_required' });
    if (!/^image\/(jpeg|png|webp)$/.test(file.mimetype))
      return reply.code(415).send({ error: 'unsupported_type' });
    const buf = await file.toBuffer();
    const { userId } = getAuth(req);
    const key = `avatars/${userId}`;
    await opts.storage.put(key, buf, file.mimetype);
    await opts.users.setAvatarKey(userId, key);
    return reply.code(201).send({ avatarUrl: `/v1/avatars/${userId}` });
  });

  app.get(
    '/avatars/:userId',
    { schema: { params: z.object({ userId: z.string() }) } },
    async (req, reply) => {
      if (!opts.storage) return reply.code(404).send();
      const obj = await opts.storage.get(`avatars/${req.params.userId}`);
      if (!obj) return reply.code(404).send();
      reply
        .header('Content-Type', obj.contentType)
        .header('Cache-Control', 'private, max-age=3600');
      if (obj.etag) reply.header('ETag', obj.etag);
      return reply.send(obj.body);
    },
  );
};
