import type { ProductCategory, Region } from '@bazila/shared';

/** Producteurs et produits de démonstration, repris des maquettes (prix FCFA/kg). */
export const DEMO_PRODUCERS: {
  phone: string;
  firstName: string;
  lastName: string;
  region: Region;
  commune: string;
  certified: boolean;
  bio: string;
}[] = [
  {
    phone: '+221770000101',
    firstName: 'Modou',
    lastName: 'Diallo',
    region: 'dakar',
    commune: 'Niayes',
    certified: true,
    bio: 'Agriculteur à Niayes depuis 15 ans. Spécialiste tomates et oignons.',
  },
  {
    phone: '+221770000102',
    firstName: 'Coopérative',
    lastName: 'Niayes',
    region: 'dakar',
    commune: 'Niayes',
    certified: false,
    bio: 'Coopérative maraîchère, 40 producteurs.',
  },
  {
    phone: '+221770000103',
    firstName: 'Ibrahima',
    lastName: 'Sow',
    region: 'kaolack',
    commune: 'Kaolack',
    certified: true,
    bio: 'Céréales et légumineuses du Saloum.',
  },
  {
    phone: '+221770000104',
    firstName: 'Awa',
    lastName: 'Fall',
    region: 'louga',
    commune: 'Louga',
    certified: false,
    bio: 'Oignons et piments, récolte de saison.',
  },
  {
    phone: '+221770000105',
    firstName: 'Cheikh',
    lastName: 'Ba',
    region: 'ziguinchor',
    commune: 'Bignona',
    certified: true,
    bio: 'Vergers de mangues Kent en Casamance.',
  },
];

export const DEMO_PRODUCTS: {
  producer: string;
  name: string;
  category: ProductCategory;
  price: number;
  qty: number;
  description: string;
  delivery?: boolean;
  pickup?: boolean;
  rating?: [number, number];
}[] = [
  {
    producer: '+221770000101',
    name: 'Tomates fraîches',
    category: 'legumes',
    price: 500,
    qty: 100,
    description: 'Tomates rondes récoltées à maturité, calibre moyen.',
    rating: [49, 32],
  },
  {
    producer: '+221770000101',
    name: 'Tomates cerises',
    category: 'legumes',
    price: 450,
    qty: 0,
    description: 'Petites tomates sucrées, idéales en salade.',
    rating: [47, 12],
  },
  {
    producer: '+221770000104',
    name: 'Oignons violets',
    category: 'legumes',
    price: 350,
    qty: 800,
    description: 'Oignons violets de Louga, bonne conservation.',
    rating: [46, 21],
  },
  {
    producer: '+221770000104',
    name: 'Oignons secs',
    category: 'legumes',
    price: 200,
    qty: 1200,
    description: 'Oignons secs en sacs de 25 kg.',
  },
  {
    producer: '+221770000104',
    name: 'Piments doux',
    category: 'epices',
    price: 520,
    qty: 300,
    description: 'Piments doux frais.',
    rating: [48, 9],
  },
  {
    producer: '+221770000105',
    name: 'Mangues Kent',
    category: 'fruits',
    price: 800,
    qty: 0,
    description: 'Mangues Kent de Casamance, calibre export.',
    rating: [50, 44],
  },
  {
    producer: '+221770000105',
    name: 'Oranges',
    category: 'fruits',
    price: 400,
    qty: 250,
    description: 'Oranges juteuses.',
  },
  {
    producer: '+221770000103',
    name: 'Mil souna',
    category: 'cereales',
    price: 280,
    qty: 2000,
    description: 'Mil souna battu, sacs de 50 kg.',
    rating: [45, 17],
  },
  {
    producer: '+221770000103',
    name: 'Maïs',
    category: 'cereales',
    price: 250,
    qty: 1500,
    description: 'Maïs grain sec.',
  },
  {
    producer: '+221770000103',
    name: 'Niébé',
    category: 'legumineuses',
    price: 600,
    qty: 400,
    description: 'Haricots niébé, récolte récente.',
  },
  {
    producer: '+221770000103',
    name: 'Arachides en coque',
    category: 'legumineuses',
    price: 450,
    qty: 3000,
    description: 'Arachides en coque, qualité huilerie ou bouche.',
  },
  {
    producer: '+221770000102',
    name: 'Pommes de terre',
    category: 'tubercules',
    price: 300,
    qty: 900,
    description: 'Pommes de terre de Niayes.',
    pickup: false,
  },
  {
    producer: '+221770000102',
    name: 'Carottes',
    category: 'legumes',
    price: 350,
    qty: 500,
    description: 'Carottes fraîches.',
  },
  {
    producer: '+221770000102',
    name: 'Choux',
    category: 'legumes',
    price: 250,
    qty: 600,
    description: 'Choux pommés.',
  },
  {
    producer: '+221770000102',
    name: 'Patates douces',
    category: 'tubercules',
    price: 280,
    qty: 700,
    description: 'Patates douces à chair orange.',
  },
  {
    producer: '+221770000101',
    name: 'Aubergines',
    category: 'legumes',
    price: 400,
    qty: 150,
    description: 'Aubergines violettes.',
  },
  {
    producer: '+221770000105',
    name: 'Citrons verts',
    category: 'fruits',
    price: 700,
    qty: 120,
    description: 'Citrons verts très parfumés.',
  },
  {
    producer: '+221770000104',
    name: 'Gombo',
    category: 'legumes',
    price: 650,
    qty: 80,
    description: 'Gombo frais du jour.',
    delivery: false,
  },
];

export const DEMO_KIOSKS: {
  name: string;
  address: string;
  commune: string;
  region: Region;
  lat: number;
  lng: number;
  phone: string;
}[] = [
  {
    name: 'Kiosque BAZILA Parcelles Assainies',
    address: 'Rue 10 × Rue 22, Parcelles Assainies',
    commune: 'Parcelles Assainies',
    region: 'dakar',
    lat: 14.7646,
    lng: -17.4254,
    phone: '+221770000201',
  },
  {
    name: 'Kiosque BAZILA Pikine',
    address: 'Marché Zinc, Pikine',
    commune: 'Pikine',
    region: 'dakar',
    lat: 14.7549,
    lng: -17.3906,
    phone: '+221770000202',
  },
  {
    name: 'Kiosque BAZILA Plateau',
    address: 'Avenue Lamine Guèye, Plateau',
    commune: 'Dakar-Plateau',
    region: 'dakar',
    lat: 14.6708,
    lng: -17.4371,
    phone: '+221770000203',
  },
  {
    name: 'Kiosque BAZILA Thiès',
    address: 'Marché central, Thiès',
    commune: 'Thiès',
    region: 'thies',
    lat: 14.7886,
    lng: -16.9246,
    phone: '+221770000204',
  },
];

/** Prix du marché de référence (maquette « Prix du marché & alertes »). */
export const DEMO_MARKET_PRICES: {
  name: string;
  category: ProductCategory;
  price: number;
  trend: number;
}[] = [
  { name: 'Tomates', category: 'legumes', price: 380, trend: 8 },
  { name: 'Oignons', category: 'legumes', price: 210, trend: -3 },
  { name: 'Piments', category: 'epices', price: 520, trend: 2 },
  { name: 'Mil', category: 'cereales', price: 95, trend: 0 },
  { name: 'Mangues', category: 'fruits', price: 150, trend: 15 },
  { name: 'Pommes de terre', category: 'tubercules', price: 300, trend: 5 },
  { name: 'Carottes', category: 'legumes', price: 350, trend: -2 },
  { name: 'Arachides', category: 'legumineuses', price: 450, trend: 4 },
  { name: 'Maïs', category: 'cereales', price: 250, trend: 1 },
  { name: 'Poivrons', category: 'legumes', price: 650, trend: 15 },
];
