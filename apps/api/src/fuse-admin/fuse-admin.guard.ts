import { createHmac, timingSafeEqual } from 'node:crypto';
import { ArgumentsHost, CanActivate, Catch, ExceptionFilter, ExecutionContext, HttpException, HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { API_PREFIX } from '@precisari/shared';
import type { RawBodyRequest } from '../billing/billing.controller';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';

const MIN_KEY_LENGTH = 32;
const WINDOW_MS = 5 * 60_000;

/** hex(HMAC-SHA256(key, ts \n METHOD \n path+query from /fuse-admin/v1 \n raw body)). */
export function signFuse(key: string, ts: string, method: string, path: string, body: string): string {
  return createHmac('sha256', key).update(`${ts}\n${method}\n${path}\n${body}`).digest('hex');
}

/** Fuse Control signature check. Without FUSE_ADMIN_KEY the connector does not exist (404). */
@Injectable()
export class FuseAdminGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env) {}

  canActivate(ctx: ExecutionContext): boolean {
    const key = this.env.FUSE_ADMIN_KEY;
    if (key.length < MIN_KEY_LENGTH) throw new HttpException('Not found', HttpStatus.NOT_FOUND);
    const req = ctx.switchToHttp().getRequest<RawBodyRequest>();
    const ts = req.get('x-fuse-timestamp') ?? '';
    if (!/^\d{13}$/.test(ts) || Math.abs(Date.now() - Number(ts)) > WINDOW_MS) {
      throw new HttpException('Assinatura expirada ou ausente', HttpStatus.UNAUTHORIZED);
    }
    const path = req.originalUrl.slice(API_PREFIX.length);
    const expected = Buffer.from(signFuse(key, ts, req.method, path, req.rawBody?.toString('utf8') ?? ''));
    const received = Buffer.from(req.get('x-fuse-signature') ?? '');
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
      throw new HttpException('Assinatura inválida', HttpStatus.UNAUTHORIZED);
    }
    return true;
  }
}

/**
 * After FuseAdminGuard: the oldest active ADMIN is the author of whatever the panel does under /admin.
 * With no ADMIN account the audit row has no user (AuditLog.userId is optional); the signature still identifies the panel.
 */
@Injectable()
export class FusePanelAdminGuard implements CanActivate {
  private readonly log = new Logger('FusePanel');

  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<RawBodyRequest & { user?: AuthUser }>();
    const admin = await this.prisma.user.findFirst({
      where: { role: 'ADMIN', deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true, email: true, role: true },
    });
    req.user = admin ?? { id: null as unknown as string, email: 'fuse-control', role: 'ADMIN' };
    if (req.method !== 'GET') this.log.warn(`${req.method} ${req.originalUrl} by ${JSON.stringify((req.get('x-fuse-actor') ?? '?').slice(0, 100))}`);
    return true;
  }
}

/** The Fuse Admin contract wants { error } instead of this API's { code, message }. */
@Catch(HttpException)
export class FuseAdminErrorFilter implements ExceptionFilter {
  catch(err: HttpException, host: ArgumentsHost): void {
    host.switchToHttp().getResponse<Response>().status(err.getStatus()).json({ error: err.message });
  }
}
