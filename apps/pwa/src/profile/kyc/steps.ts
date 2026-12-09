import { FlipHorizontal2, IdCard, ScanFace, Sprout } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { KycDocType } from '../../lib/profile-api.js';
import type { Frame } from './CameraCapture.js';

export interface KycStepDef {
  type: KycDocType;
  icon: LucideIcon;
  facing: 'environment' | 'user';
  frame: Frame;
}

/** Ordre du parcours ; l'API indique lesquelles sont requises (exploitation : producteurs). */
export const KYC_STEPS: KycStepDef[] = [
  { type: 'cni_front', icon: IdCard, facing: 'environment', frame: 'card' },
  { type: 'cni_back', icon: FlipHorizontal2, facing: 'environment', frame: 'card' },
  { type: 'selfie', icon: ScanFace, facing: 'user', frame: 'selfie' },
  { type: 'farm', icon: Sprout, facing: 'environment', frame: 'none' },
];
