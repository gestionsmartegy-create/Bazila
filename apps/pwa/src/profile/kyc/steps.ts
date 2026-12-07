import type { KycDocType } from '../../lib/profile-api.js';
import type { Frame } from './CameraCapture.js';

export interface KycStepDef {
  type: KycDocType;
  icon: string;
  facing: 'environment' | 'user';
  frame: Frame;
}

/** Ordre du parcours ; l'API indique lesquelles sont requises (exploitation : producteurs). */
export const KYC_STEPS: KycStepDef[] = [
  { type: 'cni_front', icon: '🪪', facing: 'environment', frame: 'card' },
  { type: 'cni_back', icon: '🔄', facing: 'environment', frame: 'card' },
  { type: 'selfie', icon: '🤳', facing: 'user', frame: 'selfie' },
  { type: 'farm', icon: '🌾', facing: 'environment', frame: 'none' },
];
