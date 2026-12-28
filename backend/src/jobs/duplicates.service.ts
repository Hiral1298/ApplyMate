import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { findDuplicates } from './duplicates.js';

@Injectable()
export class DuplicatesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Marks duplicates among shared jobs from the last 7 days (and clears old marks).
   * Pasted jobs are private to one user (D-038), so they never take part: a
   * private copy must not hide the shared one from everyone else (I-046).
   */
  async markDuplicates(): Promise<{ groups: number; marked: number }> {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const rows = await this.prisma.$queryRaw<Array<{ id: string; company: string; title: string; location: string | null; locationRestrictions: string[]; descriptionLength: number; hasSalary: boolean; kind: 'DIRECT' | 'POST'; firstSeenAt: Date; duplicateOfId: string | null; source: string; ownerUserId: string | null }>>`
      SELECT id, source, company, title, location, "locationRestrictions", length(description)::int AS "descriptionLength",
             ("salaryMin" IS NOT NULL OR "salaryMax" IS NOT NULL) AS "hasSalary", kind, "firstSeenAt", "duplicateOfId", "ownerUserId"
      FROM jobs WHERE "postedAt" >= ${since}`;
    const shared = rows.filter((row) => row.ownerUserId === null);
    const { groups, duplicateOf } = findDuplicates(shared);
    const changes = shared.filter((row) => (duplicateOf.get(row.id) ?? null) !== row.duplicateOfId);
    for (const row of changes) {
      await this.prisma.job.update({ where: { id: row.id }, data: { duplicateOfId: duplicateOf.get(row.id) ?? null } });
    }
    await this.prisma.job.updateMany({ where: { ownerUserId: { not: null }, duplicateOfId: { not: null } }, data: { duplicateOfId: null } });
    return { groups, marked: duplicateOf.size };
  }
}
