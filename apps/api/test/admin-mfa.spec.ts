import request from 'supertest';
import { SignJWT } from 'jose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AdminMfaSetupDto, AdminMfaStatusDto, AuthSession, AuthTokens } from '@precisari/shared';
import { base32Decode, hotp, totpStep } from '../src/auth/totp';
import { MFA_MAX_FAILURES } from '../src/admin/admin-mfa.service';
import { bearer, createTestApp, login, resetDb, type TestContext } from './helpers';

const ADMIN = 'admin@precisari.dev';
const codeAt = (secret: string, offsetSteps = 0): string => hotp(base32Decode(secret), totpStep(Date.now()) + offsetSteps);

describe('admin second factor (TOTP)', () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.emails.sent.length = 0;
  });
  afterAll(async () => ctx.close());

  const post = (path: string, s: { accessToken: string }, body?: object) =>
    request(ctx.http).post(path).set(...bearer(s)).send(body ?? {});

  /** Admin with an authenticator linked; returns the secret and the unlocked session from enable. */
  async function enrolledAdmin(): Promise<{ secret: string; unlocked: AuthSession }> {
    const s = await login(ctx, ADMIN);
    const setup = AdminMfaSetupDto.parse((await post('/v1/admin/mfa/setup', s).expect(200)).body);
    const unlocked = AuthSession.parse((await post('/v1/admin/mfa/enable', s, { code: codeAt(setup.secret) }).expect(200)).body);
    return { secret: setup.secret, unlocked };
  }

  it('blocks the admin routes until the second factor is checked', async () => {
    const s = await login(ctx, ADMIN);
    const r = await request(ctx.http).get('/v1/admin/events').set(...bearer(s)).expect(403);
    expect(r.body.code).toBe('MFA_REQUIRED');
    await request(ctx.http).get('/v1/admin/health').set(...bearer(s)).expect(403);
    const st = AdminMfaStatusDto.parse((await request(ctx.http).get('/v1/admin/mfa').set(...bearer(s)).expect(200)).body);
    expect(st).toEqual({ enabled: false, verified: false, required: true });
  });

  it('keeps the TOTP routes closed to non-admins', async () => {
    const s = await login(ctx, 'carla@precisari.dev');
    expect((await request(ctx.http).get('/v1/admin/mfa').set(...bearer(s))).body.code).toBe('FORBIDDEN');
    await post('/v1/admin/mfa/setup', s).expect(403);
    await post('/v1/admin/mfa/verify', s, { code: '123456' }).expect(403);
    await request(ctx.http).get('/v1/admin/mfa').expect(401);
  });

  it('sets up, refuses a wrong code, enables with the right one and unlocks the panel', async () => {
    const s = await login(ctx, ADMIN);
    const setup = AdminMfaSetupDto.parse((await post('/v1/admin/mfa/setup', s).expect(200)).body);
    expect(setup.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(setup.otpauthUrl).toContain(`secret=${setup.secret}`);
    expect(setup.otpauthUrl).toContain('issuer=Precisari');

    const row = await ctx.prisma.user.findUniqueOrThrow({ where: { email: ADMIN } });
    expect(row.totpSecretEnc).toBeTruthy();
    expect(row.totpSecretEnc).not.toContain(setup.secret);
    expect(row.totpEnabledAt).toBeNull();

    expect((await post('/v1/admin/mfa/enable', s, { code: 'abc' }).expect(400)).body.code).toBe('VALIDATION_ERROR');
    const wrong = codeAt(setup.secret) === '000000' ? '111111' : '000000';
    expect((await post('/v1/admin/mfa/enable', s, { code: wrong }).expect(400)).body.code).toBe('MFA_INVALID');

    const unlocked = AuthSession.parse((await post('/v1/admin/mfa/enable', s, { code: codeAt(setup.secret) }).expect(200)).body);
    expect(unlocked.user.role).toBe('ADMIN');
    await request(ctx.http).get('/v1/admin/events').set(...bearer(unlocked)).expect(200);
    const st = AdminMfaStatusDto.parse((await request(ctx.http).get('/v1/admin/mfa').set(...bearer(unlocked)).expect(200)).body);
    expect(st).toEqual({ enabled: true, verified: true, required: true });

    // The old session is still locked, and a second setup is refused (no silent re-binding).
    await request(ctx.http).get('/v1/admin/events').set(...bearer(s)).expect(403);
    await post('/v1/admin/mfa/setup', s).expect(409);
    await post('/v1/admin/mfa/enable', s, { code: codeAt(setup.secret, 1) }).expect(409);

    const audits = await ctx.prisma.auditLog.findMany({ where: { userId: row.id, action: { startsWith: 'admin.mfa' } }, orderBy: { createdAt: 'asc' } });
    expect(audits.map((a) => a.action)).toEqual(['admin.mfa.setup_started', 'admin.mfa.failed', 'admin.mfa.enabled']);
  });

  it('keeps the second factor across refresh-token rotation', async () => {
    const { unlocked } = await enrolledAdmin();
    const r = await request(ctx.http).post('/v1/auth/refresh').send({ refreshToken: unlocked.refreshToken }).expect(200);
    const rotated = AuthTokens.parse(r.body);
    await request(ctx.http).get('/v1/admin/events').set(...bearer(rotated)).expect(200);
    // and on the next rotation too (the mark is copied to every new token of the family)
    const r2 = await request(ctx.http).post('/v1/auth/refresh').send({ refreshToken: rotated.refreshToken }).expect(200);
    await request(ctx.http).get('/v1/admin/events').set(...bearer(AuthTokens.parse(r2.body))).expect(200);
  });

  it('asks for a code on a new login, refuses a reused code and accepts the next one', async () => {
    const { secret } = await enrolledAdmin();
    const s2 = await login(ctx, ADMIN);
    await request(ctx.http).get('/v1/admin/events').set(...bearer(s2)).expect(403);

    // The code used to enable is from this step: single use.
    const reused = await post('/v1/admin/mfa/verify', s2, { code: codeAt(secret) }).expect(400);
    expect(reused.body.message).toMatch(/já foi usado/);

    const ok = AuthSession.parse((await post('/v1/admin/mfa/verify', s2, { code: codeAt(secret, 1) }).expect(200)).body);
    await request(ctx.http).get('/v1/admin/holidays').set(...bearer(ok)).expect(200);

    const actions = (await ctx.prisma.auditLog.findMany({ where: { action: { startsWith: 'admin.mfa' } } })).map((a) => a.action);
    expect(actions).toContain('admin.mfa.verified');
  });

  it('locks the check after too many wrong codes', async () => {
    const { secret } = await enrolledAdmin();
    const s = await login(ctx, ADMIN);
    const good = new Set([-1, 0, 1, 2].map((o) => codeAt(secret, o)));
    let n = 0;
    for (let i = 0; n < MFA_MAX_FAILURES; i++) {
      const code = String(100000 + i);
      if (good.has(code)) continue;
      await post('/v1/admin/mfa/verify', s, { code }).expect(400);
      n++;
    }
    const locked = await post('/v1/admin/mfa/verify', s, { code: codeAt(secret, 1) }).expect(429);
    expect(locked.body.code).toBe('RATE_LIMITED');
  });

  it('expires the unlock after ADMIN_MFA_TTL_HOURS', async () => {
    const { unlocked } = await enrolledAdmin();
    const stale = await new SignJWT({ email: ADMIN, role: 'ADMIN', mfa_at: Math.floor(Date.now() / 1000) - 13 * 3600 })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(unlocked.user.id)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(process.env.JWT_ACCESS_SECRET));
    const r = await request(ctx.http).get('/v1/admin/events').set('Authorization', `Bearer ${stale}`).expect(403);
    expect(r.body.code).toBe('MFA_REQUIRED');
  });

  it('does not let a store review account set up the panel second factor', async () => {
    const reviewLogin = async () => {
      await request(ctx.http).post('/v1/auth/otp/request').send({ email: 'review@precisari.dev' }).expect(204);
      return request(ctx.http).post('/v1/auth/otp/verify').send({ email: 'review@precisari.dev', code: '246810' }).expect(200);
    };
    await reviewLogin();
    await ctx.prisma.user.update({ where: { email: 'review@precisari.dev' }, data: { role: 'ADMIN' } });
    const r = await reviewLogin();
    const s = AuthSession.parse(r.body);
    expect(s.user.role).toBe('ADMIN');
    await post('/v1/admin/mfa/setup', s).expect(403);
  });
});
