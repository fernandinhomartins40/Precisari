import { Body, Controller, Get, HttpCode, HttpException, HttpStatus, Param, Post, Query, UseFilters, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Prisma, type Plan, type SubscriptionStatus } from '@prisma/client';
import { z } from 'zod';
import { TokenService } from '../auth/token.service';
import { checkoutAmountCents } from '../billing/plans';
import { AuditService } from '../common/audit.service';
import { effectivePlan } from '../common/plans';
import { PrismaService } from '../prisma/prisma.service';
import { FuseAdminErrorFilter, FuseAdminGuard } from './fuse-admin.guard';

const DAY_MS = 86_400_000;
const PAGE_MAX = 200;
/** Local fakes and courtesy plans never billed anyone. */
const UNBILLED_PROVIDERS = ['none', 'fake'];

/** Admin accounts are never listed nor reachable by actions. */
const CUSTOMER = { role: 'USER', deletedAt: null } satisfies Prisma.UserWhereInput;

const SELECT = {
  id: true, name: true, email: true, createdAt: true, subscription: { select: { plan: true, status: true, providerRef: true } },
} satisfies Prisma.UserSelect;
type Row = Prisma.UserGetPayload<{ select: typeof SELECT }>;

const SUB_STATUS: Record<SubscriptionStatus, 'active' | 'trialing' | 'past_due' | 'canceled'> = {
  ACTIVE: 'active', TRIALING: 'trialing', PAST_DUE: 'past_due', CANCELED: 'canceled', EXPIRED: 'canceled',
};

const ListQuery = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.string().optional(),
  page: z.coerce.number().int().min(1).catch(1),
  per_page: z.coerce.number().int().min(1).catch(50),
});
const PeriodQuery = z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() });
const ActionBody = z.object({
  action: z.string(),
  plan: z.enum(['FREE', 'PRO', 'AUTO']).optional(),
  reason: z.string().trim().min(1).max(500),
  actor: z.string().trim().min(1).max(200),
});

function bad(message: string): HttpException {
  return new HttpException(message, HttpStatus.BAD_REQUEST);
}

function parse<T extends z.ZodTypeAny>(schema: T, input: unknown): z.output<T> {
  const r = schema.safeParse(input ?? {});
  if (!r.success) throw bad(`Campo inválido: ${r.error.issues[0]?.path.join('.') ?? ''}`);
  return r.data;
}

function toUser(u: Row): Record<string, unknown> {
  return {
    id: u.id, name: u.name ?? '', email: u.email, phone: null, plan: effectivePlan(u.subscription), status: 'active', created_at: u.createdAt.toISOString(),
  };
}

/** Fuse Admin v1 connector, called by the Fuse Control panel with signed requests. */
@ApiExcludeController()
@Controller('fuse-admin/v1')
@UseGuards(FuseAdminGuard)
@UseFilters(FuseAdminErrorFilter)
export class FuseAdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
  ) {}

  @Get('capabilities')
  capabilities(): Record<string, unknown> {
    return { version: '1', app: 'precisari', features: ['health', 'metrics', 'users', 'actions', 'billing', 'super_admin'] };
  }

  @Get('health')
  async health(): Promise<Record<string, unknown>> {
    const ok = await this.prisma.$queryRaw`SELECT 1`.then(() => true, () => false);
    return { ok, version: process.env.RELEASE ?? '', checks: { db: ok ? 'ok' : 'fail' } };
  }

  @Get('metrics/summary')
  async metrics(@Query() query: unknown): Promise<Record<string, unknown>> {
    const q = parse(PeriodQuery, query);
    const to = q.to ?? new Date();
    const from = q.from ?? new Date(to.getTime() - 30 * DAY_MS);
    // Access tokens last minutes, so anyone using the app rotates a refresh token.
    const activeSince = (days: number): Promise<number> =>
      this.prisma.user.count({ where: { ...CUSTOMER, refreshTokens: { some: { createdAt: { gte: new Date(to.getTime() - days * DAY_MS), lte: to } } } } });
    const [signups, daily, monthly, paying] = await Promise.all([
      this.prisma.user.count({ where: { role: 'USER', createdAt: { gte: from, lt: to } } }),
      activeSince(1),
      activeSince(30),
      this.prisma.subscription.count({
        where: { plan: { not: 'FREE' }, status: { in: ['ACTIVE', 'PAST_DUE'] }, provider: { notIn: UNBILLED_PROVIDERS }, user: CUSTOMER },
      }),
    ]);
    // shortcut: received payments are not stored, so revenue is 0; read it from the gateway when it matters.
    return { signups, active_daily: daily, active_monthly: monthly, paying, revenue_cents: 0, currency: 'BRL' };
  }

  @Get('users')
  async users(@Query() query: unknown): Promise<Record<string, unknown>> {
    const q = parse(ListQuery, query);
    // Accounts here are always active: there is no approval or blocking.
    if (q.status && q.status !== 'active') return { total: 0, page: q.page, users: [] };
    const where: Prisma.UserWhereInput = {
      ...CUSTOMER,
      ...(q.q ? { OR: [{ email: { contains: q.q, mode: 'insensitive' } }, { name: { contains: q.q, mode: 'insensitive' } }] } : {}),
    };
    const take = Math.min(q.per_page, PAGE_MAX);
    const [total, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({ where, select: SELECT, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take, skip: (q.page - 1) * take }),
    ]);
    return { total, page: q.page, users: rows.map(toUser) };
  }

  @Get('users/:id')
  async user(@Param('id') id: string): Promise<Record<string, unknown>> {
    const user = await this.find(id);
    return { user: toUser(user), extra: { properties: await this.prisma.property.count({ where: { userId: id, deletedAt: null } }) } };
  }

  @Post('users/:id/actions')
  @HttpCode(HttpStatus.OK)
  async act(@Param('id') id: string, @Body() input: unknown): Promise<Record<string, unknown>> {
    const body = parse(ActionBody, input);
    const user = await this.find(id);
    if (body.action === 'reset_access') await this.tokens.revokeAllForUser(id);
    else if (body.action === 'set_plan') await this.setPlan(user, body.plan);
    else throw bad('Ação não suportada neste app');
    await this.audit.log(id, `fuse-control.${body.action}`, { actor: body.actor, reason: body.reason, ...(body.plan ? { plan: body.plan } : {}) });
    return { ok: true, user: toUser(await this.find(id)) };
  }

  @Get('billing/subscriptions')
  async subscriptions(@Query('status') status?: string): Promise<Record<string, unknown>> {
    const rows = await this.prisma.subscription.findMany({
      where: { plan: { not: 'FREE' }, provider: { notIn: UNBILLED_PROVIDERS }, user: CUSTOMER },
      orderBy: { updatedAt: 'desc' },
      // shortcut: no paging in the contract; newest 1000 only.
      take: 1000,
    });
    const subscriptions = rows
      .map((s) => ({
        user_id: s.userId,
        plan: s.plan,
        status: SUB_STATUS[s.status],
        // shortcut: the billing cycle is not stored, so yearly customers show the monthly list price.
        amount_cents: checkoutAmountCents(s.plan as 'PRO' | 'AUTO', 'MONTHLY', s.propertyCount),
        currency: 'BRL',
        interval: 'month',
        current_period_end: s.currentPeriodEnd?.toISOString() ?? null,
      }))
      .filter((s) => !status || s.status === status);
    return { subscriptions };
  }

  private async find(id: string): Promise<Row> {
    const user = await this.prisma.user.findFirst({ where: { ...CUSTOMER, id }, select: SELECT });
    if (!user) throw new HttpException('Usuário não encontrado', HttpStatus.NOT_FOUND);
    return user;
  }

  /** Courtesy plan. Whoever pays through the gateway changes plan there, or the charge would not match. */
  private async setPlan(user: Row, plan?: Plan): Promise<void> {
    if (!plan) throw bad('Campo obrigatório: plan (FREE, PRO ou AUTO)');
    if (user.subscription?.providerRef) throw bad('Esta conta tem assinatura no gateway; altere o plano por lá');
    const data = { plan, status: 'ACTIVE' as const };
    await this.prisma.subscription.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data });
  }
}
