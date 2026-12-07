import type { ProductCategory, Region } from '@bazila/shared';

/**
 * Données fictives pour la formation du Control Room. Tous les numéros sont dans la plage de test
 * +22177000xxxx et aucun ne correspond à une vraie personne. Les pièces d'identité générées portent
 * la mention « SPÉCIMEN – FORMATION ».
 */

export type TrainingKyc = 'approved' | 'pending' | 'second' | 'rejected' | 'none';
export interface TrainingProducer {
  phone: string;
  firstName: string;
  lastName: string;
  region: Region;
  commune: string;
  surfaceDha: number;
  kyc: TrainingKyc;
  /** Motif de refus (code KYC_REJECT_REASONS) et précision, pour kyc = rejected. */
  rejection?: { code: string; label: string; details: string };
  /** Dossier renvoyé après un premier refus (risque élevé : refus antérieur + attente). */
  resubmitted?: { code: string; details: string };
  /** Soumis il y a N heures (sinon entre 1 et 20 jours). */
  submittedHoursAgo?: number;
  certified?: boolean;
  bio: string;
  products: {
    name: string;
    category: ProductCategory;
    price: number;
    qty: number;
    status?: 'active' | 'paused' | 'draft';
  }[];
}

export const TRAINING_PRODUCERS: TrainingProducer[] = [
  {
    phone: '+221770000121',
    firstName: 'Moussa',
    lastName: 'Diop',
    region: 'thies',
    commune: 'Tivaouane',
    surfaceDha: 45,
    kyc: 'approved',
    certified: true,
    bio: 'Maraîcher dans les Niayes depuis 15 ans, oignons et carottes de saison.',
    products: [
      { name: 'Oignon violet de Galmi', category: 'legumes', price: 450, qty: 1800 },
      { name: 'Carotte des Niayes', category: 'legumes', price: 550, qty: 900 },
      { name: 'Chou pommé', category: 'legumes', price: 400, qty: 600 },
    ],
  },
  {
    phone: '+221770000122',
    firstName: 'Awa',
    lastName: 'Ndiaye',
    region: 'saint-louis',
    commune: 'Ross Béthio',
    surfaceDha: 120,
    kyc: 'approved',
    certified: true,
    bio: 'Riziculture irriguée dans la vallée du fleuve, riz blanc décortiqué sur place.',
    products: [
      { name: 'Riz blanc de la vallée', category: 'cereales', price: 420, qty: 5000 },
      { name: 'Tomate industrielle', category: 'legumes', price: 300, qty: 2500 },
    ],
  },
  {
    phone: '+221770000123',
    firstName: 'Alassane',
    lastName: 'Sow',
    region: 'kaolack',
    commune: 'Nioro du Rip',
    surfaceDha: 80,
    kyc: 'approved',
    bio: 'Arachide et mil du bassin arachidier, récolte 2026.',
    products: [
      { name: 'Arachide décortiquée', category: 'legumineuses', price: 900, qty: 3000 },
      { name: 'Mil souna', category: 'cereales', price: 380, qty: 2200 },
      { name: 'Niébé blanc', category: 'legumineuses', price: 850, qty: 700 },
    ],
  },
  {
    phone: '+221770000124',
    firstName: 'Mariama',
    lastName: 'Ba',
    region: 'ziguinchor',
    commune: 'Bignona',
    surfaceDha: 60,
    kyc: 'approved',
    bio: 'Vergers de Casamance : mangues Kent, agrumes et noix de cajou.',
    products: [
      { name: 'Mangue Kent', category: 'fruits', price: 800, qty: 1500 },
      { name: 'Noix de cajou brute', category: 'fruits', price: 700, qty: 1200 },
      { name: 'Orange de Casamance', category: 'fruits', price: 600, qty: 400, status: 'paused' },
    ],
  },
  {
    phone: '+221770000125',
    firstName: 'Cheikh',
    lastName: 'Fall',
    region: 'louga',
    commune: 'Kébémer',
    surfaceDha: 30,
    kyc: 'pending',
    bio: 'Pastèques et patates douces sur sols dior.',
    products: [
      { name: 'Pastèque', category: 'fruits', price: 250, qty: 4000 },
      { name: 'Patate douce', category: 'tubercules', price: 400, qty: 1100 },
    ],
  },
  {
    phone: '+221770000126',
    firstName: 'Khady',
    lastName: 'Diouf',
    region: 'fatick',
    commune: 'Foundiougne',
    surfaceDha: 25,
    kyc: 'pending',
    resubmitted: {
      code: 'selfie_mismatch',
      details: 'Selfie trop sombre, visage non reconnaissable.',
    },
    submittedHoursAgo: 52,
    bio: 'Groupement de femmes : bissap, gombo et piment.',
    products: [
      { name: 'Bissap rouge séché', category: 'epices', price: 2500, qty: 300 },
      { name: 'Gombo frais', category: 'legumes', price: 1000, qty: 350 },
    ],
  },
  {
    phone: '+221770000127',
    firstName: 'Ousmane',
    lastName: 'Sy',
    region: 'matam',
    commune: 'Kanel',
    surfaceDha: 50,
    kyc: 'second',
    bio: 'Sorgho et maïs le long du fleuve.',
    products: [
      { name: 'Maïs grain', category: 'cereales', price: 330, qty: 2600 },
      { name: 'Sorgho', category: 'cereales', price: 360, qty: 1500 },
    ],
  },
  {
    phone: '+221770000128',
    firstName: 'Ndeye',
    lastName: 'Faye',
    region: 'diourbel',
    commune: 'Bambey',
    surfaceDha: 20,
    kyc: 'rejected',
    rejection: {
      code: 'illisible',
      label: 'Photo illisible ou floue',
      details: 'Le recto de la carte est flou, le numéro ne se lit pas.',
    },
    bio: 'Niébé et bissap, vente en gros.',
    products: [{ name: 'Niébé rouge', category: 'legumineuses', price: 800, qty: 500 }],
  },
  {
    phone: '+221770000129',
    firstName: 'Abdoulaye',
    lastName: 'Kane',
    region: 'tambacounda',
    commune: 'Koumpentoum',
    surfaceDha: 70,
    kyc: 'rejected',
    rejection: {
      code: 'expire',
      label: 'Pièce expirée',
      details: 'Carte expirée en mars 2025 : refaire avec la nouvelle carte CEDEAO.',
    },
    bio: 'Coton et maïs, début de la vente directe.',
    products: [{ name: 'Maïs blanc', category: 'cereales', price: 320, qty: 900, status: 'draft' }],
  },
  {
    phone: '+221770000130',
    firstName: 'Fatou',
    lastName: 'Cissé',
    region: 'kolda',
    commune: 'Vélingara',
    surfaceDha: 15,
    kyc: 'none',
    bio: 'Nouvelle inscrite, dossier pas encore envoyé.',
    products: [{ name: 'Manioc', category: 'tubercules', price: 300, qty: 800 }],
  },
  {
    phone: '+221770000131',
    firstName: 'Babacar',
    lastName: 'Mbaye',
    region: 'thies',
    commune: 'Mbour',
    surfaceDha: 35,
    kyc: 'pending',
    submittedHoursAgo: 3,
    bio: 'Piment, aubergine et tomate cerise pour les restaurants de la Petite-Côte.',
    products: [
      { name: 'Piment antillais', category: 'epices', price: 1500, qty: 250 },
      { name: 'Aubergine violette', category: 'legumes', price: 600, qty: 500 },
    ],
  },
  {
    phone: '+221770000132',
    firstName: 'Seynabou',
    lastName: 'Gueye',
    region: 'sedhiou',
    commune: 'Goudomp',
    surfaceDha: 40,
    kyc: 'approved',
    bio: 'Banane plantain et igname de Moyenne-Casamance.',
    products: [
      { name: 'Banane plantain', category: 'fruits', price: 550, qty: 1300 },
      { name: 'Igname', category: 'tubercules', price: 650, qty: 700 },
    ],
  },
];

/** Acheteurs : restaurants, revendeuses, cantines, particuliers. */
export const TRAINING_BUYERS: [string, string, Region, string][] = [
  ['Aminata', 'Sarr', 'dakar', 'Médina'],
  ['Pape', 'Ndoye', 'dakar', 'Almadies'],
  ['Rokhaya', 'Mbengue', 'dakar', 'Grand Yoff'],
  ['Mamadou', 'Thiam', 'dakar', 'Plateau'],
  ['Coumba', 'Diallo', 'dakar', 'Pikine'],
  ['Lamine', 'Seck', 'dakar', 'Guédiawaye'],
  ['Astou', 'Niang', 'dakar', 'Ouakam'],
  ['Serigne', 'Lo', 'dakar', 'Rufisque'],
  ['Bineta', 'Camara', 'dakar', 'Keur Massar'],
  ['Alioune', 'Gaye', 'dakar', 'Yoff'],
  ['Dieynaba', 'Sall', 'dakar', 'Mermoz'],
  ['Modou', 'Ka', 'dakar', 'Parcelles Assainies'],
  ['Adja', 'Touré', 'thies', 'Thiès Nord'],
  ['Saliou', 'Dieng', 'thies', 'Mbour'],
  ['Yacine', 'Bâ', 'saint-louis', 'Sor'],
  ['Omar', 'Wade', 'saint-louis', 'Ndar Toute'],
  ['Mame Diarra', 'Samb', 'kaolack', 'Médina Baye'],
  ['Elhadji', 'Ndour', 'kaolack', 'Kasnack'],
  ['Ramatoulaye', 'Kebe', 'ziguinchor', 'Boucotte'],
  ['Souleymane', 'Badji', 'ziguinchor', 'Lyndiane'],
  ['Nogaye', 'Diagne', 'diourbel', 'Touba'],
  ['Thierno', 'Barry', 'tambacounda', 'Médina Coura'],
  ['Marieme', 'Sene', 'fatick', 'Escale'],
  ['Idrissa', 'Mane', 'kolda', 'Sikilo'],
];
export const buyerPhone = (i: number) => `+2217700003${String(i + 1).padStart(2, '0')}`;

export interface TrainingKiosk {
  name: string;
  address: string;
  commune: string;
  region: string;
  lat: number;
  lng: number;
  phone: string;
  status: 'a_valider' | 'en_audit' | 'actif' | 'sous_surveillance';
  franchisee?: { phone: string; firstName: string; lastName: string };
  surveillance?: string;
}
export const TRAINING_KIOSKS: TrainingKiosk[] = [
  {
    name: 'Kiosque Thiès Escale',
    address: 'Avenue Léopold Sédar Senghor, face gare routière',
    commune: 'Thiès Est',
    region: 'Thiès',
    lat: 14.791,
    lng: -16.9256,
    phone: '+221770000211',
    status: 'actif',
    franchisee: { phone: '+221770000111', firstName: 'Mbaye', lastName: 'Ndiaye' },
  },
  {
    name: 'Kiosque Saint-Louis Sor',
    address: 'Marché de Sor, entrée nord',
    commune: 'Sor',
    region: 'Saint-Louis',
    lat: 16.0179,
    lng: -16.4896,
    phone: '+221770000212',
    status: 'actif',
    franchisee: { phone: '+221770000112', firstName: 'Aïssatou', lastName: 'Fall' },
  },
  {
    name: 'Kiosque Kaolack Médina',
    address: 'Marché central, allée des céréales',
    commune: 'Médina Baye',
    region: 'Kaolack',
    lat: 14.152,
    lng: -16.0726,
    phone: '+221770000213',
    status: 'sous_surveillance',
    surveillance: 'Écart de caisse de 18 500 FCFA constaté au dernier inventaire',
    franchisee: { phone: '+221770000113', firstName: 'Assane', lastName: 'Diouf' },
  },
  {
    name: 'Kiosque Ziguinchor Boucotte',
    address: 'Rond-point Boucotte, à côté de la pharmacie',
    commune: 'Boucotte',
    region: 'Ziguinchor',
    lat: 12.5681,
    lng: -16.2719,
    phone: '+221770000214',
    status: 'actif',
    franchisee: { phone: '+221770000114', firstName: 'Jeanne', lastName: 'Diatta' },
  },
  {
    name: 'Kiosque Fatick Escale',
    address: 'Route nationale 1, quartier Escale',
    commune: 'Fatick',
    region: 'Fatick',
    lat: 14.339,
    lng: -16.4111,
    phone: '+221770000215',
    status: 'actif',
    franchisee: { phone: '+221770000115', firstName: 'Daouda', lastName: 'Sène' },
  },
  {
    name: 'Kiosque Touba Ndamatou',
    address: 'Quartier Ndamatou, près du marché Ocass',
    commune: 'Touba',
    region: 'Diourbel',
    lat: 14.8667,
    lng: -15.8833,
    phone: '+221770000216',
    status: 'en_audit',
    franchisee: { phone: '+221770000116', firstName: 'Mor', lastName: 'Mbacké' },
  },
  {
    name: 'Kiosque Louga Artillerie',
    address: 'Quartier Artillerie, avenue principale',
    commune: 'Louga',
    region: 'Louga',
    lat: 15.6144,
    lng: -16.2287,
    phone: '+221770000217',
    status: 'en_audit',
  },
  {
    name: 'Kiosque Mbour Grand Mbour',
    address: 'Marché central de Mbour, porte 3',
    commune: 'Mbour',
    region: 'Thiès',
    lat: 14.4199,
    lng: -16.964,
    phone: '+221770000218',
    status: 'a_valider',
  },
  {
    name: 'Kiosque Tambacounda Médina Coura',
    address: 'Carrefour Médina Coura',
    commune: 'Tambacounda',
    region: 'Tambacounda',
    lat: 13.7707,
    lng: -13.6673,
    phone: '+221770000219',
    status: 'a_valider',
  },
  {
    name: 'Kiosque Kolda Sikilo',
    address: 'Sikilo, face au stade',
    commune: 'Kolda',
    region: 'Kolda',
    lat: 12.8939,
    lng: -14.9407,
    phone: '+221770000220',
    status: 'a_valider',
  },
];

export const TRAINING_AGENTS: [string, string, string][] = [
  ['+221770000141', 'Moustapha', 'Gning'],
  ['+221770000142', 'Ndèye Fatou', 'Mbodj'],
];

export const TRAINING_TICKETS: {
  buyer?: number;
  producer?: string;
  request: string;
  control: 'identite' | 'double_verification' | 'info';
  priority: 'haute' | 'moyenne' | 'normale';
  status: 'ouvert' | 'en_cours' | 'resolu';
  ageHours: number;
}[] = [
  {
    producer: '+221770000123',
    request:
      "A perdu sa puce Orange : demande de transférer son compte vers le +221770000199. Pièce d'identité montrée en visio.",
    control: 'identite',
    priority: 'haute',
    status: 'ouvert',
    ageHours: 3,
  },
  {
    buyer: 3,
    request:
      'Paiement Wave débité de 18 600 FCFA mais la commande reste « en attente de paiement ».',
    control: 'info',
    priority: 'haute',
    status: 'en_cours',
    ageHours: 6,
  },
  {
    producer: '+221770000131',
    request: 'Ne reçoit pas le code SMS à la connexion depuis hier soir.',
    control: 'double_verification',
    priority: 'moyenne',
    status: 'ouvert',
    ageHours: 20,
  },
  {
    buyer: 10,
    request: 'Demande une facture mensuelle au nom de son restaurant pour la comptabilité.',
    control: 'info',
    priority: 'moyenne',
    status: 'ouvert',
    ageHours: 30,
  },
  {
    producer: '+221770000125',
    request: 'Comment ajouter une deuxième photo à mon produit « Pastèque » ?',
    control: 'info',
    priority: 'normale',
    status: 'ouvert',
    ageHours: 48,
  },
  {
    producer: '+221770000122',
    request: 'Code PIN oublié, a demandé une réinitialisation (identité confirmée par rappel).',
    control: 'identite',
    priority: 'normale',
    status: 'resolu',
    ageHours: 120,
  },
];

/** Litiges : index de commande livrée récente (choisie dans le script), type, état et décision. */
export const TRAINING_DISPUTES: {
  type: 'quality' | 'quantity' | 'payment' | 'other';
  description: string;
  status: 'open' | 'in_progress' | 'resolved';
  resolution?: 'refund_full' | 'refund_partial' | 'rejected';
  refundShare?: number;
  note?: string;
}[] = [
  {
    type: 'quality',
    description: 'Une partie des mangues était trop mûre à la livraison, environ 8 kg abîmés.',
    status: 'open',
  },
  {
    type: 'quantity',
    description: 'Commandé 50 kg d’oignons, reçu 42 kg à la pesée devant le livreur.',
    status: 'open',
  },
  {
    type: 'payment',
    description: 'Payé deux fois par Orange Money (deux SMS de débit).',
    status: 'in_progress',
  },
  {
    type: 'quality',
    description: 'Riz avec beaucoup de brisures, ne correspond pas aux photos.',
    status: 'in_progress',
  },
  {
    type: 'quantity',
    description: 'Il manquait un sac de 25 kg de mil.',
    status: 'resolved',
    resolution: 'refund_partial',
    refundShare: 0.3,
    note: 'Pesée du kiosque confirmée : remboursement de la part manquante.',
  },
  {
    type: 'quality',
    description: 'Tomates écrasées pendant le transport.',
    status: 'resolved',
    resolution: 'refund_full',
    refundShare: 1,
    note: 'Photos à la réception concluantes, producteur d’accord.',
  },
  {
    type: 'other',
    description: 'Le livreur est arrivé avec 3 heures de retard.',
    status: 'resolved',
    resolution: 'rejected',
    note: 'Retard dû à la route nationale fermée ; marchandise conforme, pas de remboursement.',
  },
];
