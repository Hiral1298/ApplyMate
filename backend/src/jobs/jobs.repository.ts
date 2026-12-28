import { ROLE_FAMILIES, type RoleFamily } from './role-families.js';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class JobsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findBySourceExternalId(source: string, externalId: string) {
    return this.prisma.job.findUnique({
      where: { source_externalId: { source, externalId } },
    });
  }

  create(data: Prisma.JobUncheckedCreateInput) {
    return this.prisma.job.create({ data });
  }

  upsert(data: Prisma.JobUncheckedCreateInput) {
    return this.prisma.job.upsert({
      where: {
        source_externalId: {
          source: data.source,
          externalId: data.externalId,
        },
      },
      create: data,
      update: {
        kind: data.kind,
        title: data.title,
        company: data.company,
        location: data.location,
        locationRestrictions: data.locationRestrictions,
        timezoneRestrictions: data.timezoneRestrictions,
        isRemote: data.isRemote,
        description: data.description,
        applyUrl: data.applyUrl,
        sourceUrl: data.sourceUrl,
        visaFilterMatched: data.visaFilterMatched,
        salaryMin: data.salaryMin,
        salaryMax: data.salaryMax,
        currency: data.currency,
        salaryPeriod: data.salaryPeriod,
        languageCode: data.languageCode,
        isEnglish: data.isEnglish,
        postedAt: data.postedAt,
        expiresAt: data.expiresAt,
      },
    });
  }

  /** Jobs with this user's tracker status, if they track them. */
  findMany(userId: string, args: Omit<Prisma.JobFindManyArgs, 'include' | 'select'>) {
    return this.prisma.job.findMany({ ...args, include: { applications: { where: { userId }, select: { status: true } } } });
  }

  /** A job the user may see (visibleJobs is part of `where`), with their tracker status. */
  findVisible(userId: string, where: Prisma.JobWhereInput) {
    return this.prisma.job.findFirst({ where, include: { applications: { where: { userId }, select: { status: true } } } });
  }

  /** This user's scores (from their active resume) for these jobs. */
  async scores(userId: string, jobIds: string[]) {
    if (jobIds.length === 0) return new Map<string, { score: number; matchedSkills: string[]; missingSkills: string[]; reason: string; status: string }>();
    const rows = await this.prisma.matchResult.findMany({
      where: { jobId: { in: jobIds }, resume: { userId, active: true } },
      select: { jobId: true, score: true, matchedSkills: true, missingSkills: true, reason: true, status: true },
    });
    return new Map(rows.map((row) => [row.jobId, row]));
  }

  /** Every role family a set-up user picked; `node-backend` when nobody has (the original ApplyMate roles). */
  async wantedRoleFamilies(): Promise<RoleFamily[]> {
    const users = await this.prisma.user.findMany({ where: { onboardedAt: { not: null } }, select: { roles: true } });
    const wanted = ROLE_FAMILIES.filter((family) => users.some((user) => user.roles.includes(family)));
    return wanted.length > 0 ? wanted : ['node-backend'];
  }

  countWhere(where: Prisma.JobWhereInput) {
    return this.prisma.job.count({ where });
  }

  count() {
    return this.prisma.job.count();
  }

  async repeatedSourceExternalIds(): Promise<
    Array<{ source: string; externalId: string; count: bigint }>
  > {
    return this.prisma.$queryRaw<Array<{ source: string; externalId: string; count: bigint }>>`
      SELECT "source", "external_id", COUNT(*)::bigint AS "count"
      FROM "jobs"
      GROUP BY "source", "external_id"
      HAVING COUNT(*) > 1
    `;
  }
}
