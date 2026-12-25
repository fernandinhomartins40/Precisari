import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ENV } from '../src/config/config.module';
import type { Env } from '../src/config/env';
import { signFuse } from '../src/fuse-admin/fuse-admin.guard';
import { createTestApp, resetDb, type TestContext } from './helpers';

const KEY = 'k'.repeat(64);

describe('Fuse Admin v1 connector', () => {
  let ctx: TestContext;
  let env: Env;

  beforeAll(async () => {
    ctx = await createTestApp();
    env = ctx.app.get<Env>(ENV);
  });
  afterAll(async () => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    env.FUSE_ADMIN_KEY = KEY;
  });

  const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string, body?: object, { key = KEY, ts = Date.now() } = {}) => {
    const raw = body ? JSON.stringify(body) : '';
    const r = request(ctx.http)
      [method](`/v1${path}`)
      .set('X-Fuse-Timestamp', String(ts))
      .set('X-Fuse-Signature', signFuse(key, String(ts), method.toUpperCase(), path, raw));
    return body ? r.set('Content-Type', 'application/json').send(raw) : r;
  };
  const customer = (email = 'carla@example.com') => ctx.prisma.user.create({ data: { email, name: 'Carla' } });

  it('is 404 without a key and 401 without a valid, fresh signature', async () => {
    env.FUSE_ADMIN_KEY = 'short';
    expect((await call('get', '/fuse-admin/v1/health')).status).toBe(404);
    env.FUSE_ADMIN_KEY = KEY;
    expect((await request(ctx.http).get('/v1/fuse-admin/v1/health')).status).toBe(401);
    expect((await call('get', '/fuse-admin/v1/health', undefined, { key: 'x'.repeat(64) })).status).toBe(401);
    expect((await call('get', '/fuse-admin/v1/health', undefined, { ts: Date.now() - 301_000 })).body).toEqual({ error: expect.any(String) });
    const ok = await call('get', '/fuse-admin/v1/health');
    expect(ok.status).toBe(200);
    expect(ok.body.checks).toEqual({ db: 'ok' });
  });

  it('lists customers only, without sensitive fields', async () => {
    const u = await customer();
    const admin = await ctx.prisma.user.create({ data: { email: 'root@example.com', role: 'ADMIN' } });
    const r = await call('get', '/fuse-admin/v1/users?q=EXAMPLE&page=1&per_page=999');
    expect(r.body.total).toBe(1);
    expect(r.body.users).toEqual([
      { id: u.id, name: 'Carla', email: u.email, phone: null, plan: 'FREE', status: 'active', created_at: u.createdAt.toISOString() },
    ]);
    expect((await call('get', `/fuse-admin/v1/users/${u.id}`)).body.extra).toEqual({ properties: 0 });
    expect((await call('get', `/fuse-admin/v1/users/${admin.id}`)).status).toBe(404);
    expect((await call('get', '/fuse-admin/v1/metrics/summary')).body).toMatchObject({ signups: 1, paying: 0 });
  });

  it('runs signed actions, audits them and protects admins and gateway subscriptions', async () => {
    const u = await customer();
    const path = `/fuse-admin/v1/users/${u.id}/actions`;
    const who = { reason: 'suporte', actor: 'fuse' };
    const set = await call('post', path, { action: 'set_plan', plan: 'PRO', ...who });
    expect(set.status).toBe(200);
    expect(set.body.user.plan).toBe('PRO');
    expect(await ctx.prisma.auditLog.findFirst({ where: { userId: u.id } })).toMatchObject({ action: 'fuse-control.set_plan' });
    // courtesy plans are not revenue
    expect((await call('get', '/fuse-admin/v1/billing/subscriptions')).body.subscriptions).toEqual([]);

    await ctx.prisma.refreshToken.create({ data: { userId: u.id, tokenHash: 'h', familyId: 'f', expiresAt: new Date(Date.now() + 1e6) } });
    expect((await call('post', path, { action: 'reset_access', ...who })).status).toBe(200);
    expect(await ctx.prisma.refreshToken.count({ where: { revokedAt: null } })).toBe(0);

    expect((await call('post', path, { action: 'block', ...who })).status).toBe(400);
    expect((await call('post', path, { action: 'reset_access', actor: 'fuse' })).status).toBe(400);

    await ctx.prisma.subscription.update({ where: { userId: u.id }, data: { provider: 'asaas', providerRef: 'sub_1' } });
    expect((await call('post', path, { action: 'set_plan', plan: 'FREE', ...who })).status).toBe(400);
    expect((await call('get', '/fuse-admin/v1/billing/subscriptions?status=active')).body.subscriptions).toEqual([
      expect.objectContaining({ user_id: u.id, plan: 'PRO', amount_cents: 2990, status: 'active' }),
    ]);

    const admin = await ctx.prisma.user.create({ data: { email: 'root@example.com', role: 'ADMIN' } });
    expect((await call('post', `/fuse-admin/v1/users/${admin.id}/actions`, { action: 'reset_access', ...who })).status).toBe(404);
  });

  it('serves the whole admin panel, signed only, with the admin as author', async () => {
    const base = '/fuse-admin/v1/internal/admin';
    // No ADMIN account yet: it works and the audit row has no user.
    const early = await call('post', `${base}/holidays`, { date: '2027-07-09', scope: 'STATE', state: 'SP', name: 'Revolução' });
    expect(early.status).toBe(201);
    expect(await ctx.prisma.auditLog.count({ where: { userId: null, action: { startsWith: 'admin.' } } })).toBe(1);
    await ctx.prisma.user.create({ data: { email: 'root@example.com', role: 'ADMIN' } });
    expect((await request(ctx.http).get(`/v1${base}/holidays`)).status).toBe(401);
    expect((await request(ctx.http).get('/v1/admin/holidays')).status).toBe(401);
    const made = await call('post', `${base}/holidays`, { date: '2027-03-19', scope: 'STATE', state: 'CE', name: 'São José' });
    expect(made.status).toBe(201);
    expect((await call('patch', `${base}/holidays/${made.body.id}`, { isBridge: true })).body.isBridge).toBe(true);
    expect((await call('get', `${base}/holidays?state=CE`)).body).toHaveLength(1);
    expect((await call('post', `${base}/holidays`, { name: '' })).status).toBe(400);
    expect((await call('delete', `${base}/holidays/${made.body.id}`)).status).toBe(204);
  });
});
