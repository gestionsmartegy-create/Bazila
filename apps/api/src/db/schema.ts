import {
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  boolean,
  integer,
  jsonb,
  bigint,
  index,
  primaryKey,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

/**
 * Schéma initial (M0). Les tables métier (produits, offres, commandes, kiosques…)
 * arrivent avec leurs milestones. Les enums reflètent packages/shared.
 */
export const roleEnum = pgEnum('role', [
  'producteur',
  'acheteur',
  'franchise',
  'admin',
  'agent',
  'super_admin',
  'support',
]);
export const languageEnum = pgEnum('language', ['wo', 'fr', 'ff', 'srr']);
export const kycStatusEnum = pgEnum('kyc_status', ['none', 'pending', 'approved', 'rejected']);
export const kycDocTypeEnum = pgEnum('kyc_doc_type', [
  'cni_front',
  'cni_back',
  'selfie',
  'farm',
  'display', // photo de l'étalage (kiosque, US-FRA-006)
]);
export const visibilityEnum = pgEnum('profile_visibility', ['all', 'verified']);
export const locationSharingEnum = pgEnum('location_sharing', ['region', 'none']);

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  phone: text('phone').notNull().unique(), // E.164, +2217XXXXXXXX
  firstName: text('first_name'),
  lastName: text('last_name'),
  email: text('email'),
  avatarKey: text('avatar_key'),
  language: languageEnum('language').notNull().default('fr'),
  region: text('region'),
  pinHash: text('pin_hash'),
  kycStatus: kycStatusEnum('kyc_status').notNull().default('none'),
  kycRejectionReason: text('kyc_rejection_reason'),
  kycSubmittedAt: timestamp('kyc_submitted_at', { withTimezone: true }),
  bio: text('bio'),
  department: text('department'),
  commune: text('commune'),
  surfaceHa: integer('surface_dha'), // en dixièmes d'hectare (3,5 ha = 35)
  profileVisibility: visibilityEnum('profile_visibility').notNull().default('all'),
  locationSharing: locationSharingEnum('location_sharing').notNull().default('region'),
  notificationPrefs: text('notification_prefs'), // JSON
  deletionRequestedAt: timestamp('deletion_requested_at', { withTimezone: true }),
  /** Label « Certifié BAZILA » (US-PROD-012). */
  isCertified: boolean('is_certified').notNull().default(false),
  isSuspended: boolean('is_suspended').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Un utilisateur peut avoir plusieurs rôles (US-AUTH-006). */
export const userRoles = pgTable('user_roles', {
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  role: roleEnum('role').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Habilitations individuelles de l'équipe interne (API-WEB-002) : « admin habilité », « admin sécurité ». */
export const staffPermissions = pgTable(
  'staff_permissions',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    permission: text('permission').notNull(),
    grantedBy: uuid('granted_by').references(() => users.id, { onDelete: 'set null' }),
    grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.permission] })],
);

/** Codes OTP (US-ONB-003/004). Haché, expirant, compteur d'essais. */
export const otpCodes = pgTable('otp_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  phone: text('phone').notNull(),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Règles métier paramétrables (US-ADM-006), une ligne par clé, versionnée. */
export const platformSettings = pgTable('platform_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(), // JSON
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Historique des paramètres (API-WEB-014) : une ligne par clé modifiée, jamais réécrite. */
export const platformSettingsHistory = pgTable(
  'platform_settings_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: text('key').notNull(),
    oldValue: text('old_value'), // JSON, null si la valeur par défaut s'appliquait
    newValue: text('new_value').notNull(), // JSON
    changedBy: uuid('changed_by').references(() => users.id, { onDelete: 'set null' }),
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('platform_settings_history_key_idx').on(t.key, t.changedAt)],
);

/**
 * Compte mémorisé sur un appareil (US-AUTH-001 / US-AUTH-007). Le cookie HttpOnly `bz_device`
 * identifie l'appareil (haché en `device_id`) ; plusieurs comptes peuvent y être rattachés.
 */
export const rememberedDevices = pgTable('remembered_devices', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** Hash du cookie d'appareil. Défaut '' uniquement pour la migration des lignes antérieures (invalides). */
  deviceId: text('device_id').notNull().default(''),
  /** Ancien jeton par appareil (avant US-AUTH-007). Plus utilisé. */
  tokenHash: text('token_hash'),
  deviceName: text('device_name'),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});

/** Passkeys WebAuthn (US-AUTH-003). */
export const passkeys = pgTable('passkeys', {
  id: text('id').primaryKey(), // credential ID (base64url)
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  publicKey: text('public_key').notNull(), // base64url
  counter: bigint('counter', { mode: 'number' }).notNull().default(0),
  transports: text('transports'), // JSON
  deviceName: text('device_name'),
  backedUp: boolean('backed_up').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
});

/** Verrouillage après échecs de PIN (US-AUTH-002 / US-AUTH-005). */
export const authLocks = pgTable('auth_locks', {
  phone: text('phone').primaryKey(),
  failedCount: integer('failed_count').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * API-WEB-017 · Identifiants de l'équipe pour l'administration web : email + mot de passe (argon2)
 * + code à usage unique (TOTP, RFC 6238). Réservé aux comptes internes ; les secrets TOTP sont
 * chiffrés (AES-256-GCM) et les codes de secours ne sont stockés que hachés.
 */
export const staffCredentials = pgTable('staff_credentials', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  email: text('email').notNull().unique(), // en minuscules
  passwordHash: text('password_hash').notNull(),
  totpSecret: text('totp_secret'), // chiffré ; null tant que la 2FA n'est pas activée
  totpPendingSecret: text('totp_pending_secret'), // chiffré ; secret proposé au premier accès
  totpEnabledAt: timestamp('totp_enabled_at', { withTimezone: true }),
  totpLastStep: integer('totp_last_step'), // anti-rejeu : dernier pas de 30 s accepté
  // 2FA exigée ou non pour ce compte, réglée par un Super Admin.
  totpRequired: boolean('totp_required').notNull().default(true),
  recoveryCodes: text('recovery_codes'), // JSON : empreintes SHA-256 des codes de secours restants
  passwordUpdatedAt: timestamp('password_updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Demande « Devenir Franchisé » (US-AUTH-006), traitée par l'Admin. */
export const franchiseRequestStatus = pgEnum('franchise_request_status', [
  'pending',
  'approved',
  'rejected',
]);
export const franchiseRequests = pgTable('franchise_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  status: franchiseRequestStatus('status').notNull().default('pending'),
  message: text('message'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
});

/** Pièces KYC (US-PROF-003), stockées dans Garage ; validées par l'Admin (US-ADM-003). */
export const kycDocuments = pgTable('kyc_documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  type: kycDocTypeEnum('type').notNull(),
  objectKey: text('object_key').notNull(),
  contentType: text('content_type').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Produits mis en vente par les producteurs (US-PROD-004..006), lus par le catalogue (US-ACH-001..003). */
export const productCategoryEnum = pgEnum('product_category', [
  'legumes',
  'fruits',
  'cereales',
  'legumineuses',
  'tubercules',
  'epices',
]);
export const productStatusEnum = pgEnum('product_status', [
  'draft',
  'active',
  'paused',
  'archived',
]);
export const products = pgTable(
  'products',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    producerId: uuid('producer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Nom normalisé (minuscules, sans accents) pour la recherche. */
    searchName: text('search_name').notNull(),
    category: productCategoryEnum('category').notNull(),
    description: text('description'),
    pricePerKg: integer('price_per_kg').notNull(),
    quantityKg: integer('quantity_kg').notNull().default(0),
    minOrderKg: integer('min_order_kg').notNull().default(1),
    deliveryAvailable: boolean('delivery_available').notNull().default(true),
    pickupAvailable: boolean('pickup_available').notNull().default(true),
    deliveryDelay: text('delivery_delay').notNull().default('24–48h'),
    photoKeys: text('photo_keys'), // JSON string[]
    status: productStatusEnum('status').notNull().default('active'),
    ratingAvg: integer('rating_avg_x10'), // note moyenne ×10 (49 = 4,9)
    ratingCount: integer('rating_count').notNull().default(0),
    /** Date de récolte du lot en vente (produits périssables). */
    harvestedAt: timestamp('harvested_at', { withTimezone: true }),
    /** Promotion du producteur pour écouler un invendu : prix bradé valable jusqu'à promoUntil. */
    promoPricePerKg: integer('promo_price_per_kg'),
    promoUntil: timestamp('promo_until', { withTimezone: true }),
    promoNote: text('promo_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('products_status_category_idx').on(t.status, t.category),
    index('products_producer_idx').on(t.producerId),
  ],
);

/** Favoris acheteur (US-ACH-004), avec alerte de retour en stock. */
/** Blocages entre utilisateurs (règle App Store 1.2) : le bloqueur ne voit plus les annonces ni les avis du bloqué. */
export const userBlocks = pgTable(
  'user_blocks',
  {
    blockerId: uuid('blocker_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedId: uuid('blocked_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] })],
);

export const favorites = pgTable(
  'favorites',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    notifyRestock: boolean('notify_restock').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.productId] })],
);

/** Kiosques BAZILA (points de retrait Click & Collect, gérés par les franchisés). */
export const kiosks = pgTable('kiosks', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  address: text('address').notNull(),
  commune: text('commune'),
  region: text('region'),
  lat: integer('lat_e6').notNull(), // latitude × 1e6
  lng: integer('lng_e6').notNull(),
  openingHours: text('opening_hours').notNull().default('7h–20h'),
  phone: text('phone'),
  franchiseeId: uuid('franchisee_id').references(() => users.id, { onDelete: 'set null' }),
  isActive: boolean('is_active').notNull().default(true),
  /** API-WEB-009 : a_valider | en_audit | actif | sous_surveillance. Seul « actif » encaisse. */
  networkStatus: text('network_status').notNull().default('actif'),
  activatedAt: timestamp('activated_at', { withTimezone: true }),
  /** Fin du suivi renforcé (30 jours après l'ouverture). */
  followUpUntil: timestamp('follow_up_until', { withTimezone: true }),
  surveillanceReason: text('surveillance_reason'),
  /** Numéro d'identification fiscale de l'exploitant, exigé au pré-dossier. */
  ninea: text('ninea'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Contrôles d'ouverture d'un kiosque (API-WEB-009) : un état par étape, avec auteur et note. */
export const kioskChecks = pgTable(
  'kiosk_checks',
  {
    kioskId: uuid('kiosk_id')
      .notNull()
      .references(() => kiosks.id, { onDelete: 'cascade' }),
    step: text('step').notNull(), // pre_dossier | audit_terrain | test_encaissement | activation
    state: text('state').notNull(), // ok | manquant | en_cours
    note: text('note'),
    byUserId: uuid('by_user_id').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.kioskId, t.step] })],
);

/** Adresses de livraison de l'acheteur (US-ACH-006). */
export const addressTypeEnum = pgEnum('address_type', ['home', 'office', 'warehouse', 'other']);
export const addresses = pgTable('addresses', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  type: addressTypeEnum('type').notNull().default('home'),
  line: text('line').notNull(),
  landmark: text('landmark'),
  lat: integer('lat_e6'),
  lng: integer('lng_e6'),
  region: text('region'),
  department: text('department'),
  contactPhone: text('contact_phone'),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Panier persistant (US-ACH-005) : un panier par utilisateur, lignes par produit. */
export const fulfilmentEnum = pgEnum('fulfilment_mode', ['delivery', 'pickup']);
export const carts = pgTable('carts', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  mode: fulfilmentEnum('mode').notNull().default('delivery'),
  addressId: uuid('address_id').references(() => addresses.id, { onDelete: 'set null' }),
  kioskId: uuid('kiosk_id').references(() => kiosks.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
export const cartItems = pgTable(
  'cart_items',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    qtyKg: integer('qty_kg').notNull(),
    /** Prix négocié (US-ACH-011 / US-PROD-008), valable jusqu'à negotiated_until ; sinon prix catalogue. */
    negotiatedPricePerKg: integer('negotiated_price_per_kg'),
    negotiatedUntil: timestamp('negotiated_until', { withTimezone: true }),
    offerId: uuid('offer_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.productId] })],
);

/** Prix du marché de référence (US-PROD-005, 013 ; US-FRA-005). Saisis par l'Admin ou importés. */
export const marketPrices = pgTable('market_prices', {
  id: uuid('id').primaryKey().defaultRandom(),
  productName: text('product_name').notNull(),
  searchName: text('search_name').notNull().unique(),
  category: productCategoryEnum('category').notNull(),
  pricePerKg: integer('price_per_kg').notNull(),
  trendPct: integer('trend_pct').notNull().default(0),
  source: text('source').notNull().default('Marché Sandaga, Dakar'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Négociation B2B (US-ACH-011, US-PROD-007/008) : une offre par (produit, acheteur) ouverte à la fois, fil de propositions. */
export const offerStatusEnum = pgEnum('offer_status', [
  'open',
  'countered',
  'accepted',
  'refused',
  'expired',
  'cancelled',
]);
export const offerPartyEnum = pgEnum('offer_party', ['buyer', 'producer']);
export const offers = pgTable(
  'offers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    buyerId: uuid('buyer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    producerId: uuid('producer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: offerStatusEnum('status').notNull().default('open'),
    qtyKg: integer('qty_kg').notNull(),
    /** Dernière proposition sur la table et son auteur. */
    currentPricePerKg: integer('current_price_per_kg').notNull(),
    currentBy: offerPartyEnum('current_by').notNull().default('buyer'),
    /** Prix catalogue au moment de l'offre (référence « votre prix »). */
    listPricePerKg: integer('list_price_per_kg').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('offers_producer_status_idx').on(t.producerId, t.status),
    index('offers_buyer_idx').on(t.buyerId),
  ],
);
export const offerMessages = pgTable('offer_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  offerId: uuid('offer_id')
    .notNull()
    .references(() => offers.id, { onDelete: 'cascade' }),
  author: offerPartyEnum('author').notNull(),
  kind: text('kind').notNull(), // 'offer' | 'counter' | 'accept' | 'refuse' | 'cancel'
  pricePerKg: integer('price_per_kg'),
  qtyKg: integer('qty_kg'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Alertes de prix personnelles (US-PROD-013 / US-FRA-005) : un seuil par produit suivi. */
export const priceAlerts = pgTable(
  'price_alerts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    searchName: text('search_name').notNull(),
    productName: text('product_name').notNull(),
    thresholdPricePerKg: integer('threshold_price_per_kg').notNull(),
    active: boolean('active').notNull().default(true),
    /** Dernier envoi (push/SMS) : une notification par jour au plus. */
    lastNotifiedAt: timestamp('last_notified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('price_alerts_user_idx').on(t.userId)],
);

/** Progression vers le label BAZILA (US-PROD-012) : formation suivie par le producteur, étapes pilotées par l'admin. */
export const labelProgress = pgTable('label_progress', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  trainingModule: integer('training_module').notNull().default(0), // 0..5 modules terminés
  inspectionDone: boolean('inspection_done').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Centre de notifications (US-NOTIF-001) : source de vérité côté serveur, indépendante des push. */
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(), // payment | offer | order_ready | review | price_alert | label | kyc | system
    title: text('title').notNull(),
    body: text('body').notNull(),
    /** Chemin dans la PWA (ex. /offers/123) ouvert au tap. */
    link: text('link'),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('notifications_user_created_idx').on(t.userId, t.createdAt)],
);

/** Journal des décisions d'administration (US-ADM-003/005/006) : qui, quand, quoi. */
export const adminAuditLog = pgTable(
  'admin_audit_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Registre en ajout seul (API-WEB-012) : supprimer un compte ne doit jamais effacer ses traces.
    adminId: uuid('admin_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    action: text('action').notNull(),
    targetUserId: uuid('target_user_id').references(() => users.id, { onDelete: 'restrict' }),
    details: text('details'), // JSON
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('admin_audit_target_idx').on(t.targetUserId, t.createdAt)],
);

/** Historique des prix du marché saisis (US-ADM-006). */
export const marketPriceHistory = pgTable(
  'market_price_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    searchName: text('search_name').notNull(),
    pricePerKg: integer('price_per_kg').notNull(),
    source: text('source').notNull(),
    recordedBy: uuid('recorded_by').references(() => users.id, { onDelete: 'set null' }),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('market_price_history_name_idx').on(t.searchName, t.recordedAt)],
);

/** Demandes de visite d'un agent BAZILA pour la certification d'un kiosque (US-FRA-006). */
export const agentVisitRequests = pgTable(
  'agent_visit_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    slot: text('slot').notNull(), // créneau souhaité (texte libre : « Mardi matin »)
    status: text('status').notNull().default('pending'), // pending | done | cancelled
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (t) => [index('agent_visit_user_idx').on(t.userId)],
);

/** Commandes (US-ACH-007..010, US-PROD-009, US-FRA-002) : instantané des lignes et cycle de vie horodaté. */
export const orderStatusEnum = pgEnum('order_status', [
  'pending_payment',
  'confirmed',
  'preparing',
  'in_transit',
  'ready_for_pickup',
  'delivered',
  'picked_up',
  'cancelled',
  'disputed',
]);
export const paymentMethodEnum = pgEnum('payment_method', [
  'wave',
  'cash_on_delivery',
  'orange_money',
  'free_money',
]);
export const paymentStatusEnum = pgEnum('payment_status', [
  'pending',
  'succeeded',
  'failed',
  'cancelled',
]);

/** Remboursement d'une commande payée en ligne puis annulée (suivi par l'équipe). */
export const refundStatusEnum = pgEnum('refund_status', ['none', 'to_refund', 'refunded']);

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reference: text('reference').notNull().unique(), // BZ-2847
    buyerId: uuid('buyer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: orderStatusEnum('status').notNull().default('pending_payment'),
    mode: fulfilmentEnum('mode').notNull(),
    paymentMethod: paymentMethodEnum('payment_method').notNull(),
    /** Livraison : adresse figée au moment de la commande. */
    addressLine: text('address_line'),
    addressLandmark: text('address_landmark'),
    addressLat: integer('address_lat_e6'),
    addressLng: integer('address_lng_e6'),
    contactPhone: text('contact_phone'),
    /** Retrait : kiosque choisi. */
    kioskId: uuid('kiosk_id').references(() => kiosks.id, { onDelete: 'set null' }),
    subtotalFcfa: integer('subtotal_fcfa').notNull(),
    deliveryFeeFcfa: integer('delivery_fee_fcfa').notNull().default(0),
    deliveryZone: text('delivery_zone'),
    deliveryFeeToAgree: boolean('delivery_fee_to_agree').notNull().default(false),
    totalFcfa: integer('total_fcfa').notNull(),
    commissionFcfa: integer('commission_fcfa').notNull().default(0),
    itemCount: integer('item_count').notNull(),
    etaLabel: text('eta_label'), // « 14h–16h », « Aujourd'hui 14h00 »
    agentName: text('agent_name'),
    agentPhone: text('agent_phone'),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    /** Commande payée : le client demande l'annulation, l'équipe décide. */
    cancelRequestedAt: timestamp('cancel_requested_at', { withTimezone: true }),
    cancelReason: text('cancel_reason'),
    refundStatus: refundStatusEnum('refund_status').notNull().default('none'),
    refundedAt: timestamp('refunded_at', { withTimezone: true }),
    refundRef: text('refund_ref'),
    /** Espèces : l'acheteur confirme avoir reçu la marchandise et payé. */
    buyerConfirmedAt: timestamp('buyer_confirmed_at', { withTimezone: true }),
    /** Espèces : chaque producteur confirme avoir reçu l'argent (id producteur → date ISO). */
    cashConfirmations: jsonb('cash_confirmations')
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    /** Espèces : relances envoyées à l'acheteur pour qu'il confirme la réception. */
    buyerReminders: integer('buyer_reminders').notNull().default(0),
    /** Heure à laquelle la commande doit être prête, annoncée par le(s) producteur(s). */
    readyBy: timestamp('ready_by', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('orders_buyer_idx').on(t.buyerId, t.createdAt),
    index('orders_kiosk_status_idx').on(t.kioskId, t.status),
  ],
);
export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
    producerId: uuid('producer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    productName: text('product_name').notNull(),
    category: productCategoryEnum('category').notNull(),
    qtyKg: integer('qty_kg').notNull(),
    unitPricePerKg: integer('unit_price_per_kg').notNull(),
    lineTotalFcfa: integer('line_total_fcfa').notNull(),
    commissionFcfa: integer('commission_fcfa').notNull().default(0),
    negotiated: boolean('negotiated').notNull().default(false),
    /** Avancement de la part de ce producteur (chaque producteur avance la sienne). */
    status: orderStatusEnum('status').notNull().default('pending_payment'),
    /** Livrée / remise au client : date qui libère le revenu du producteur. */
    fulfilledAt: timestamp('fulfilled_at', { withTimezone: true }),
  },
  (t) => [
    index('order_items_producer_idx').on(t.producerId),
    index('order_items_order_idx').on(t.orderId),
  ],
);
export const orderEvents = pgTable(
  'order_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    status: orderStatusEnum('status').notNull(),
    note: text('note'),
    byUserId: uuid('by_user_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('order_events_order_idx').on(t.orderId, t.createdAt)],
);
export const payments = pgTable(
  'payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(), // wave | mock | cash
    providerRef: text('provider_ref').unique(), // id de session Checkout
    status: paymentStatusEnum('status').notNull().default('pending'),
    amountFcfa: integer('amount_fcfa').notNull(),
    launchUrl: text('launch_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('payments_order_idx').on(t.orderId)],
);

/** Évaluation d'une commande livrée (US-ACH-012) : une par commande, modifiable 7 jours. */
export const reviews = pgTable(
  'reviews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: 'cascade' }),
    buyerId: uuid('buyer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    producerId: uuid('producer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
    rating: integer('rating').notNull(), // 1..5
    quality: integer('quality'),
    quantity: integer('quantity'),
    freshness: integer('freshness'),
    comment: text('comment'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('reviews_producer_idx').on(t.producerId),
    index('reviews_product_idx').on(t.productId),
  ],
);

/** Retraits de gains vers mobile money (US-PROD-011) : Wave Payout au réel, simulé en staging. */
export const withdrawals = pgTable(
  'withdrawals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    amountFcfa: integer('amount_fcfa').notNull(),
    feeFcfa: integer('fee_fcfa').notNull().default(0),
    destinationKind: text('destination_kind').notNull().default('wave'), // wave | orange_money | bank
    destinationPhone: text('destination_phone').notNull(),
    // pending_review → (second_review au-delà du seuil) → pending (envoyé) → done | failed ; rejected (API-WEB-007)
    status: text('status').notNull().default('pending_review'),
    providerRef: text('provider_ref'),
    /** Référence lisible PAY-AAAA-nnnn. */
    number: integer('number'),
    firstApprovedBy: uuid('first_approved_by').references(() => users.id, { onDelete: 'set null' }),
    firstApprovedAt: timestamp('first_approved_at', { withTimezone: true }),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    rejectedBy: uuid('rejected_by').references(() => users.id, { onDelete: 'set null' }),
    rejectedReason: text('rejected_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    settledAt: timestamp('settled_at', { withTimezone: true }),
  },
  (t) => [
    index('withdrawals_user_idx').on(t.userId, t.createdAt),
    index('withdrawals_status_idx').on(t.status, t.createdAt),
  ],
);

/** Stock du kiosque (US-FRA-003) : une ligne par produit de référence (clé = premier mot normalisé). */
/**
 * Paiement à la livraison : commission de la plateforme sur la part d'un producteur, réglée par le
 * producteur (Wave / Orange Money) pour valider la commande, avant de la préparer.
 * due → paid ; void si la commande s'arrête avant le paiement ; claimed (livraison non effectuée,
 * réclamation du producteur) → to_refund → refunded, ou retour à paid si la réclamation est rejetée.
 */
export const cashCommissions = pgTable(
  'cash_commissions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    producerId: uuid('producer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    amountFcfa: integer('amount_fcfa').notNull(),
    status: text('status').notNull().default('due'),
    dueBy: timestamp('due_by', { withTimezone: true }).notNull(),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    paidVia: text('paid_via'),
    claimReason: text('claim_reason'),
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
    decisionNote: text('decision_note'),
    refundRef: text('refund_ref'),
    refundedAt: timestamp('refunded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('cash_commissions_order_producer_uq').on(t.orderId, t.producerId),
    index('cash_commissions_producer_idx').on(t.producerId),
    index('cash_commissions_status_idx').on(t.status),
  ],
);

/** Tentatives de paiement d'une commission (une session Wave / Orange Money chacune). */
export const cashCommissionPayments = pgTable(
  'cash_commission_payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    commissionId: uuid('commission_id')
      .notNull()
      .references(() => cashCommissions.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    providerRef: text('provider_ref').unique(),
    status: paymentStatusEnum('status').notNull().default('pending'),
    amountFcfa: integer('amount_fcfa').notNull(),
    launchUrl: text('launch_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('cash_commission_payments_commission_idx').on(t.commissionId)],
);

/** Crédit commission prépayé : registre des mouvements (le solde est leur somme). */
export const commissionCreditEntries = pgTable(
  'commission_credit_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    producerId: uuid('producer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    /** Signé : positif = recharge / recrédit, négatif = prélèvement. */
    amountFcfa: integer('amount_fcfa').notNull(),
    kind: text('kind').notNull(),
    commissionId: uuid('commission_id').references(() => cashCommissions.id, {
      onDelete: 'set null',
    }),
    topupId: uuid('topup_id'),
    /** Un même événement (recharge, prélèvement d'une commission…) ne compte qu'une fois. */
    dedupeKey: text('dedupe_key').unique(),
    note: text('note'),
    byUserId: uuid('by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('commission_credit_entries_producer_idx').on(t.producerId, t.createdAt)],
);

/** Recharges du crédit commission (une session Wave / Orange Money chacune). */
export const commissionCreditTopups = pgTable(
  'commission_credit_topups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    producerId: uuid('producer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    provider: text('provider').notNull(),
    providerRef: text('provider_ref').unique(),
    status: paymentStatusEnum('status').notNull().default('pending'),
    amountFcfa: integer('amount_fcfa').notNull(),
    launchUrl: text('launch_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('commission_credit_topups_producer_idx').on(t.producerId)],
);

export const kioskStock = pgTable(
  'kiosk_stock',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kioskId: uuid('kiosk_id')
      .notNull()
      .references(() => kiosks.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    productName: text('product_name').notNull(),
    category: productCategoryEnum('category').notNull(),
    stockKg: integer('stock_kg').notNull().default(0),
    capacityKg: integer('capacity_kg').notNull().default(200),
    /** Seuil minimum : en dessous, alerte de rupture automatique. */
    minKg: integer('min_kg').notNull().default(20),
    /** Récolte du lot le plus ancien encore en stock, et délai pour l'écouler. */
    harvestedAt: timestamp('harvested_at', { withTimezone: true }),
    sellWithinDays: integer('sell_within_days'),
    /** Dernière alerte envoyée au franchisé (évite de répéter la même alerte). */
    alertedAt: timestamp('alerted_at', { withTimezone: true }),
    lastPricePerKg: integer('last_price_per_kg'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('kiosk_stock_kiosk_key_idx').on(t.kioskId, t.key)],
);
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kioskId: uuid('kiosk_id')
      .notNull()
      .references(() => kiosks.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    deltaKg: integer('delta_kg').notNull(),
    reason: text('reason').notNull(), // reception | counter_sale | adjustment
    note: text('note'),
    orderId: uuid('order_id'),
    byUserId: uuid('by_user_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('stock_movements_kiosk_idx').on(t.kioskId, t.createdAt)],
);
/** Ventes au comptoir (US-FRA-007). */
export const counterSales = pgTable(
  'counter_sales',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kioskId: uuid('kiosk_id')
      .notNull()
      .references(() => kiosks.id, { onDelete: 'cascade' }),
    byUserId: uuid('by_user_id').notNull(),
    items: text('items').notNull(), // JSON [{ key, productName, category, qtyKg, pricePerKg, lineTotalFcfa }]
    totalFcfa: integer('total_fcfa').notNull(),
    method: text('method').notNull(), // cash | wave | orange_money
    customerPhone: text('customer_phone'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('counter_sales_kiosk_idx').on(t.kioskId, t.createdAt)],
);

/** Litiges acheteur ↔ producteur (US-ADM-004) : ouverts depuis le détail de commande, traités par l'Admin. */
export const disputes = pgTable(
  'disputes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    number: integer('number').notNull(), // #LIT-047
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    openedBy: uuid('opened_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    producerId: uuid('producer_id').references(() => users.id, { onDelete: 'set null' }),
    type: text('type').notNull(), // quality | quantity | payment | other
    description: text('description').notNull(),
    status: text('status').notNull().default('open'), // open | in_progress | resolved
    resolution: text('resolution'), // refund_full | refund_partial | rejected
    refundFcfa: integer('refund_fcfa').notNull().default(0),
    adminNote: text('admin_note'),
    /** API-WEB-008 : agent de l'équipe qui suit le dossier, première réponse (délai cible). */
    assignedTo: uuid('assigned_to').references(() => users.id, { onDelete: 'set null' }),
    firstResponseAt: timestamp('first_response_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    index('disputes_status_idx').on(t.status, t.createdAt),
    index('disputes_order_idx').on(t.orderId),
  ],
);

/** Support (API-WEB-010) : demandes traitées par l'équipe, sans jamais exposer de secret. */
export const supportTickets = pgTable(
  'support_tickets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    number: integer('number').notNull(), // SUP-9042
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    contactPhone: text('contact_phone'),
    request: text('request').notNull(),
    control: text('control').notNull().default('info'), // identite | double_verification | info
    priority: text('priority').notNull().default('normale'), // haute | moyenne | normale
    status: text('status').notNull().default('ouvert'), // ouvert | en_cours | resolu
    assignedTo: uuid('assigned_to').references(() => users.id, { onDelete: 'set null' }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    firstResponseAt: timestamp('first_response_at', { withTimezone: true }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('support_tickets_status_idx').on(t.status, t.createdAt)],
);

/** Récupération de compte (changement de téléphone) : préparée par le support, confirmée par un autre membre. */
export const accountRecoveries = pgTable('account_recoveries', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  newPhone: text('new_phone').notNull(),
  ticketId: uuid('ticket_id').references(() => supportTickets.id, { onDelete: 'set null' }),
  reason: text('reason').notNull(),
  requestedBy: uuid('requested_by').references(() => users.id, { onDelete: 'set null' }),
  decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('en_attente'), // en_attente | approuvee | refusee
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
});
