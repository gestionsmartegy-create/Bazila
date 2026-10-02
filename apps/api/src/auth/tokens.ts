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

/**
 * Jeton d'accès (session courte). Le rafraîchissement par cookie et la connexion PIN/passkey
 * arrivent avec US-AUTH-001/002 ; d'ici là, durée 12 h pour permettre les tests.
 */
export interface AccessClaims {
  userId: string;
  roles: string[];
}

export async function signAccessToken(claims: AccessClaims, secret: string) {
  return new SignJWT({ roles: claims.roles })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.userId)
    .setAudience('bazila:access')
    .setIssuedAt()
    .setExpirationTime('12h')
    .sign(new TextEncoder().encode(secret));
}

export async function verifyAccessToken(token: string, secret: string): Promise<AccessClaims> {
  const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
    audience: 'bazila:access',
  });
  return {
    userId: String(payload.sub),
    roles: Array.isArray(payload['roles']) ? (payload['roles'] as string[]) : [],
  };
}
