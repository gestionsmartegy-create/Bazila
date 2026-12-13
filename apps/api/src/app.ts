import { DEFAULT_SETTINGS } from '@bazila/shared';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import sensible from '@fastify/sensible';
import Fastify, { type FastifyError } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { OtpService } from './auth/otp-service.js';
import { DrizzleOtpStore } from './auth/otp-store.drizzle.js';
import { MemoryOtpStore, type OtpStore } from './auth/otp-store.js';
import { createDb, type Db } from './db/client.js';
import type { Env } from './env.js';
import { authRoutes } from './routes/auth.js';
import { healthRoutes } from './routes/health.js';
import { usersRoutes } from './routes/users.js';
import { catalogRoutes } from './routes/catalog.js';
import { cartRoutes } from './routes/cart.js';
import { producerRoutes } from './routes/producer.js';
import { offersRoutes } from './routes/offers.js';
import { marketRoutes } from './routes/market.js';
import { notificationsRoutes } from './routes/notifications.js';
import { adminRoutes } from './routes/admin.js';
import { adminWebRoutes } from './routes/admin-web.js';
import { adminTreasuryRoutes } from './routes/admin-treasury.js';
import { adminFinanceRoutes } from './routes/admin-finance.js';
import { adminOpsRoutes } from './routes/admin-ops.js';
import { adminOrdersRoutes } from './routes/admin-orders.js';
import { MemoryKioskNetworkRepo, type KioskNetworkRepo } from './network/repo.js';
import { DrizzleKioskNetworkRepo } from './network/repo.drizzle.js';
import { MemorySupportRepo, type SupportRepo } from './support/repo.js';
import { publicContactRoutes } from './routes/public-contact.js';
import { moderationRoutes } from './routes/moderation.js';
import { MemoryBlocksRepo, type BlocksRepo } from './moderation/repo.js';
import { DrizzleBlocksRepo } from './moderation/repo.drizzle.js';
import { DrizzleSupportRepo } from './support/repo.drizzle.js';
import { franchiseRoutes } from './routes/franchise.js';
import { ordersRoutes } from './routes/orders.js';
import { DrizzleOrdersRepo } from './orders/repo.drizzle.js';
import { MemoryOrdersRepo, type OrdersRepo } from './orders/repo.js';
import { OrderService } from './orders/service.js';
import { DrizzleCashCommissionsRepo } from './orders/commission-repo.drizzle.js';
import { MemoryCashCommissionsRepo, type CashCommissionsRepo } from './orders/commission-repo.js';
import { DrizzleCommissionCreditRepo } from './orders/credit-repo.drizzle.js';
import { MemoryCommissionCreditRepo, type CommissionCreditRepo } from './orders/credit-repo.js';
import { adminCommissionCreditRoutes } from './routes/admin-commission-credit.js';
import {
  MockPaymentProvider,
  type PaymentProvider,
  type PaymentProviders,
} from './payments/provider.js';
import { AfricasTalkingSmsProvider } from './sms/africastalking.js';
import { WaveProvider } from './payments/wave.js';
import { SONATEL_BASE_URL, SonatelOrangeMoneyProvider } from './payments/orange-money.js';
import { MockPayoutProvider, WavePayoutProvider, type PayoutProvider } from './payments/payout.js';
import { revenueRoutes } from './routes/revenue.js';
import { kioskRoutes, stockKey } from './routes/kiosk.js';
import { disputesRoutes } from './routes/disputes.js';
import { DrizzleDisputesRepo } from './disputes/repo.drizzle.js';
import { MemoryDisputesRepo, type DisputesRepo } from './disputes/repo.js';
import { DrizzleKioskRepo } from './kiosk/repo.drizzle.js';
import { MemoryKioskRepo, type KioskRepo } from './kiosk/repo.js';
import { reviewsRoutes } from './routes/reviews.js';
import { DrizzleWithdrawalsRepo } from './revenue/repo.drizzle.js';
import { MemoryWithdrawalsRepo, type WithdrawalsRepo } from './revenue/repo.js';
import { DrizzleReviewsRepo } from './reviews/repo.drizzle.js';
import { MemoryReviewsRepo, type ReviewsRepo } from './reviews/repo.js';
import { DrizzleFranchiseRepo } from './franchise/repo.drizzle.js';
import { MemoryFranchiseRepo, type FranchiseRepo } from './franchise/repo.js';
import { DrizzleAdminRepo } from './admin/repo.drizzle.js';
import { MemoryAdminRepo, type AdminRepo } from './admin/repo.js';
import { SettingsService } from './admin/settings.js';
import { DrizzleNotificationsRepo } from './notifications/repo.drizzle.js';
import { MemoryNotificationsRepo, type NotificationsRepo } from './notifications/repo.js';
import { DrizzleMarketRepo } from './market/repo.drizzle.js';
import { MemoryMarketRepo, type MarketRepo } from './market/repo.js';
import { DrizzleOffersRepo } from './offers/repo.drizzle.js';
import { MemoryOffersRepo, type OffersRepo } from './offers/repo.js';
import { DrizzleProducerRepo } from './producer/repo.drizzle.js';
import { MemoryProducerRepo } from './producer/repo.memory.js';
import type { ProducerRepo } from './producer/repo.js';
import { DrizzleCartRepo } from './cart/repo.drizzle.js';
import { MemoryCartRepo, type CartRepo } from './cart/repo.js';
import { DrizzleCatalogRepo } from './catalog/repo.drizzle.js';
import { MemoryCatalogRepo, type CatalogRepo } from './catalog/repo.js';
import { storageFromEnv, type ObjectStorage } from './storage/s3.js';
import { purgeDeletedAccounts } from './users/deletion.js';
import { DrizzleUsersRepo } from './users/repo.drizzle.js';
import { MemoryUsersRepo, type UsersRepo } from './users/repo.js';
import multipart from '@fastify/multipart';
import cookie from '@fastify/cookie';
import { sessionRoutes } from './routes/session.js';
import { staffAuthRoutes } from './routes/staff-auth.js';
import { DrizzleSessionStore } from './auth/session-store.drizzle.js';
import { MemorySessionStore, type SessionStore } from './auth/session-store.js';
import { DrizzleStaffCredentialsRepo } from './auth/staff-credentials.drizzle.js';
import { MemoryStaffCredentialsRepo, type StaffCredentialsRepo } from './auth/staff-credentials.js';
import {
  ConsoleEmailProvider,
  ConsoleSmsProvider,
  ResendEmailProvider,
  SmtpEmailProvider,
  type EmailProvider,
  type SmsProvider,
} from './sms/provider.js';
import { installRouteInventory, type RouteInfo } from './auth/route-inventory.js';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';

export interface AppOptions {
  env: Env;
  logger?: boolean | object;
  /** Surcharges pour les tests. */
  otpStore?: OtpStore;
  sms?: SmsProvider;
  email?: EmailProvider;
  usersRepo?: UsersRepo;
  storage?: ObjectStorage | null;
  sessionStore?: SessionStore;
  staffCredentialsRepo?: StaffCredentialsRepo;
  catalogRepo?: CatalogRepo;
  cartRepo?: CartRepo;
  producerRepo?: ProducerRepo;
  offersRepo?: OffersRepo;
  marketRepo?: MarketRepo;
  notificationsRepo?: NotificationsRepo;
  adminRepo?: AdminRepo;
  franchiseRepo?: FranchiseRepo;
  ordersRepo?: OrdersRepo;
  commissionsRepo?: CashCommissionsRepo;
  /** Crédit commission prépayé des producteurs. */
  creditRepo?: CommissionCreditRepo;
  paymentProvider?: PaymentProvider;
  /** Encaisseur Orange Money (US-ACH-013) ; à défaut, déduit de `ORANGE_MONEY_PROVIDER`. */
  orangeMoneyProvider?: PaymentProvider;
  payoutProvider?: PayoutProvider;
  withdrawalsRepo?: WithdrawalsRepo;
  reviewsRepo?: ReviewsRepo;
  kioskRepo?: KioskRepo;
  disputesRepo?: DisputesRepo;
  networkRepo?: KioskNetworkRepo;
  supportRepo?: SupportRepo;
  blocksRepo?: BlocksRepo;
}

declare module 'fastify' {
  interface FastifyInstance {
    routeInventory: RouteInfo[];
    offersRepo: OffersRepo;
    marketRepo: MarketRepo;
    notificationsRepo: NotificationsRepo;
    settings: SettingsService;
    /** Tâches périodiques (commissions espèces, relances) appelables par les tests. */
    orderService: OrderService;
  }
}

export async function buildApp({
  env,
  logger = true,
  otpStore,
  sms,
  email,
  usersRepo,
  storage,
  sessionStore,
  staffCredentialsRepo,
  catalogRepo,
  cartRepo,
  producerRepo,
  offersRepo,
  marketRepo,
  notificationsRepo,
  adminRepo,
  franchiseRepo,
  ordersRepo,
  commissionsRepo,
  creditRepo,
  paymentProvider,
  orangeMoneyProvider,
  payoutProvider,
  withdrawalsRepo,
  reviewsRepo,
  kioskRepo,
  disputesRepo,
  networkRepo,
  supportRepo,
  blocksRepo,
}: AppOptions) {
  const app = Fastify({
    logger:
      logger === true
        ? env.NODE_ENV === 'development'
          ? { level: env.LOG_LEVEL, transport: { target: 'pino-pretty' } }
          : { level: env.LOG_LEVEL }
        : logger,
    trustProxy: true,
  }).withTypeProvider<ZodTypeProvider>();

  // Inventaire des routes (test de sécurité : toute route non publique doit porter un garde)
  const routeInventory = installRouteInventory(app);
  app.decorate('routeInventory', routeInventory);

  /**
   * Gestionnaire d'erreurs : jamais de pile ni de détail interne vers le client.
   * - erreurs de validation → 400 { error: 'validation', issues }
   * - erreurs HTTP < 500 (sensible, rate-limit…) → statut d'origine, message court
   * - le reste → 500 { error: 'internal' }, détail uniquement dans les logs serveur
   */
  app.setErrorHandler((error: unknown, req, reply) => {
    const err = error as FastifyError;
    if (hasZodFastifySchemaValidationErrors(error)) {
      return reply.code(400).send({
        error: 'validation',
        issues: (error.validation ?? []).map((v) => ({ path: v.instancePath, message: v.message })),
      });
    }
    const status = typeof err.statusCode === 'number' ? err.statusCode : 500;
    if (status === 429)
      return reply.code(429).send({
        error: 'too_many_requests',
        retryInSec: (err as { retryInSec?: number }).retryInSec ?? 60,
      });
    if (status < 500)
      return reply.code(status).send({ error: err.code ?? 'error', message: err.message });
    req.log.error({ err, reqId: req.id }, 'erreur interne');
    return reply.code(500).send({ error: 'internal' });
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(sensible);
  // La PWA (app.) et l'API (api.) partagent le même site : les images s'affichent dans la PWA,
  // mais aucun site tiers ne peut les embarquer. L'accès aux données reste régi par CORS : la PWA et,
  // si elle est configurée, l'administration web (API-WEB-001), et les apps natives (API-MOB-002).
  await app.register(helmet, { crossOriginResourcePolicy: { policy: 'same-site' } });
  await app.register(cors, {
    origin: [
      env.PWA_PUBLIC_URL,
      ...(env.ADMIN_PUBLIC_URL ? [env.ADMIN_PUBLIC_URL] : []),
      ...(env.NATIVE_APP_ORIGINS ?? []),
      ...(env.VITRINE_ORIGINS ?? []),
    ],
    credentials: true,
  });
  // Toute réponse à une requête authentifiée est privée et non mise en cache (sauf en-tête posé par la route).
  app.addHook('onSend', async (req, reply) => {
    if (req.headers.authorization && !reply.getHeader('cache-control'))
      reply.header('Cache-Control', 'private, no-store');
  });
  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
    // Réponse 429 conforme aux schémas des routes (sinon erreur de sérialisation → 500)
    errorResponseBuilder: (_req, context) =>
      Object.assign(new Error('too_many_requests'), {
        statusCode: 429,
        retryInSec: Math.ceil(context.ttl / 1000),
      }),
  });
  await app.register(multipart);
  await app.register(cookie);

  const db: Db | null = env.DATABASE_URL ? createDb(env.DATABASE_URL) : null;
  if (!db) app.log.warn('DATABASE_URL absent : OTP en mémoire, aucun utilisateur persisté');

  const smsProvider: SmsProvider =
    sms ??
    (env.SMS_PROVIDER === 'africastalking' &&
    env.AFRICASTALKING_USERNAME &&
    env.AFRICASTALKING_API_KEY
      ? new AfricasTalkingSmsProvider({
          username: env.AFRICASTALKING_USERNAME,
          apiKey: env.AFRICASTALKING_API_KEY,
          ...(env.AFRICASTALKING_SENDER_ID ? { senderId: env.AFRICASTALKING_SENDER_ID } : {}),
        })
      : new ConsoleSmsProvider(app.log));
  /**
   * SMS d'information (commande confirmée, retrait…) : un échec (crédit épuisé, opérateur) est
   * journalisé sans interrompre l'opération. Seul le code de connexion doit, lui, signaler l'échec.
   */
  const noticeSms: SmsProvider = {
    send: (to, message) =>
      smsProvider.send(to, message).catch((err: unknown) => {
        app.log.error({ err }, 'SMS d’information non envoyé');
      }),
  };
  const emailProvider: EmailProvider =
    email ??
    (env.EMAIL_PROVIDER === 'smtp' && env.SMTP_USER && env.SMTP_PASSWORD
      ? new SmtpEmailProvider(
          {
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            user: env.SMTP_USER,
            password: env.SMTP_PASSWORD,
          },
          env.EMAIL_FROM,
          app.log,
          env.EMAIL_REPLY_TO,
        )
      : env.EMAIL_PROVIDER === 'resend' && env.RESEND_API_KEY
        ? new ResendEmailProvider(env.RESEND_API_KEY, env.EMAIL_FROM, app.log, env.EMAIL_REPLY_TO)
        : new ConsoleEmailProvider(app.log));
  const otp = new OtpService({
    store: otpStore ?? (db ? new DrizzleOtpStore(db) : new MemoryOtpStore()),
    sms: smsProvider,
    email: emailProvider,
    pepper: env.OTP_PEPPER,
    webOtpDomain: new URL(env.PWA_PUBLIC_URL).host,
    exposeCode: env.OTP_EXPOSE_CODE,
    review:
      env.STORE_REVIEW_PHONE && env.STORE_REVIEW_OTP
        ? { phone: env.STORE_REVIEW_PHONE, code: env.STORE_REVIEW_OTP }
        : null,
  });

  const users: UsersRepo = usersRepo ?? (db ? new DrizzleUsersRepo(db) : new MemoryUsersRepo());
  const objectStorage = storage === undefined ? storageFromEnv(env) : storage;
  if (!objectStorage) app.log.warn('Stockage S3 non configuré : upload d’avatar indisponible');

  const sessions: SessionStore =
    sessionStore ?? (db ? new DrizzleSessionStore(db) : new MemorySessionStore());

  await app.register(healthRoutes, { prefix: '/v1' });
  const catalog: CatalogRepo =
    catalogRepo ?? (db ? new DrizzleCatalogRepo(db) : new MemoryCatalogRepo());
  const blocks: BlocksRepo =
    blocksRepo ?? (db ? new DrizzleBlocksRepo(db) : new MemoryBlocksRepo());
  await app.register(catalogRoutes, {
    prefix: '/v1/catalog',
    catalog,
    blocks,
    jwtSecret: env.JWT_SECRET,
    storage: objectStorage,
  });
  const inbox: NotificationsRepo =
    notificationsRepo ?? (db ? new DrizzleNotificationsRepo(db) : new MemoryNotificationsRepo());
  app.decorate('notificationsRepo', inbox);
  const notify = async (n: Parameters<NotificationsRepo['create']>[0]) => {
    await inbox.create(n);
  };
  await app.register(notificationsRoutes, {
    prefix: '/v1',
    notifications: inbox,
    jwtSecret: env.JWT_SECRET,
  });
  const offersStore: OffersRepo =
    offersRepo ?? (db ? new DrizzleOffersRepo(db) : new MemoryOffersRepo());
  app.decorate('offersRepo', offersStore);
  const ordersStore: OrdersRepo =
    ordersRepo ?? (db ? new DrizzleOrdersRepo(db) : new MemoryOrdersRepo());
  const producer: ProducerRepo =
    producerRepo ??
    (db
      ? new DrizzleProducerRepo(db, catalog)
      : new MemoryProducerRepo(catalog as MemoryCatalogRepo, users));
  await app.register(producerRoutes, {
    prefix: '/v1/me/producer',
    producer,
    users,
    storage: objectStorage,
    jwtSecret: env.JWT_SECRET,
    offers: offersStore,
    orders: ordersStore,
  });
  await app.register(offersRoutes, {
    prefix: '/v1',
    offers: offersStore,
    catalog,
    users,
    jwtSecret: env.JWT_SECRET,
    notify,
  });
  const market: MarketRepo =
    marketRepo ?? (db ? new DrizzleMarketRepo(db) : new MemoryMarketRepo());
  app.decorate('marketRepo', market);
  const adminStore: AdminRepo =
    adminRepo ??
    (db ? new DrizzleAdminRepo(db) : new MemoryAdminRepo((producer as MemoryProducerRepo).prices));
  const settings = new SettingsService(adminStore);
  app.decorate('settings', settings);
  await app.register(marketRoutes, {
    prefix: '/v1',
    market,
    catalog,
    settings,
    orders: ordersStore,
    producer,
    users,
    jwtSecret: env.JWT_SECRET,
    notify,
  });
  const cart: CartRepo = cartRepo ?? (db ? new DrizzleCartRepo(db) : new MemoryCartRepo());
  await app.register(cartRoutes, {
    prefix: '/v1',
    cart,
    catalog,
    jwtSecret: env.JWT_SECRET,
    settings,
  });
  const franchiseStore: FranchiseRepo =
    franchiseRepo ?? (db ? new DrizzleFranchiseRepo(db) : new MemoryFranchiseRepo());
  await app.register(franchiseRoutes, {
    prefix: '/v1',
    franchise: franchiseStore,
    users,
    storage: objectStorage,
    notify,
    jwtSecret: env.JWT_SECRET,
  });
  const payments: PaymentProviders = {
    wave:
      paymentProvider ??
      (env.WAVE_PROVIDER === 'wave' && env.WAVE_API_KEY && env.WAVE_WEBHOOK_SECRET
        ? new WaveProvider({
            apiKey: env.WAVE_API_KEY,
            webhookSecret: env.WAVE_WEBHOOK_SECRET,
            ...(env.WAVE_SIGNING_SECRET ? { signingSecret: env.WAVE_SIGNING_SECRET } : {}),
          })
        : new MockPaymentProvider(env.PWA_PUBLIC_URL)),
  };
  const om =
    orangeMoneyProvider ??
    (env.ORANGE_MONEY_PROVIDER === 'mock'
      ? new MockPaymentProvider(env.PWA_PUBLIC_URL)
      : env.ORANGE_MONEY_PROVIDER === 'sonatel' &&
          env.ORANGE_MONEY_API_KEY &&
          env.ORANGE_MONEY_API_SECRET &&
          env.ORANGE_MONEY_MERCHANT_CODE
        ? new SonatelOrangeMoneyProvider({
            apiKey: env.ORANGE_MONEY_API_KEY,
            apiSecret: env.ORANGE_MONEY_API_SECRET,
            merchantCode: env.ORANGE_MONEY_MERCHANT_CODE,
            baseUrl: SONATEL_BASE_URL[env.ORANGE_MONEY_ENV ?? 'sandbox'],
            // Sonatel n'appelle que du HTTPS : en local (http://localhost), pas de confirmation automatique
            ...(env.API_PUBLIC_URL.startsWith('https://')
              ? { callbackUrl: `${env.API_PUBLIC_URL}/v1/payments/orange-money/webhook` }
              : {}),
            ...(env.ORANGE_MONEY_CALLBACK_API_KEY
              ? { callbackApiKey: env.ORANGE_MONEY_CALLBACK_API_KEY }
              : {}),
          })
        : null);
  if (om) payments.orange_money = om;
  const disputesStore: DisputesRepo =
    disputesRepo ?? (db ? new DrizzleDisputesRepo(db) : new MemoryDisputesRepo());
  const kioskStore: KioskRepo =
    kioskRepo ?? (db ? new DrizzleKioskRepo(db) : new MemoryKioskRepo());
  const commissionsStore: CashCommissionsRepo =
    commissionsRepo ?? (db ? new DrizzleCashCommissionsRepo(db) : new MemoryCashCommissionsRepo());
  const creditStore: CommissionCreditRepo =
    creditRepo ?? (db ? new DrizzleCommissionCreditRepo(db) : new MemoryCommissionCreditRepo());
  const orderService = new OrderService({
    onFulfilled: async (order, items) => {
      // Le franchisé qui reçoit sa propre commande producteur alimente le stock de son kiosque
      const k = await franchiseStore.kioskOf(order.buyerId);
      if (!k) return;
      for (const it of items) {
        // Date de récolte indiquée par le producteur : suit le lot jusqu'au kiosque
        const product = it.productId ? await catalog.findById(it.productId) : null;
        await kioskStore.upsertStock(k.id, {
          key: stockKey(it.productName),
          productName: it.productName.split(' ')[0] ?? it.productName,
          category: it.category,
          deltaKg: it.qtyKg,
          lastPricePerKg: it.unitPricePerKg,
          harvestedAt: product?.harvestedAt ?? null,
        });
        await kioskStore.addMovement({
          kioskId: k.id,
          key: stockKey(it.productName),
          deltaKg: it.qtyKg,
          reason: 'reception',
          note: `Commande ${order.reference}`,
          orderId: order.id,
          byUserId: null,
        });
      }
    },
    orders: ordersStore,
    cart,
    cartDeps: {
      cart,
      catalog,
      delivery: () => settings.get(),
    },
    producer,
    users,
    settings,
    defaults: DEFAULT_SETTINGS,
    payments,
    notify,
    sms: noticeSms,
    pwaUrl: env.PWA_PUBLIC_URL,
    commissions: commissionsStore,
    credit: creditStore,
    linkSecret: env.JWT_SECRET,
  });
  app.decorate('orderService', orderService);
  await app.register(ordersRoutes, {
    prefix: '/v1',
    orders: ordersStore,
    commissions: commissionsStore,
    credit: creditStore,
    settings,
    cart,
    users,
    franchise: franchiseStore,
    payments,
    service: orderService,
    jwtSecret: env.JWT_SECRET,
  });
  const payout: PayoutProvider =
    payoutProvider ??
    (env.WAVE_PROVIDER === 'wave' && env.WAVE_API_KEY
      ? new WavePayoutProvider({
          apiKey: env.WAVE_API_KEY,
          ...(env.WAVE_SIGNING_SECRET ? { signingSecret: env.WAVE_SIGNING_SECRET } : {}),
        })
      : new MockPayoutProvider());
  const withdrawalsStore: WithdrawalsRepo =
    withdrawalsRepo ?? (db ? new DrizzleWithdrawalsRepo(db) : new MemoryWithdrawalsRepo());
  await app.register(revenueRoutes, {
    commissions: commissionsStore,
    prefix: '/v1',
    orders: ordersStore,
    withdrawals: withdrawalsStore,
    users,
    settings,
    payout,
    notify,
    sms: noticeSms,
    jwtSecret: env.JWT_SECRET,
    disputes: disputesStore,
  });
  const reviewsStore: ReviewsRepo =
    reviewsRepo ?? (db ? new DrizzleReviewsRepo(db) : new MemoryReviewsRepo());
  await app.register(reviewsRoutes, {
    prefix: '/v1',
    reviews: reviewsStore,
    orders: ordersStore,
    producer,
    users,
    notify,
    jwtSecret: env.JWT_SECRET,
  });
  await app.register(kioskRoutes, {
    prefix: '/v1',
    kiosk: kioskStore,
    franchise: franchiseStore,
    orders: ordersStore,
    users,
    settings,
    sms: noticeSms,
    notify,
    jwtSecret: env.JWT_SECRET,
  });
  await app.register(disputesRoutes, {
    prefix: '/v1',
    disputes: disputesStore,
    orders: ordersStore,
    users,
    admin: adminStore,
    notify,
    jwtSecret: env.JWT_SECRET,
  });
  await app.register(adminRoutes, {
    prefix: '/v1/admin',
    admin: adminStore,
    franchise: franchiseStore,
    orders: ordersStore,
    disputes: disputesStore,
    withdrawals: withdrawalsStore,
    users,
    sessions,
    producer,
    offers: offersStore,
    cart,
    settings,
    storage: objectStorage,
    notify,
    jwtSecret: env.JWT_SECRET,
  });
  const networkStore: KioskNetworkRepo =
    networkRepo ?? (db ? new DrizzleKioskNetworkRepo(db) : new MemoryKioskNetworkRepo());
  const supportStore: SupportRepo =
    supportRepo ?? (db ? new DrizzleSupportRepo(db) : new MemorySupportRepo());
  await app.register(adminWebRoutes, {
    prefix: '/v1/admin',
    admin: adminStore,
    users,
    sessions,
    orders: ordersStore,
    disputes: disputesStore,
    settings,
    notify,
    withdrawals: withdrawalsStore,
    network: networkStore,
    support: supportStore,
    sms: noticeSms,
    jwtSecret: env.JWT_SECRET,
  });
  await app.register(adminTreasuryRoutes, {
    commissions: commissionsStore,
    prefix: '/v1/admin',
    admin: adminStore,
    users,
    orders: ordersStore,
    disputes: disputesStore,
    withdrawals: withdrawalsStore,
    settings,
    payout,
    notify,
    sms: noticeSms,
    email: emailProvider,
    cart,
    controlEmail: env.CONTROL_EMAIL ?? null,
    jwtSecret: env.JWT_SECRET,
  });
  await app.register(adminOrdersRoutes, {
    commissions: commissionsStore,
    prefix: '/v1/admin',
    orders: ordersStore,
    users,
    cart,
    service: orderService,
    jwtSecret: env.JWT_SECRET,
  });
  await app.register(adminCommissionCreditRoutes, {
    prefix: '/v1/admin',
    credit: creditStore,
    users,
    admin: adminStore,
    service: orderService,
    jwtSecret: env.JWT_SECRET,
  });
  await app.register(adminFinanceRoutes, {
    prefix: '/v1/admin',
    admin: adminStore,
    users,
    orders: ordersStore,
    disputes: disputesStore,
    withdrawals: withdrawalsStore,
    settings,
    jwtSecret: env.JWT_SECRET,
  });
  const staffCredentials =
    staffCredentialsRepo ??
    (db ? new DrizzleStaffCredentialsRepo(db) : new MemoryStaffCredentialsRepo());
  await app.register(adminOpsRoutes, {
    prefix: '/v1/admin',
    credentials: staffCredentials,
    email: emailProvider,
    admin: adminStore,
    users,
    sessions,
    orders: ordersStore,
    withdrawals: withdrawalsStore,
    network: networkStore,
    kiosk: kioskStore,
    catalog,
    producer,
    support: supportStore,
    notify,
    sms: noticeSms,
    adminUrl: env.ADMIN_PUBLIC_URL ?? null,
    jwtSecret: env.JWT_SECRET,
  });
  await app.register(publicContactRoutes, { prefix: '/v1/public', support: supportStore, users });
  await app.register(moderationRoutes, {
    prefix: '/v1',
    support: supportStore,
    users,
    catalog,
    blocks,
    jwtSecret: env.JWT_SECRET,
  });
  await app.register(sessionRoutes, {
    prefix: '/v1/auth',
    users,
    sessions,
    jwtSecret: env.JWT_SECRET,
    rememberDays: env.REMEMBER_DAYS,
    pwaOrigin: env.PWA_PUBLIC_URL,
    secureCookies: env.PWA_PUBLIC_URL.startsWith('https://'),
    audit: adminStore,
  });
  await app.register(staffAuthRoutes, {
    prefix: '/v1/auth',
    users,
    sessions,
    credentials: staffCredentials,
    email: emailProvider,
    adminUrl: env.ADMIN_PUBLIC_URL ?? null,
    jwtSecret: env.JWT_SECRET,
    audit: adminStore,
  });
  await app.register(usersRoutes, {
    prefix: '/v1',
    users,
    storage: objectStorage,
    sessions,
    jwtSecret: env.JWT_SECRET,
    settings,
    paymentProvider: payments.wave.name,
    paymentMethods: (['wave', 'orange_money', 'free_money', 'cash_on_delivery'] as const).filter(
      (m) => m === 'cash_on_delivery' || Boolean(payments[m]),
    ),
  });
  await app.register(authRoutes, {
    prefix: '/v1/auth',
    otp,
    users,
    sessions,
    jwtSecret: env.JWT_SECRET,
  });

  // Effacement des comptes 30 jours après la demande de suppression (Apple 5.1.1(v), Google Play)
  if (db && !usersRepo) {
    const purge = () =>
      purgeDeletedAccounts({ users, storage: objectStorage, log: app.log }).catch((err) =>
        app.log.error({ err }, 'effacement des comptes en échec'),
      );
    const timer = setInterval(purge, 3_600_000);
    timer.unref();
    app.addHook('onReady', async () => {
      void purge();
    });
    app.addHook('onClose', async () => clearInterval(timer));
  }

  // Paiement à la livraison : commandes non validées à temps annulées, acheteurs relancés.
  if (db && !ordersRepo) {
    const tick = async () => {
      try {
        await orderService.expireCommissions();
        await orderService.remindBuyers();
      } catch (err) {
        app.log.error({ err }, 'tâches des commandes espèces en échec');
      }
    };
    const timer = setInterval(() => void tick(), 5 * 60_000);
    timer.unref();
    app.addHook('onClose', async () => clearInterval(timer));
  }

  return app;
}
