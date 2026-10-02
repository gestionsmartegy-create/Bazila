import { z } from 'zod';

export const ProductCategory = z.enum([
  'legumes',
  'fruits',
  'cereales',
  'legumineuses',
  'tubercules',
  'epices',
]);
export type ProductCategory = z.infer<typeof ProductCategory>;

export const CATEGORY_LABELS: Record<ProductCategory, string> = {
  legumes: 'Légumes',
  fruits: 'Fruits',
  cereales: 'Céréales',
  legumineuses: 'Légumineuses',
  tubercules: 'Tubercules',
  epices: 'Épices',
};

export const ProductStatus = z.enum(['draft', 'active', 'paused', 'archived']);
export type ProductStatus = z.infer<typeof ProductStatus>;

/** Région administrative du Sénégal (filtre « Région du producteur », US-ACH-002). */
export const Region = z.enum([
  'dakar',
  'thies',
  'saint-louis',
  'louga',
  'kaolack',
  'fatick',
  'kaffrine',
  'diourbel',
  'tambacounda',
  'kedougou',
  'kolda',
  'sedhiou',
  'ziguinchor',
  'matam',
]);
export type Region = z.infer<typeof Region>;
