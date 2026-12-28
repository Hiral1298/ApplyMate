import { Injectable, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { type AuthUser, LOCAL_USER } from './current-user.js';

@Injectable()
export class UsersService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  /** The built-in local user always exists (a fresh database gets it from the migration too). */
  async onModuleInit(): Promise<void> {
    // A fresh database gets the profile ApplyMate was built for (same as the profile migration).
    await this.prisma.user.upsert({
      where: { id: LOCAL_USER.id },
      create: { ...LOCAL_USER, name: 'You', roles: ['node-backend'], seniority: 'senior', workModes: ['india', 'visa', 'uae'], onboardedAt: new Date() },
      update: {},
    });
  }

  /**
   * Signing in for the first time creates the user (sign-up); later sign-ins
   * update lastLoginAt. LOCAL_OWNER_EMAIL signs in as the built-in local user,
   * so this computer's data is the same with sign-in on or off (D-047).
   */
  async signIn(email: string, name?: string | null): Promise<AuthUser> {
    const owner = localOwnerEmail();
    if (owner && email.trim().toLowerCase() === owner) {
      await this.prisma.user.update({ where: { id: LOCAL_USER.id }, data: { lastLoginAt: new Date() } });
      return { id: LOCAL_USER.id, email: owner };
    }
    const user = await this.prisma.user.upsert({
      where: { email },
      create: { email, name: name ?? null, lastLoginAt: new Date() },
      update: { lastLoginAt: new Date(), ...(name ? { name } : {}) },
    });
    return { id: user.id, email: user.email };
  }
}

/** The Google account that owns the built-in local user's data, lower case; '' when unset. */
export function localOwnerEmail(env: NodeJS.ProcessEnv = process.env): string {
  return (env.LOCAL_OWNER_EMAIL ?? '').trim().toLowerCase();
}
