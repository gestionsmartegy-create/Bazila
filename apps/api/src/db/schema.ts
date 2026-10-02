import { pgEnum, pgTable, text, timestamp, uuid, boolean, integer } from 'drizzle-orm/pg-core';

/**
 * Schéma initial (M0). Les tables métier (produits, offres, commandes, kiosques…)
 * arrivent avec leurs milestones. Les enums reflètent packages/shared.
 */
export const roleEnum = pgEnum('role', ['producteur', 'acheteur', 'franchise', 'admin', 'agent']);
export const languageEnum = pgEnum('language', ['wo', 'fr', 'ff', 'srr']);
export const kycStatusEnum = pgEnum('kyc_status', ['none', 'pending', 'approved', 'rejected']);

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
