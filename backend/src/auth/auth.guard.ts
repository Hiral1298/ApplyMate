import { type CanActivate, type ExecutionContext, ForbiddenException, Inject, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { type AuthUser, LOCAL_USER } from '../users/current-user.js';
import { type AuthSettings, mayUse } from './auth.config.js';
import { readCookie } from './google-oidc.js';
import { SessionsService } from './sessions.service.js';

export const AUTH_SETTINGS = Symbol('AUTH_SETTINGS');
const PUBLIC_KEY = 'applymate:public';

/** Marks a route that works without signing in (health check, sign-in itself). */
export const Public = () => SetMetadata(PUBLIC_KEY, true);

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Runs before every route (decision D-032):
 * 1. A browser request that changes data must come from an ApplyMate page
 *    (Origin check, a second guard against cross-site requests next to SameSite).
 * 2. Every route needs a valid session unless it is @Public() or AUTH_MODE=off.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly allowedOrigins: Set<string>;

  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    @Inject(AUTH_SETTINGS) private readonly settings: AuthSettings,
    @Inject('ALLOWED_ORIGINS') origins: string[],
  ) {
    this.allowedOrigins = new Set([...origins, new URL(settings.publicUrl).origin]);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<Request & { authUser?: AuthUser }>();

    const origin = request.headers.origin;
    if (!SAFE_METHODS.has(request.method) && origin && !this.allowedOrigins.has(origin)) {
      throw new ForbiddenException('This request came from another site.');
    }

    // One computer: everything belongs to the built-in local user.
    if (this.settings.mode === 'off') {
      request.authUser = LOCAL_USER;
      return true;
    }
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const token = readCookie(request.headers.cookie, this.settings.sessionCookie);
    const user = token ? await this.sessions.user(token, (email) => mayUse(this.settings, email)) : null;
    if (!user) throw new UnauthorizedException('Sign in to use ApplyMate.');
    request.authUser = user;
    return true;
  }
}
