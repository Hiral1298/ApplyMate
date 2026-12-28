import { createHash } from 'node:crypto';
import { authSettings } from './auth.config.js';
import { authorizationUrl, checkIdToken, cookieHeader, LoginError, pkcePair, readCookie, safeNext } from './google-oidc.js';

const CLIENT = 'client-123.apps.googleusercontent.com';
const NOW = Date.UTC(2026, 11, 28, 12, 0, 0);
const jwt = (claims: Record<string, unknown>) => `${Buffer.from('{"alg":"RS256"}').toString('base64url')}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`;
const good = { iss: 'https://accounts.google.com', aud: CLIENT, exp: NOW / 1000 + 600, iat: NOW / 1000, nonce: 'n-1', email: 'Person@Example.com', email_verified: true };
const check = (claims: Record<string, unknown>) => checkIdToken(jwt(claims), { clientId: CLIENT, nonce: 'n-1', issuers: ['https://accounts.google.com', 'accounts.google.com'], nowMs: NOW });
const reason = (claims: Record<string, unknown>) => { try { check(claims); return 'accepted'; } catch (error) { return (error as LoginError).reason; } };

describe('checkIdToken', () => {
  it('returns the verified email in lower case', () => {
    expect(check(good)).toBe('person@example.com');
    expect(check({ ...good, iss: 'accounts.google.com' })).toBe('person@example.com');
  });
  it('refuses another issuer, another app, an expired token or a wrong nonce', () => {
    expect(reason({ ...good, iss: 'https://evil.example' })).toBe('failed');
    expect(reason({ ...good, aud: 'other-client' })).toBe('failed');
    expect(reason({ ...good, aud: [CLIENT, 'other'], azp: 'other' })).toBe('failed');
    expect(reason({ ...good, exp: NOW / 1000 - 1 })).toBe('expired');
    expect(reason({ ...good, nonce: 'n-2' })).toBe('failed');
    expect(reason({ ...good, nonce: undefined })).toBe('failed');
    expect(reason({ ...good, iat: NOW / 1000 + 3600 })).toBe('failed');
  });
  it('refuses an unverified or missing email', () => {
    expect(reason({ ...good, email_verified: false })).toBe('not_allowed');
    expect(reason({ ...good, email: undefined })).toBe('not_allowed');
  });
  it('refuses text that is not a JWT', () => {
    expect(() => checkIdToken('nope', { clientId: CLIENT, nonce: 'n', issuers: [] })).toThrow(LoginError);
  });
});

describe('sign-in helpers', () => {
  it('builds the Google URL with state, nonce and an S256 PKCE challenge', () => {
    const settings = authSettings({ get: (key: string) => ({ GOOGLE_CLIENT_ID: CLIENT, GOOGLE_CLIENT_SECRET: 's', ALLOWED_EMAILS: 'a@b.c' } as Record<string, string>)[key] });
    const { verifier, challenge } = pkcePair();
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    const url = new URL(authorizationUrl(settings, { state: 'st', nonce: 'no', challenge }));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ client_id: CLIENT, redirect_uri: 'http://localhost:3001/api/auth/google/callback', response_type: 'code', scope: 'openid email', state: 'st', nonce: 'no', code_challenge: challenge, code_challenge_method: 'S256' });
    expect(url.searchParams.has('client_secret')).toBe(false);
  });
  it('only goes back to a path on this site', () => {
    expect(safeNext('/jobs/1?x=2')).toBe('/jobs/1?x=2');
    for (const bad of ['//evil.example', 'https://evil.example', '/\\evil', 'jobs', undefined, '/login?next=/x']) expect(safeNext(bad)).toBe('/');
  });
  it('reads and writes cookies with HttpOnly, SameSite=Lax and Secure when asked', () => {
    expect(readCookie('a=1; applymate_session=abc%3D; b=2', 'applymate_session')).toBe('abc=');
    expect(readCookie('xapplymate_session=1', 'applymate_session')).toBeNull();
    expect(cookieHeader('n', 'v', { maxAgeSec: 60, secure: false })).toBe('n=v; Path=/; HttpOnly; SameSite=Lax; Max-Age=60');
    expect(cookieHeader('n', 'v', { maxAgeSec: 60, secure: true })).toContain('; Secure');
  });
});
