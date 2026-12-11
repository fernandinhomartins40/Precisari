import type { UserRole } from '@precisari/shared';

/** Access token claims and the request user attached by JwtAuthGuard. */
export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  /** When the session passed the admin TOTP check (epoch seconds), if it did. */
  mfaAt?: number;
}
export interface AccessTokenClaims {
  sub: string;
  email: string;
  role: UserRole;
  /** Epoch seconds of the TOTP check of this session family (admin second factor). */
  mfa_at?: number;
}
