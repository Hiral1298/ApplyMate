import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { RoleFamily, Seniority } from '../jobs/role-families.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type Profile, type WorkMode, parseProfile } from './profile.js';

@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string): Promise<Profile> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { roles: true, seniority: true, workModes: true, onboardedAt: true } });
    if (!user) throw new NotFoundException('Account not found');
    return { roles: user.roles as RoleFamily[], seniority: user.seniority as Seniority, workModes: user.workModes as WorkMode[], country: 'IN', onboarded: user.onboardedAt !== null };
  }

  async update(userId: string, body: unknown): Promise<Profile> {
    const parsed = parseProfile(body);
    if (!parsed.ok) throw new BadRequestException(parsed.errors);
    await this.prisma.user.update({ where: { id: userId }, data: { ...parsed.value, onboardedAt: new Date() } });
    return this.get(userId);
  }
}
