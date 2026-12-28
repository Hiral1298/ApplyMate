import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { AuthSettings } from './auth.config.js';

// Google sign-in with OpenID Connect, server-side authorization-code flow
// with state, nonce and PKCE (S256). Sources in docs/google-login-setup.md.

export type LoginFailure = 'not_configured' | 'not_allowed' | 'expired' | 'google_error' | 'too_many' | 'failed';

export class LoginError extends Error {
  constructor(readonly reason: LoginFailure, message: string) {
    super(message);
  }
}

/** A random URL-safe value with `bytes` bytes of entropy (32 bytes = 256 bits). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = randomToken(32);
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

export function sameString(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function authorizationUrl(settings: AuthSettings, login: { state: string; nonce: string; challenge: string }): string {
  const url = new URL(settings.googleAuthUrl);
  url.search = new URLSearchParams({
    client_id: settings.clientId,
    redirect_uri: settings.redirectUri,
    response_type: 'code',
    scope: 'openid email',
    state: login.state,
    nonce: login.nonce,
    code_challenge: login.challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  return url.toString();
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Swaps the one-time code for tokens at Google's token endpoint and returns the ID token. */
export async function exchangeCode(settings: AuthSettings, code: string, verifier: string, fetchImpl: FetchLike = fetch): Promise<string> {
  let response: Response;
  try {
    response = await fetchImpl(settings.googleTokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        code,
        client_id: settings.clientId,
        client_secret: settings.clientSecret,
        redirect_uri: settings.redirectUri,
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new LoginError('google_error', 'Could not reach Google to finish sign-in.');
  }
  const body = await response.json().catch(() => ({})) as { id_token?: unknown; error?: unknown };
  if (!response.ok || typeof body.id_token !== 'string') {
    // Only Google's short error code is kept, never the response body.
    const code = typeof body.error === 'string' ? body.error.slice(0, 60) : `HTTP ${response.status}`;
    throw new LoginError('google_error', `Google refused the sign-in code (${code}).`);
  }
  return body.id_token;
}

interface IdTokenClaims {
  iss?: unknown;
  aud?: unknown;
  azp?: unknown;
  exp?: unknown;
  iat?: unknown;
  nonce?: unknown;
  email?: unknown;
  email_verified?: unknown;
}

/**
 * Checks the ID token's claims and returns the verified email.
 *
 * The token comes straight from Google's token endpoint over TLS, in answer
 * to our own authenticated request, so OpenID Connect Core 3.1.3.7 lets us
 * use the TLS server check instead of the token signature. The claims are
 * still checked: issuer, audience, expiry, nonce and a verified email.
 */
export function checkIdToken(idToken: string, expected: { clientId: string; nonce: string; issuers: string[]; nowMs?: number }): string {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new LoginError('failed', 'The ID token is not a JWT.');
  let claims: IdTokenClaims;
  try {
    claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as IdTokenClaims;
  } catch {
    throw new LoginError('failed', 'The ID token could not be read.');
  }
  const nowSec = Math.floor((expected.nowMs ?? Date.now()) / 1000);
  if (typeof claims.iss !== 'string' || !expected.issuers.includes(claims.iss)) throw new LoginError('failed', 'The ID token was not issued by Google.');
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(expected.clientId)) throw new LoginError('failed', 'The ID token is for another app.');
  if (audiences.length > 1 && claims.azp !== expected.clientId) throw new LoginError('failed', 'The ID token is for another app.');
  if (typeof claims.exp !== 'number' || claims.exp <= nowSec) throw new LoginError('expired', 'The ID token has expired.');
  if (typeof claims.iat === 'number' && claims.iat > nowSec + 300) throw new LoginError('failed', 'The ID token is dated in the future.');
  if (typeof claims.nonce !== 'string' || !sameString(claims.nonce, expected.nonce)) throw new LoginError('failed', 'The ID token does not belong to this sign-in.');
  if (claims.email_verified !== true && claims.email_verified !== 'true') throw new LoginError('not_allowed', 'This Google account has no verified email.');
  if (typeof claims.email !== 'string' || claims.email === '') throw new LoginError('not_allowed', 'Google did not share an email address.');
  return claims.email.toLowerCase();
}

/** Only a path on this site: "/jobs/1". Never "//evil.example" or "https://…". */
export function safeNext(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.length > 500) return '/';
  if (value.startsWith('/login')) return '/';
  return value;
}

export function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return null;
}

export function cookieHeader(name: string, value: string, options: { maxAgeSec: number; secure: boolean }): string {
  // HttpOnly: no JavaScript access. SameSite=Lax: not sent on cross-site POSTs,
  // but still sent when Google redirects back with a top-level GET.
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${options.maxAgeSec}`];
  if (options.secure) parts.push('Secure');
  return parts.join('; ');
}
