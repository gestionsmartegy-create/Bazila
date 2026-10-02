import { SignJWT, jwtVerify } from 'jose';

/**
 * Jeton d'onboarding : prouve que le numéro vient d'être vérifié par OTP.
 * Il n'ouvre pas de session ; il autorise seulement la création du profil (US-ONB-005)
 * ou la définition du PIN (US-AUTH-002). Durée 30 min.
 */
export interface OnboardingClaims {
  phone: string;
  isNewUser: boolean;
}

export async function signOnboardingToken(claims: OnboardingClaims, secret: string) {
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.phone)
    .setAudience('bazila:onboarding')
    .setIssuedAt()
    .setExpirationTime('30m')
    .sign(new TextEncoder().encode(secret));
}

export async function verifyOnboardingToken(
  token: string,
  secret: string,
): Promise<OnboardingClaims> {
  const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
    audience: 'bazila:onboarding',
  });
  return { phone: String(payload['phone']), isNewUser: Boolean(payload['isNewUser']) };
}
