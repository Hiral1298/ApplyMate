import type { ConfigReader } from '../ai/ai-provider.js';

export type AuthMode = 'google' | 'off';
/** open: any verified Google account can sign up. allowlist: only ALLOWED_EMAILS (decision D-039). */
export type SignupMode = 'open' | 'allowlist';

export interface AuthSettings {
  mode: AuthMode;
  /** True when Google sign-in can work: a client ID and secret, and (allowlist mode) at least one allowed email. */
  configured: boolean;
  signupMode: SignupMode;
  clientId: string;
  clientSecret: string;
  /** Lower-case emails that may sign in when signupMode is allowlist. */
  allowedEmails: Set<string>;
  /** Lower-case emails that may never sign in, in either mode; their sessions stop working at once. */
  blockedEmails: Set<string>;
  /** The address people open, e.g. https://applymate.example.com (no trailing slash). */
  publicUrl: string;
  redirectUri: string;
  cookieSecure: boolean;
  sessionCookie: string;
  loginCookie: string;
  sessionDays: number;
  googleAuthUrl: string;
  googleTokenUrl: string;
  googleIssuers: string[];
}

export class AuthConfigError extends Error {}

/**
 * Reads the sign-in settings (docs/google-login-setup.md, decision D-032).
 * Sign-in is on unless AUTH_MODE=off, and AUTH_MODE=off is refused in
 * production, so a server on the internet cannot start without a login.
 */
export function authSettings(config: ConfigReader): AuthSettings {
  const raw = (config.get('AUTH_MODE') ?? 'google').trim().toLowerCase();
  if (raw !== 'google' && raw !== 'off') throw new AuthConfigError(`AUTH_MODE must be "google" or "off", not "${raw}".`);
  const mode: AuthMode = raw;
  if (mode === 'off' && config.get('NODE_ENV') === 'production') {
    throw new AuthConfigError('AUTH_MODE=off is not allowed when NODE_ENV=production. Set up Google sign-in (docs/google-login-setup.md).');
  }

  const publicUrl = (config.get('PUBLIC_URL') ?? 'http://localhost:3001').trim().replace(/\/+$/, '');
  const secureSetting = config.get('COOKIE_SECURE');
  const cookieSecure = secureSetting === undefined || secureSetting === '' ? publicUrl.startsWith('https://') : secureSetting === 'true';
  const clientId = (config.get('GOOGLE_CLIENT_ID') ?? '').trim();
  const clientSecret = (config.get('GOOGLE_CLIENT_SECRET') ?? '').trim();
  const emails = (key: string) => new Set((config.get(key) ?? '').split(',').map((email) => email.trim().toLowerCase()).filter(Boolean));
  const allowedEmails = emails('ALLOWED_EMAILS');
  const blockedEmails = emails('BLOCKED_EMAILS');
  // Unset means allowlist: forgetting the setting must never open the app to everyone.
  const signupRaw = (config.get('SIGNUP_MODE') ?? 'allowlist').trim().toLowerCase() || 'allowlist';
  if (signupRaw !== 'open' && signupRaw !== 'allowlist') throw new AuthConfigError(`SIGNUP_MODE must be "open" or "allowlist", not "${signupRaw}".`);
  const signupMode: SignupMode = signupRaw;
  const sessionDays = Number(config.get('SESSION_DAYS') ?? 30);

  return {
    mode,
    configured: clientId !== '' && clientSecret !== '' && (signupMode === 'open' || allowedEmails.size > 0),
    signupMode,
    clientId,
    clientSecret,
    allowedEmails,
    blockedEmails,
    publicUrl,
    redirectUri: `${publicUrl}/api/auth/google/callback`,
    cookieSecure,
    // __Host- cookies must be Secure, Path=/ and have no Domain, so they cannot
    // be set by another subdomain. Plain http (local use) cannot use the prefix.
    sessionCookie: cookieSecure ? '__Host-applymate_session' : 'applymate_session',
    loginCookie: cookieSecure ? '__Host-applymate_login' : 'applymate_login',
    sessionDays: Number.isFinite(sessionDays) && sessionDays > 0 ? sessionDays : 30,
    googleAuthUrl: config.get('GOOGLE_AUTH_URL') ?? 'https://accounts.google.com/o/oauth2/v2/auth',
    googleTokenUrl: config.get('GOOGLE_TOKEN_URL') ?? 'https://oauth2.googleapis.com/token',
    googleIssuers: (config.get('GOOGLE_ISSUERS') ?? 'https://accounts.google.com,accounts.google.com').split(',').map((issuer) => issuer.trim()).filter(Boolean),
  };
}

/** May this (verified, lower-case) email sign in or keep using a session? */
export function mayUse(settings: Pick<AuthSettings, 'signupMode' | 'allowedEmails' | 'blockedEmails'>, email: string): boolean {
  const normal = email.trim().toLowerCase();
  if (settings.blockedEmails.has(normal)) return false;
  return settings.signupMode === 'open' || settings.allowedEmails.has(normal);
}
