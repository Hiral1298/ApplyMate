import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RefreshService } from '../src/sources/refresh/refresh.service.js';
import { fakeUsers } from './helpers/fake-users.js';

// Google sign-in end to end: the whole app, a fake database and a fake Google
// token endpoint on a local port. No real Google account or key is used.
const CLIENT = 'test-client.apps.googleusercontent.com';
const ALLOWED = 'owner@example.com';

function fakePrisma() {
  const sessions: Array<{ id: string; tokenHash: string; email: string; userId: string; expiresAt: Date; lastSeenAt: Date }> = [];
  const { users, user } = fakeUsers();
  return {
    sessions,
    users,
    // Deleting a user cascades to their sessions, as in the database.
    user: { ...user, deleteMany: async (args: { where: { id: string } }) => {
      for (let i = sessions.length - 1; i >= 0; i -= 1) if (sessions[i].userId === args.where.id) sessions.splice(i, 1);
      return user.deleteMany(args);
    } },
    $connect: async () => undefined,
    $disconnect: async () => undefined,
    session: {
      create: async ({ data }: { data: { tokenHash: string; email: string; userId: string; expiresAt: Date } }) => { const row = { id: `s${sessions.length + 1}`, lastSeenAt: new Date(), ...data }; sessions.push(row); return row; },
      findUnique: async ({ where }: { where: { tokenHash: string } }) => sessions.find((row) => row.tokenHash === where.tokenHash) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: object }) => Object.assign(sessions.find((row) => row.id === where.id)!, data),
      deleteMany: async ({ where }: { where: { tokenHash?: string; expiresAt?: { lt: Date } } }) => {
        const before = sessions.length;
        for (let i = sessions.length - 1; i >= 0; i -= 1) {
          const row = sessions[i];
          if ((where.tokenHash && row.tokenHash === where.tokenHash) || (where.expiresAt && row.expiresAt < where.expiresAt.lt)) sessions.splice(i, 1);
        }
        return { count: before - sessions.length };
      },
    },
    resume: { findFirst: async () => null },
    videoQa: { findMany: async () => [] },
  };
}

const jwt = (claims: Record<string, unknown>) => `${Buffer.from('{"alg":"RS256"}').toString('base64url')}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`;
const setCookies = (response: request.Response): string[] => { const value = response.headers['set-cookie'] as string[] | string | undefined; return Array.isArray(value) ? value : value ? [value] : []; };
const cookiePair = (cookies: string[], name: string) => cookies.find((cookie) => cookie.startsWith(`${name}=`))?.split(';')[0] ?? '';

describe('Google sign-in (whole app, fake Google)', () => {
  let app: INestApplication;
  let prisma: ReturnType<typeof fakePrisma>;
  let google: Server;
  let tokenRequests: URLSearchParams[];
  let claimsFor: (nonce: string) => Record<string, unknown>;
  let baseEnv: Record<string, string>;
  const saved = { ...process.env };

  async function boot(env: Record<string, string>) {
    Object.assign(process.env, env);
    prisma = fakePrisma();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService).useValue(prisma)
      .overrideProvider(RefreshService).useValue({ refresh: async () => ({ sources: {} }) })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  }

  beforeEach(async () => {
    tokenRequests = [];
    claimsFor = (nonce) => ({ iss: 'https://accounts.google.com', aud: CLIENT, exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000), nonce, email: ALLOWED, email_verified: true });
    let lastNonce = '';
    google = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        const body = new URLSearchParams(Buffer.concat(chunks).toString());
        tokenRequests.push(body);
        if (body.get('code') !== 'good-code') { res.writeHead(400, { 'Content-Type': 'application/json' }); return res.end('{"error":"invalid_grant"}'); }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ access_token: 'unused', id_token: jwt(claimsFor(lastNonce)) }));
      });
    });
    await new Promise<void>((resolve) => google.listen(0, '127.0.0.1', resolve));
    const port = (google.address() as AddressInfo).port;
    // The test reads the nonce from the redirect, as Google would.
    (globalThis as { setNonce?: (n: string) => void }).setNonce = (n) => { lastNonce = n; };
    baseEnv = {
      AUTH_MODE: 'google', NODE_ENV: 'test', GOOGLE_CLIENT_ID: CLIENT, GOOGLE_CLIENT_SECRET: 'test-secret', ALLOWED_EMAILS: ALLOWED,
      PUBLIC_URL: 'http://localhost:3001', COOKIE_SECURE: '', GOOGLE_AUTH_URL: 'https://accounts.google.test/auth', GOOGLE_TOKEN_URL: `http://127.0.0.1:${port}/token`,
    };
    await boot(baseEnv);
  });

  afterEach(async () => {
    await app?.close();
    await new Promise<void>((resolve) => google.close(() => resolve()));
    process.env = { ...saved };
  });

  async function startLogin(next = '/jobs/abc') {
    const start = await request(app.getHttpServer()).get(`/auth/google?next=${encodeURIComponent(next)}`).set('X-Forwarded-Host', 'localhost:3001');
    expect(start.status).toBe(302);
    const location = new URL(start.headers.location as string);
    (globalThis as { setNonce?: (n: string) => void }).setNonce!(location.searchParams.get('nonce')!);
    return { start, location, loginCookie: cookiePair(setCookies(start), 'applymate_login') };
  }

  it('refuses every API route without a session, but not health or /auth/me', async () => {
    const server = app.getHttpServer();
    expect((await request(server).get('/resume')).status).toBe(401);
    expect((await request(server).get('/jobs')).status).toBe(401);
    expect((await request(server).post('/sources/refresh')).status).toBe(401);
    expect((await request(server).get('/health')).status).not.toBe(401);
    const me = await request(server).get('/auth/me');
    expect(me.status).toBe(200);
    expect(me.body).toEqual({ mode: 'google', configured: true, signupMode: 'allowlist', authenticated: false, email: null, onboarded: false, localOwner: false });
  });

  it('signs in with state, nonce and PKCE, then the session cookie opens the API', async () => {
    const { location, loginCookie } = await startLogin('/jobs/abc');
    expect(location.origin + location.pathname).toBe('https://accounts.google.test/auth');
    const state = location.searchParams.get('state')!;
    expect(state.length).toBeGreaterThanOrEqual(43);
    expect(location.searchParams.get('code_challenge_method')).toBe('S256');
    expect(loginCookie).toBe(`applymate_login=${state}`);

    const callback = await request(app.getHttpServer()).get(`/auth/google/callback?code=good-code&state=${state}`).set('Cookie', loginCookie);
    expect(callback.status).toBe(302);
    expect(callback.headers.location).toBe('/jobs/abc');
    const cookies = setCookies(callback);
    const session = cookies.find((cookie) => cookie.startsWith('applymate_session='))!;
    expect(session).toMatch(/; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2592000$/);
    expect(cookies.some((cookie) => cookie.startsWith('applymate_login=;') && cookie.includes('Max-Age=0'))).toBe(true);

    // PKCE: Google got the verifier that matches the challenge; the secret stays server-side.
    const sent = tokenRequests[0];
    expect(createHash('sha256').update(sent.get('code_verifier')!).digest('base64url')).toBe(location.searchParams.get('code_challenge'));
    expect(sent.get('redirect_uri')).toBe('http://localhost:3001/api/auth/google/callback');
    // Only the hash of the token is stored.
    const token = decodeURIComponent(session.split(';')[0].split('=')[1]);
    expect(prisma.sessions).toHaveLength(1);
    expect(prisma.sessions[0].tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(prisma.sessions[0].tokenHash).not.toContain(token);
    // First sign-in creates the user (next to the built-in local user); the session belongs to them.
    const owner = prisma.users.find((row) => row.email === ALLOWED)!;
    expect(prisma.users.map((row) => row.email).sort()).toEqual(['local@applymate.local', ALLOWED]);
    expect(owner.id).not.toBe('local');
    expect(owner.lastLoginAt).toBeInstanceOf(Date);
    expect(prisma.sessions[0].userId).toBe(owner.id);

    const pair = session.split(';')[0];
    expect((await request(app.getHttpServer()).get('/resume').set('Cookie', pair)).status).toBe(200);
    expect((await request(app.getHttpServer()).get('/auth/me').set('Cookie', pair)).body).toMatchObject({ authenticated: true, email: ALLOWED });

    // Sign out ends the session on the server, not only in the browser.
    const out = await request(app.getHttpServer()).post('/auth/logout').set('Cookie', pair);
    expect(out.status).toBe(204);
    expect(prisma.sessions).toHaveLength(0);
    expect((await request(app.getHttpServer()).get('/resume').set('Cookie', pair)).status).toBe(401);
  });

  it('refuses a callback whose state does not match the browser, and cannot be replayed', async () => {
    const { location, loginCookie } = await startLogin();
    const state = location.searchParams.get('state')!;
    const forged = await request(app.getHttpServer()).get(`/auth/google/callback?code=good-code&state=${state}`).set('Cookie', 'applymate_login=someone-else');
    expect(forged.headers.location).toBe('/login?error=expired');
    const noCookie = await request(app.getHttpServer()).get(`/auth/google/callback?code=good-code&state=${state}`);
    expect(noCookie.headers.location).toBe('/login?error=expired');
    const first = await request(app.getHttpServer()).get(`/auth/google/callback?code=good-code&state=${state}`).set('Cookie', loginCookie);
    expect(first.headers.location).toBe('/jobs/abc');
    const replay = await request(app.getHttpServer()).get(`/auth/google/callback?code=good-code&state=${state}`).set('Cookie', loginCookie);
    expect(replay.headers.location).toBe('/login?error=expired');
    expect(prisma.sessions).toHaveLength(1);
  });

  it('refuses an email that is not on ALLOWED_EMAILS, a wrong nonce and a bad code', async () => {
    const tryLogin = async (code = 'good-code') => {
      const { location, loginCookie } = await startLogin();
      return (await request(app.getHttpServer()).get(`/auth/google/callback?code=${code}&state=${location.searchParams.get('state')}`).set('Cookie', loginCookie)).headers.location;
    };
    const base = claimsFor;
    claimsFor = (nonce) => ({ ...base(nonce), email: 'stranger@example.com' });
    expect(await tryLogin()).toBe('/login?error=not_allowed');
    claimsFor = (nonce) => ({ ...base(nonce), nonce: `${nonce}-other` });
    expect(await tryLogin()).toBe('/login?error=failed');
    claimsFor = (nonce) => ({ ...base(nonce), aud: 'another-app' });
    expect(await tryLogin()).toBe('/login?error=failed');
    claimsFor = base;
    expect(await tryLogin('bad-code')).toBe('/login?error=google_error');
    expect(prisma.sessions).toHaveLength(0);
  });

  it('SIGNUP_MODE=open: any verified Google account signs up; unverified and blocked ones do not', async () => {
    await app.close();
    await boot({ ...baseEnv, SIGNUP_MODE: 'open', ALLOWED_EMAILS: '', BLOCKED_EMAILS: 'blocked@example.com' });
    expect((await request(app.getHttpServer()).get('/auth/me')).body).toEqual({ mode: 'google', configured: true, signupMode: 'open', authenticated: false, email: null, onboarded: false, localOwner: false });
    const signIn = async (email: string, verified = true) => {
      claimsFor = ((base) => (nonce: string) => ({ ...base(nonce), email, email_verified: verified }))(claimsFor);
      const { location, loginCookie } = await startLogin('/');
      const callback = await request(app.getHttpServer()).get(`/auth/google/callback?code=good-code&state=${location.searchParams.get('state')}`).set('Cookie', loginCookie);
      return { to: callback.headers.location as string, session: cookiePair(setCookies(callback), 'applymate_session') };
    };

    const stranger = await signIn('New.Person@example.com');
    expect(stranger.to).toBe('/');
    expect(prisma.users.find((row) => row.email === 'new.person@example.com')).toBeDefined();
    expect((await request(app.getHttpServer()).get('/auth/me').set('Cookie', stranger.session)).body).toMatchObject({ authenticated: true, email: 'new.person@example.com' });
    expect((await request(app.getHttpServer()).get('/resume').set('Cookie', stranger.session)).status).toBe(200);

    expect((await signIn('unverified@example.com', false)).to).toBe('/login?error=not_allowed');
    expect((await signIn('blocked@example.com')).to).toBe('/login?error=not_allowed');
    expect(prisma.users.map((row) => row.email).sort()).toEqual(['local@applymate.local', 'new.person@example.com']);
    expect(prisma.sessions).toHaveLength(1);
  });

  it('LOCAL_OWNER_EMAIL signs in as the built-in local user, which cannot be deleted (D-047)', async () => {
    await app.close();
    await boot({ ...baseEnv, LOCAL_OWNER_EMAIL: ' Owner@Example.com ' });
    const { location, loginCookie } = await startLogin('/');
    const callback = await request(app.getHttpServer()).get(`/auth/google/callback?code=good-code&state=${location.searchParams.get('state')}`).set('Cookie', loginCookie);
    expect(callback.headers.location).toBe('/');
    const session = cookiePair(setCookies(callback), 'applymate_session');
    expect((await request(app.getHttpServer()).get('/auth/me').set('Cookie', session)).body).toMatchObject({ authenticated: true, email: ALLOWED, localOwner: true });
    expect(prisma.users.map((row) => row.email)).toEqual(['local@applymate.local']); // no second account
    expect(prisma.sessions).toEqual([expect.objectContaining({ userId: 'local', email: ALLOWED })]);
    const refused = await request(app.getHttpServer()).delete('/account').set('Cookie', session).set('Origin', 'http://localhost:3001').send({ confirm: ALLOWED });
    expect(refused.status).toBe(400);
    expect(prisma.users.map((row) => row.id)).toEqual(['local']);
  });

  it('Delete my account: needs the typed email, then removes the user and ends the session', async () => {
    const { location, loginCookie } = await startLogin('/');
    const callback = await request(app.getHttpServer()).get(`/auth/google/callback?code=good-code&state=${location.searchParams.get('state')}`).set('Cookie', loginCookie);
    const session = cookiePair(setCookies(callback), 'applymate_session');
    const owner = prisma.users.find((row) => row.email === ALLOWED)!;
    // Another site cannot do it, and a wrong confirmation changes nothing.
    expect((await request(app.getHttpServer()).delete('/account').set('Cookie', session).set('Origin', 'https://evil.example').send({ confirm: ALLOWED })).status).toBe(403);
    const wrong = await request(app.getHttpServer()).delete('/account').set('Cookie', session).send({ confirm: 'someone@example.com' });
    expect(wrong.status).toBe(400);
    expect(prisma.users.some((row) => row.id === owner.id)).toBe(true);

    const done = await request(app.getHttpServer()).delete('/account').set('Cookie', session).set('Origin', 'http://localhost:3001').send({ confirm: ALLOWED.toUpperCase() });
    expect(done.status).toBe(200);
    expect(done.body).toEqual({ deleted: true });
    expect(setCookies(done).some((cookie) => cookie.startsWith('applymate_session=;') && cookie.includes('Max-Age=0'))).toBe(true);
    expect(prisma.users.map((row) => row.email)).toEqual(['local@applymate.local']);
    expect(prisma.sessions).toHaveLength(0);
    expect((await request(app.getHttpServer()).get('/auth/me').set('Cookie', session)).body).toMatchObject({ authenticated: false });
    expect((await request(app.getHttpServer()).delete('/account').set('Cookie', session).send({ confirm: ALLOWED })).status).toBe(401);
  });

  it('starts sign-in on PUBLIC_URL when opened at another host, and never redirects off-site', async () => {
    const other = await request(app.getHttpServer()).get('/auth/google?next=/applications').set('X-Forwarded-Host', '127.0.0.1:3001');
    expect(other.headers.location).toBe('http://localhost:3001/api/auth/google?next=%2Fapplications');
    const { start } = await startLogin('//evil.example/x');
    const { location } = await startLogin('https://evil.example');
    expect(start.status).toBe(302);
    const callback = await request(app.getHttpServer()).get(`/auth/google/callback?code=good-code&state=${location.searchParams.get('state')}`).set('Cookie', `applymate_login=${location.searchParams.get('state')}`);
    expect(callback.headers.location).toBe('/');
  });

  it('refuses a data-changing request from another site', async () => {
    const response = await request(app.getHttpServer()).post('/auth/logout').set('Origin', 'https://evil.example');
    expect(response.status).toBe(403);
    expect((await request(app.getHttpServer()).post('/auth/logout').set('Origin', 'http://localhost:3001')).status).toBe(204);
  });

  it('limits sign-in attempts from one address', async () => {
    const statuses: string[] = [];
    for (let i = 0; i < 21; i += 1) statuses.push((await request(app.getHttpServer()).get('/auth/google')).headers.location as string);
    expect(statuses.slice(0, 20).every((location) => location.startsWith('https://accounts.google.test/auth'))).toBe(true);
    expect(statuses[20]).toBe('/login?error=too_many');
  });
});

describe('Sign-in settings at start-up', () => {
  const saved = { ...process.env };
  afterEach(() => { process.env = { ...saved }; });

  it('will not start in production with AUTH_MODE=off', async () => {
    Object.assign(process.env, { AUTH_MODE: 'off', NODE_ENV: 'production' });
    const moduleRef = Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService).useValue(fakePrisma())
      .overrideProvider(RefreshService).useValue({ refresh: async () => ({ sources: {} }) });
    await expect(moduleRef.compile()).rejects.toThrow('AUTH_MODE=off is not allowed when NODE_ENV=production');
  });

  it('with Google not set up, nobody can sign in', async () => {
    Object.assign(process.env, { AUTH_MODE: 'google', NODE_ENV: 'test', GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', ALLOWED_EMAILS: '' });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService).useValue(fakePrisma())
      .overrideProvider(RefreshService).useValue({ refresh: async () => ({ sources: {} }) })
      .compile();
    const app = moduleRef.createNestApplication();
    await app.init();
    expect((await request(app.getHttpServer()).get('/auth/google')).headers.location).toBe('/login?error=not_configured');
    expect((await request(app.getHttpServer()).get('/resume')).status).toBe(401);
    await app.close();
  });
});
