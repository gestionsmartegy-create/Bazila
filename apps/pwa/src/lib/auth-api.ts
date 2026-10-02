import { api } from './api.js';

export interface OtpRequestResponse {
  maskedPhone: string;
  channel: 'sms' | 'email';
  expiresInSec: number;
  resendInSec: number;
  /** Présent uniquement en dev/staging (OTP_EXPOSE_CODE). */
  devCode?: string;
}
export interface OtpVerifyResponse {
  onboardingToken: string;
  isNewUser: boolean;
}

export const requestOtp = (phone: string, channel: 'sms' | 'email' = 'sms') =>
  api<OtpRequestResponse>('/v1/auth/otp/request', { json: { phone, channel } });
export const verifyOtp = (phone: string, code: string) =>
  api<OtpVerifyResponse>('/v1/auth/otp/verify', { json: { phone, code } });
