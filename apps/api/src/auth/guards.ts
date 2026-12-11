import { CanActivate, ExecutionContext, HttpStatus, Inject, Injectable, createParamDecorator } from '@nestjs/common';
import { jwtVerify } from 'jose';
import type { Request } from 'express';
import { ErrorCode } from '@precisari/shared';
import { AppError } from '../common/app-error';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import type { AccessTokenClaims, AuthUser } from './auth.types';

type AuthedRequest = Request & { user?: AuthUser };

/** Verifies `Authorization: Bearer <jwt>` (HS256, JWT_ACCESS_SECRET) and sets req.user. */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new AppError(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHORIZED, 'Faça login para continuar');
    try {
      const { payload } = await jwtVerify(header.slice(7), new TextEncoder().encode(this.env.JWT_ACCESS_SECRET), {
        algorithms: ['HS256'],
      });
      const c = payload as unknown as AccessTokenClaims;
      req.user = { id: c.sub, email: c.email, role: c.role, ...(typeof c.mfa_at === 'number' ? { mfaAt: c.mfa_at } : {}) };
      return true;
    } catch {
      throw new AppError(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHORIZED, 'Sessão expirada');
    }
  }
}

/** true when the user passed the admin TOTP check less than ADMIN_MFA_TTL_HOURS ago. */
export function mfaFresh(user: AuthUser | undefined, env: Pick<Env, 'ADMIN_MFA_TTL_HOURS'>, nowMs = Date.now()): boolean {
  if (!user?.mfaAt) return false;
  const age = nowMs / 1000 - user.mfaAt;
  return age >= -60 && age < env.ADMIN_MFA_TTL_HOURS * 3600;
}

/** Role check only: ADMIN, with or without the second factor (used by the TOTP setup/verify routes). */
@Injectable()
export class AdminRoleGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    if (req.user?.role !== 'ADMIN') throw new AppError(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, 'Acesso restrito');
    return true;
  }
}

/**
 * Use after JwtAuthGuard: @UseGuards(JwtAuthGuard, AdminGuard). ADMIN role plus, unless ADMIN_REQUIRE_MFA=false,
 * a TOTP check within ADMIN_MFA_TTL_HOURS (403 MFA_REQUIRED tells the panel to ask for the code).
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    if (req.user?.role !== 'ADMIN') throw new AppError(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, 'Acesso restrito');
    if (this.env.ADMIN_REQUIRE_MFA && !mfaFresh(req.user, this.env)) {
      throw new AppError(HttpStatus.FORBIDDEN, ErrorCode.MFA_REQUIRED, 'Confirme o código do aplicativo autenticador');
    }
    return true;
  }
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!req.user) throw new AppError(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHORIZED, 'Faça login para continuar');
  return req.user;
});
