import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AdminMfaCodeBody, type AdminMfaSetupDto, type AdminMfaStatusDto, type AuthSession } from '@precisari/shared';
import { AdminRoleGuard, CurrentUser, JwtAuthGuard } from '../auth/guards';
import type { AuthUser } from '../auth/auth.types';
import { otpRateLimit } from '../common/throttler';
import { ZodPipe } from '../common/zod.pipe';
import { AdminMfaService } from './admin-mfa.service';

const CODE_THROTTLE = { default: { limit: otpRateLimit, ttl: 60_000 } };

/** Admin second factor (TOTP). ADMIN role only; these routes are what unlocks the rest of /admin. */
@ApiTags('admin')
@Controller('admin/mfa')
@UseGuards(JwtAuthGuard, AdminRoleGuard)
export class AdminMfaController {
  constructor(private readonly mfa: AdminMfaService) {}

  @Get()
  @ApiOperation({ summary: 'Situação da verificação em duas etapas do admin' })
  status(@CurrentUser() u: AuthUser): Promise<AdminMfaStatusDto> {
    return this.mfa.status(u);
  }

  @Post('setup')
  @HttpCode(HttpStatus.OK)
  @Throttle(CODE_THROTTLE)
  @ApiOperation({ summary: 'Gera o segredo para o aplicativo autenticador (só antes de ativar)' })
  setup(@CurrentUser() u: AuthUser): Promise<AdminMfaSetupDto> {
    return this.mfa.setup(u);
  }

  @Post('enable')
  @HttpCode(HttpStatus.OK)
  @Throttle(CODE_THROTTLE)
  @ApiOperation({ summary: 'Confirma o primeiro código e ativa; devolve sessão liberada para o painel' })
  enable(
    @CurrentUser() u: AuthUser,
    @Body(new ZodPipe(AdminMfaCodeBody)) body: AdminMfaCodeBody,
    @Headers('user-agent') ua?: string,
  ): Promise<AuthSession> {
    return this.mfa.enable(u, body.code, ua);
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @Throttle(CODE_THROTTLE)
  @ApiOperation({ summary: 'Confere o código do aplicativo; devolve sessão liberada para o painel' })
  verify(
    @CurrentUser() u: AuthUser,
    @Body(new ZodPipe(AdminMfaCodeBody)) body: AdminMfaCodeBody,
    @Headers('user-agent') ua?: string,
  ): Promise<AuthSession> {
    return this.mfa.verify(u, body.code, ua);
  }
}
