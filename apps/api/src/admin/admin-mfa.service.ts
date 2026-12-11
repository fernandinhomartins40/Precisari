import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ErrorCode, type AdminMfaSetupDto, type AdminMfaStatusDto, type AuthSession } from '@precisari/shared';
import { AppError } from '../common/app-error';
import { AuditService } from '../common/audit.service';
import { DATA_CIPHER } from '../common/cipher.provider';
import type { DataCipher } from '../common/crypto';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { mfaFresh } from '../auth/guards';
import type { AuthUser } from '../auth/auth.types';
import { TokenService } from '../auth/token.service';
import { generateTotpSecret, otpauthUrl, verifyTotp } from '../auth/totp';
import { PrismaService } from '../prisma/prisma.service';
import { toUserDto } from '../users/user.mapper';

/** Failed codes allowed per admin in the window before the check locks for the rest of it. */
export const MFA_MAX_FAILURES = 10;
export const MFA_FAILURE_WINDOW_MS = 15 * 60_000;

const invalidCode = (message = 'Código incorreto. Confira o aplicativo e tente de novo.'): AppError =>
  new AppError(HttpStatus.BAD_REQUEST, ErrorCode.MFA_INVALID, message);

/**
 * Admin second factor (TOTP, RFC 6238). Setup stores an encrypted secret; enable proves the app has it;
 * verify unlocks the admin routes for ADMIN_MFA_TTL_HOURS by issuing a session whose family carries mfaAt.
 * Every step is audited; codes are single-use (totpLastStep) and failures lock the check for a while.
 */
@Injectable()
export class AdminMfaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    @Inject(DATA_CIPHER) private readonly cipher: DataCipher,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async status(user: AuthUser): Promise<AdminMfaStatusDto> {
    const u = await this.prisma.user.findUnique({ where: { id: user.id }, select: { totpEnabledAt: true } });
    return { enabled: Boolean(u?.totpEnabledAt), verified: mfaFresh(user, this.env), required: this.env.ADMIN_REQUIRE_MFA };
  }

  async setup(user: AuthUser): Promise<AdminMfaSetupDto> {
    const u = await this.adminRow(user.id);
    if (this.env.REVIEW_LOGIN_EMAIL.includes(u.email.toLowerCase())) {
      throw new AppError(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, 'Contas de revisão das lojas não acessam o painel interno');
    }
    if (u.totpEnabledAt) {
      throw new AppError(HttpStatus.CONFLICT, ErrorCode.CONFLICT, 'Já existe um aplicativo autenticador vinculado a esta conta');
    }
    const secret = generateTotpSecret();
    await this.prisma.user.update({ where: { id: u.id }, data: { totpSecretEnc: this.cipher.encrypt(secret), totpLastStep: null } });
    await this.audit.log(u.id, 'admin.mfa.setup_started', {});
    return { secret, otpauthUrl: otpauthUrl(this.env.TOTP_ISSUER, u.email, secret) };
  }

  async enable(user: AuthUser, code: string, userAgent?: string): Promise<AuthSession> {
    const u = await this.adminRow(user.id);
    if (u.totpEnabledAt) {
      throw new AppError(HttpStatus.CONFLICT, ErrorCode.CONFLICT, 'Já existe um aplicativo autenticador vinculado a esta conta');
    }
    if (!u.totpSecretEnc) throw new AppError(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION, 'Comece pela configuração do aplicativo');
    const step = await this.check(u.id, u.totpSecretEnc, code);
    const claimed = await this.prisma.user.updateMany({
      where: { id: u.id, totpEnabledAt: null },
      data: { totpEnabledAt: new Date(), totpLastStep: step },
    });
    if (claimed.count !== 1) {
      throw new AppError(HttpStatus.CONFLICT, ErrorCode.CONFLICT, 'Já existe um aplicativo autenticador vinculado a esta conta');
    }
    await this.audit.log(u.id, 'admin.mfa.enabled', {});
    return this.session(u.id, userAgent);
  }

  async verify(user: AuthUser, code: string, userAgent?: string): Promise<AuthSession> {
    const u = await this.adminRow(user.id);
    if (!u.totpEnabledAt || !u.totpSecretEnc) {
      throw new AppError(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION, 'Ative a verificação em duas etapas primeiro');
    }
    const step = await this.check(u.id, u.totpSecretEnc, code);
    // Single use: only a step newer than the last accepted one unlocks (concurrent requests race on this update).
    const claimed = await this.prisma.user.updateMany({
      where: { id: u.id, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] },
      data: { totpLastStep: step },
    });
    if (claimed.count !== 1) {
      await this.audit.log(u.id, 'admin.mfa.failed', { reason: 'reused' });
      throw invalidCode('Esse código já foi usado. Espere o próximo aparecer no aplicativo.');
    }
    await this.audit.log(u.id, 'admin.mfa.verified', {});
    return this.session(u.id, userAgent);
  }

  /** Current DB row of an ADMIN (the token's role could be stale). */
  private async adminRow(id: string) {
    const u = await this.prisma.user.findUnique({ where: { id } });
    if (!u || u.deletedAt || u.role !== 'ADMIN') throw new AppError(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, 'Acesso restrito');
    return u;
  }

  private async check(userId: string, secretEnc: string, code: string): Promise<number> {
    const failures = await this.prisma.auditLog.count({
      where: { userId, action: 'admin.mfa.failed', createdAt: { gt: new Date(Date.now() - MFA_FAILURE_WINDOW_MS) } },
    });
    if (failures >= MFA_MAX_FAILURES) {
      throw new AppError(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED, 'Muitas tentativas. Espere 15 minutos e tente de novo.');
    }
    const step = verifyTotp(this.cipher.decrypt(secretEnc), code, Date.now());
    if (step === null) {
      await this.audit.log(userId, 'admin.mfa.failed', { reason: 'wrong_code' });
      throw invalidCode();
    }
    return step;
  }

  private async session(userId: string, userAgent?: string): Promise<AuthSession> {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { subscription: true } });
    const tokens = await this.tokens.issue({ id: u.id, email: u.email, role: u.role }, userAgent, new Date());
    return { ...tokens, user: toUserDto(u) };
  }
}
