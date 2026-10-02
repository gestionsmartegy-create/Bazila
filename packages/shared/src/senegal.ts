/** Référentiel administratif du Sénégal : 14 régions, 46 départements, centroïdes approximatifs (US-PROF-004). */
export interface RegionInfo {
  code: string;
  name: string;
  lat: number;
  lng: number;
  departments: string[];
}

export const SENEGAL_REGIONS: RegionInfo[] = [
  {
    code: 'dakar',
    name: 'Dakar',
    lat: 14.72,
    lng: -17.36,
    departments: ['Dakar', 'Guédiawaye', 'Keur Massar', 'Pikine', 'Rufisque'],
  },
  {
    code: 'thies',
    name: 'Thiès',
    lat: 14.8,
    lng: -16.93,
    departments: ['Mbour', 'Thiès', 'Tivaouane'],
  },
  {
    code: 'diourbel',
    name: 'Diourbel',
    lat: 14.73,
    lng: -16.08,
    departments: ['Bambey', 'Diourbel', 'Mbacké'],
  },
  {
    code: 'louga',
    name: 'Louga',
    lat: 15.62,
    lng: -15.62,
    departments: ['Kébémer', 'Linguère', 'Louga'],
  },
  {
    code: 'saint-louis',
    name: 'Saint-Louis',
    lat: 16.03,
    lng: -15.5,
    departments: ['Dagana', 'Podor', 'Saint-Louis'],
  },
  {
    code: 'matam',
    name: 'Matam',
    lat: 15.3,
    lng: -13.6,
    departments: ['Kanel', 'Matam', 'Ranérou'],
  },
  {
    code: 'fatick',
    name: 'Fatick',
    lat: 14.33,
    lng: -16.41,
    departments: ['Fatick', 'Foundiougne', 'Gossas'],
  },
  {
    code: 'kaolack',
    name: 'Kaolack',
    lat: 14.15,
    lng: -16.07,
    departments: ['Guinguinéo', 'Kaolack', 'Nioro du Rip'],
  },
  {
    code: 'kaffrine',
    name: 'Kaffrine',
    lat: 14.1,
    lng: -15.55,
    departments: ['Birkelane', 'Kaffrine', 'Koungheul', 'Malem-Hodar'],
  },
  {
    code: 'tambacounda',
    name: 'Tambacounda',
    lat: 13.77,
    lng: -13.67,
    departments: ['Bakel', 'Goudiry', 'Koumpentoum', 'Tambacounda'],
  },
  {
    code: 'kedougou',
    name: 'Kédougou',
    lat: 12.56,
    lng: -12.17,
    departments: ['Kédougou', 'Salémata', 'Saraya'],
  },
  {
    code: 'kolda',
    name: 'Kolda',
    lat: 12.9,
    lng: -14.95,
    departments: ['Kolda', 'Médina Yoro Foulah', 'Vélingara'],
  },
  {
    code: 'sedhiou',
    name: 'Sédhiou',
    lat: 12.7,
    lng: -15.56,
    departments: ['Bounkiling', 'Goudomp', 'Sédhiou'],
  },
  {
    code: 'ziguinchor',
    name: 'Ziguinchor',
    lat: 12.58,
    lng: -16.27,
    departments: ['Bignona', 'Oussouye', 'Ziguinchor'],
  },
];

/** Région la plus proche d'un point GPS (distance plane suffisante à cette échelle). */
export function nearestRegion(lat: number, lng: number): RegionInfo {
  let best = SENEGAL_REGIONS[0]!;
  let bestD = Infinity;
  for (const r of SENEGAL_REGIONS) {
    const d = (r.lat - lat) ** 2 + ((r.lng - lng) * Math.cos((lat * Math.PI) / 180)) ** 2;
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return best;
}
