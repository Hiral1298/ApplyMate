import { Body, Controller, Delete, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { AuthSettings } from '../auth/auth.config.js';
import { AUTH_SETTINGS } from '../auth/auth.guard.js';
import { cookieHeader } from '../auth/google-oidc.js';
import { AccountService } from './account.service.js';
import { type AuthUser, CurrentUser } from './current-user.js';

@Controller('account')
export class AccountController {
  constructor(private readonly account: AccountService, @Inject(AUTH_SETTINGS) private readonly settings: AuthSettings) {}

  /** Deletes the signed-in user and everything that is theirs. Body: { confirm: "<their email>" }. */
  @Delete()
  async remove(@CurrentUser() user: AuthUser, @Body('confirm') confirm: unknown, @Res({ passthrough: true }) response: Response) {
    const result = await this.account.delete(user, confirm);
    response.setHeader('Set-Cookie', cookieHeader(this.settings.sessionCookie, '', { maxAgeSec: 0, secure: this.settings.cookieSecure }));
    return result;
  }
}
