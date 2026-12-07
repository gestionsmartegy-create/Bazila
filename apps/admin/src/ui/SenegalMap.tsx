import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

export interface MapPin {
  id: string;
  lat: number;
  lng: number;
  label: string;
  detail?: string;
  /** Couleur du point (statut). */
  color: string;
  /** Taille relative (1 = normal), par ex. pour un volume. */
  weight?: number;
}

/** Cadre du Sénégal (sud-ouest, nord-est). */
const SENEGAL: L.LatLngBoundsExpression = [
  [12.2, -17.6],
  [16.8, -11.3],
];

/**
 * Carte interactive du Sénégal : fond clair, un point par élément (kiosque, producteur…),
 * survol = nom, clic = action. Fond de carte © OpenStreetMap.
 */
export function SenegalMap({
  pins,
  onSelect,
  height = 340,
}: {
  pins: MapPin[];
  onSelect?: (id: string) => void;
  height?: number;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const select = useRef(onSelect);
  select.current = onSelect;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, {
      zoomControl: true,
      scrollWheelZoom: false,
      attributionControl: true,
      maxBounds: [
        [10.5, -19.5],
        [18.5, -9.5],
      ],
      minZoom: 6,
    });
    // Tuiles OpenStreetMap (sans clé), désaturées pour laisser ressortir les points de couleur
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      className: 'grayscale-[0.75]',
      // Le site envoie « Referrer-Policy: no-referrer » ; OpenStreetMap refuse les tuiles sans
      // référent (403). On envoie seulement l'origine (admin.bazila.sn) pour les tuiles.
      referrerPolicy: 'strict-origin',
      maxZoom: 18,
    }).addTo(m);
    m.fitBounds(SENEGAL);
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const g = layer.current;
    if (!g) return;
    g.clearLayers();
    for (const p of pins) {
      const marker = L.circleMarker([p.lat, p.lng], {
        radius: 7 * (p.weight ?? 1),
        color: '#171717',
        opacity: 0.35,
        weight: 1,
        fillColor: p.color,
        fillOpacity: 0.9,
      });
      marker.bindTooltip(
        `<b>${escapeHtml(p.label)}</b>${p.detail ? `<br/>${escapeHtml(p.detail)}` : ''}`,
        { direction: 'top', offset: [0, -6] },
      );
      marker.on('click', () => select.current?.(p.id));
      marker.addTo(g);
    }
  }, [pins]);

  return (
    <div
      ref={el}
      style={{ height }}
      className="z-0 w-full overflow-hidden rounded-ctl border border-line"
      role="region"
      aria-label="Carte du Sénégal"
    />
  );
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
