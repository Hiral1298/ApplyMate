import { ProfileService } from '../profile/profile.service.js';
import { LOCAL_USER } from '../users/current-user.js';
import { Controller, Get, HttpCode, Inject, Logger, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { type AuthSettings, mayUse } from './auth.config.js';
import { AUTH_SETTINGS, Public } from './auth.guard.js';
import { authorizationUrl, checkIdToken, cookieHeader, exchangeCode, LoginError, pkcePair, randomToken, readCookie, safeNext, sameString } from './google-oidc.js';
import { PendingLogins, RateLimiter } from './pending-logins.js';
import { SessionsService } from './sessions.service.js';
import { UsersService } from '../users/users.service.js';

const LOGIN_COOKIE_SEC = 10 * 60;

@Public()
@Controller('auth')
export class AuthController {
  private readonly logger = new Logger('Auth');
  private readonly pending = new PendingLogins();
  private readonly limiter = new RateLimiter();

  constructor(private readonly sessions: SessionsService, private readonly users: UsersService, private readonly profiles: ProfileService, @Inject(AUTH_SETTINGS) private readonly settings: AuthSettings) {
    if (settings.mode === 'off') this.logger.warn('AUTH_MODE=off: anyone who can reach this server can use it. Local use only.');
    else if (!settings.configured) this.logger.warn(`Google sign-in is not set up (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET${settings.signupMode === 'allowlist' ? ', ALLOWED_EMAILS' : ''}), so nobody can sign in. See docs/google-login-setup.md.`);
    else this.logger.log(settings.signupMode === 'open' ? 'Sign-up is open: any verified Google account can create an account.' : `Sign-in is limited to ${settings.allowedEmails.size} allowed email(s).`);
  }

  /** Who is signed in. Never 401, so the login page can ask before signing in. */
  @Get('me')
  async me(@Req() request: Request): Promise<{ mode: string; configured: boolean; signupMode: string; authenticated: boolean; email: string | null; onboarded: boolean; localOwner: boolean }> {
    const { mode, configured, signupMode } = this.settings;
    // onboarded: the profile is set up (D-041); the app sends new users to /profile first.
    if (mode === 'off') return { mode, configured, signupMode, authenticated: true, email: null, onboarded: (await this.profiles.get(LOCAL_USER.id)).onboarded, localOwner: true };
    const token = readCookie(request.headers.cookie, this.settings.sessionCookie);
    const user = token ? await this.sessions.user(token, (email) => mayUse(this.settings, email)) : null;
    const onboarded = user ? (await this.profiles.get(user.id)).onboarded : false;
    // localOwner: this account is the built-in local user (LOCAL_OWNER_EMAIL, D-047), which cannot be deleted.
    return { mode, configured, signupMode, authenticated: user !== null, email: user?.email ?? null, onboarded, localOwner: user?.id === LOCAL_USER.id };
  }

  /** Step 1: send the browser to Google. */
  @Get('google')
  start(@Req() request: Request, @Res() response: Response, @Query('next') nextParam?: string): void {
    const next = safeNext(nextParam);
    if (this.settings.mode === 'off') return response.redirect(302, next);
    if (!this.settings.configured) return this.fail(response, 'not_configured');
    if (!this.limiter.allow(`start:${request.ip}`)) return this.fail(response, 'too_many');

    // The login cookie must be set on the same host Google sends the browser
    // back to, so always start at PUBLIC_URL (e.g. 127.0.0.1 -> localhost).
    const publicHost = new URL(this.settings.publicUrl).host;
    const forwardedHost = String(request.headers['x-forwarded-host'] ?? '').split(',')[0].trim();
    if (forwardedHost && forwardedHost !== publicHost) {
      return response.redirect(302, `${this.settings.publicUrl}/api/auth/google?next=${encodeURIComponent(next)}`);
    }

    const state = randomToken(32);
    const nonce = randomToken(32);
    const { verifier, challenge } = pkcePair();
    this.pending.add(state, { nonce, verifier, next });
    response.setHeader('Set-Cookie', cookieHeader(this.settings.loginCookie, state, { maxAgeSec: LOGIN_COOKIE_SEC, secure: this.settings.cookieSecure }));
    response.setHeader('Cache-Control', 'no-store');
    response.redirect(302, authorizationUrl(this.settings, { state, nonce, challenge }));
  }

  /** Step 2: Google sends the browser back with a one-time code. */
  @Get('google/callback')
  async callback(@Req() request: Request, @Res() response: Response, @Query('code') code?: string, @Query('state') state?: string, @Query('error') error?: string): Promise<void> {
    if (this.settings.mode === 'off') return response.redirect(302, '/');
    if (!this.settings.configured) return this.fail(response, 'not_configured');
    if (!this.limiter.allow(`callback:${request.ip}`)) return this.fail(response, 'too_many');
    const clearLogin = cookieHeader(this.settings.loginCookie, '', { maxAgeSec: 0, secure: this.settings.cookieSecure });
    try {
      if (error) throw new LoginError(error === 'access_denied' ? 'not_allowed' : 'google_error', `Google returned "${String(error).slice(0, 40)}".`);
      const cookieState = readCookie(request.headers.cookie, this.settings.loginCookie);
      if (!code || !state || !cookieState || !sameString(state, cookieState)) throw new LoginError('expired', 'The sign-in link does not match this browser.');
      const login = this.pending.take(state);
      if (!login) throw new LoginError('expired', 'The sign-in took too long or was already used.');

      const idToken = await exchangeCode(this.settings, code, login.verifier);
      const email = checkIdToken(idToken, { clientId: this.settings.clientId, nonce: login.nonce, issuers: this.settings.googleIssuers });
      if (!mayUse(this.settings, email)) throw new LoginError('not_allowed', this.settings.signupMode === 'open' ? 'This Google account is blocked.' : 'This Google account is not on ALLOWED_EMAILS.');

      const user = await this.users.signIn(email);
      const token = await this.sessions.create(user, this.settings.sessionDays);
      response.setHeader('Set-Cookie', [clearLogin, cookieHeader(this.settings.sessionCookie, token, { maxAgeSec: this.settings.sessionDays * 86_400, secure: this.settings.cookieSecure })]);
      response.setHeader('Cache-Control', 'no-store');
      this.logger.log('Signed in.');
      response.redirect(302, login.next);
    } catch (caught) {
      const failure = caught instanceof LoginError ? caught : new LoginError('failed', 'Sign-in failed.');
      // The reason only: never the code, tokens or email.
      this.logger.warn(`Sign-in refused: ${failure.reason} (${failure.message})`);
      response.setHeader('Set-Cookie', clearLogin);
      this.fail(response, failure.reason);
    }
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<void> {
    const token = readCookie(request.headers.cookie, this.settings.sessionCookie);
    if (token) await this.sessions.end(token);
    response.setHeader('Set-Cookie', cookieHeader(this.settings.sessionCookie, '', { maxAgeSec: 0, secure: this.settings.cookieSecure }));
  }

  private fail(response: Response, reason: string): void {
    response.setHeader('Cache-Control', 'no-store');
    response.redirect(302, `/login?error=${reason}`);
  }
}
