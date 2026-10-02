import type { OnboardingRole } from '@bazila/shared';
import { useEffect, useState } from 'react';
import { ChooseRole } from './screens/ChooseRole.js';
import { Splash } from './screens/Splash.js';

/**
 * M0 : enchaînement Splash → Choix du profil. Le routeur par rôle (TanStack Router)
 * et la reprise de session (US-AUTH-001) arrivent avec les stories suivantes.
 */
export function App() {
  const [step, setStep] = useState<'splash' | 'role' | 'done'>('splash');
  const [role, setRole] = useState<OnboardingRole | null>(null);

  useEffect(() => {
    if (step !== 'splash') return;
    const id = setTimeout(() => setStep('role'), 1500);
    return () => clearTimeout(id);
  }, [step]);

  if (step === 'splash') return <Splash />;
  if (step === 'role')
    return (
      <ChooseRole
        onContinue={(r) => {
          setRole(r);
          setStep('done');
        }}
      />
    );
  return (
    <main className="flex h-full items-center justify-center px-page text-center">
      <p className="text-title2">
        Profil choisi : <span className="text-primary">{role}</span>. Suite dans US-ONB-003.
      </p>
    </main>
  );
}
