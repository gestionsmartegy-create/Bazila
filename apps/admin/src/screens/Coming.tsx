import { useRouterState } from '@tanstack/react-router';
import { navFor } from '../layout/nav';
import { Banner, PageHeader } from '../ui';

/** Rubriques du milestone M11 : la page existe, l'écran arrive avec sa tâche backend. */
const PLAN: Record<string, { subtitle: string; issue: number; api: string }> = {
  '/transactions': {
    subtitle: 'Suivez les encaissements, commissions et exceptions de paiement.',
    issue: 111,
    api: 'API-WEB-006 (#125)',
  },
  '/paiements': {
    subtitle: 'Validez les retraits après lecture des contrôles de sécurité.',
    issue: 112,
    api: 'API-WEB-007 (#126)',
  },
  '/kiosques': {
    subtitle: 'Validez, supervisez et sécurisez chaque point de vente du réseau.',
    issue: 114,
    api: 'API-WEB-009 (#128)',
  },
  '/support': {
    subtitle: 'Résolvez les demandes sans accéder aux secrets ni contourner les contrôles.',
    issue: 115,
    api: 'API-WEB-010 (#129)',
  },
  '/acces': {
    subtitle:
      'Attribuez le juste niveau d’accès, avec des contrôles vérifiables pour chaque équipe.',
    issue: 116,
    api: 'API-WEB-011 (#130)',
  },
  '/securite': {
    subtitle: 'Surveillez les sessions, récupérations de compte et changements sensibles.',
    issue: 117,
    api: 'API-WEB-012 (#131)',
  },
  '/rapports': {
    subtitle: 'Préparez les synthèses opérationnelles et financières du réseau.',
    issue: 118,
    api: 'API-WEB-013 (#132)',
  },
};

export function Coming() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const nav = navFor(path);
  const plan = PLAN[path];
  if (!nav || !plan) return null;
  return (
    <>
      <PageHeader
        eyebrow={`${nav.code} · ${nav.section}`}
        title={nav.label}
        subtitle={plan.subtitle}
      />
      <Banner tone="amber" title="Rubrique en cours de construction">
        L’écran est conçu (Figma {nav.code}) et arrive avec sa tâche backend {plan.api}, story #
        {plan.issue}.
      </Banner>
    </>
  );
}
