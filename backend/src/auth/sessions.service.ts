import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from '../users/current-user.js';
import { randomToken, sha256 } from './google-oidc.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** lastSeenAt is written at most this often, not on every request. */
const TOUCH_EVERY_MS = 60 * 60 * 1000;

@Injectable()
export class SessionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Starts a session and returns the cookie token (the database keeps only its hash). */
  async create(user: AuthUser, days: number): Promise<string> {
    const token = randomToken(32);
    await this.prisma.session.create({ data: { tokenHash: sha256(token), email: user.email, userId: user.id, expiresAt: new Date(Date.now() + days * DAY_MS) } });
    // Expired rows are cleared now and then, when someone signs in.
    await this.prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    return token;
  }

  /** The signed-in user for a cookie token, or null when unknown or expired. */
  async user(token: string, mayUse: (email: string) => boolean): Promise<AuthUser | null> {
    const session = await this.prisma.session.findUnique({ where: { tokenHash: sha256(token) } });
    if (!session || session.expiresAt.getTime() <= Date.now()) return null;
    // Removing an email from ALLOWED_EMAILS ends its sessions at once.
    if (!mayUse(session.email)) return null;
    if (Date.now() - session.lastSeenAt.getTime() > TOUCH_EVERY_MS) {
      await this.prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
    }
    return { id: session.userId, email: session.email };
  }

  async end(token: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  }
}
