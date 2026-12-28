import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { visibleJobs } from '../jobs/visibility.js';
import {
  APPLICATION_STATUSES, applyStatusChange, followUpDateToUtc, kolkataWeekStart, orderApplications, utcToFollowUpDate,
  type ApplicationStatus,
} from './applications.logic.js';

const JOB_FIELDS = { id: true, title: true, company: true, location: true, applyUrl: true, source: true, recruiterEmail: true } as const;

@Injectable()
export class ApplicationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, now = new Date()) {
    const rows = await this.prisma.application.findMany({ where: { userId }, include: { job: { select: JOB_FIELDS } } });
    const scores = await this.scores(userId, rows.map((row) => row.jobId));
    return orderApplications(rows as Array<(typeof rows)[number] & { status: ApplicationStatus }>, now)
      .map((row) => ({ ...row, job: { ...row.job, matchScore: scores.get(row.jobId) ?? null }, followUpDate: utcToFollowUpDate(row.followUpAt) }));
  }

  /** The user's own match score per job (from their active resume). */
  private async scores(userId: string, jobIds: string[]): Promise<Map<string, number>> {
    if (jobIds.length === 0) return new Map();
    const results = await this.prisma.matchResult.findMany({
      where: { jobId: { in: jobIds }, status: 'ok', resume: { userId, active: true } },
      select: { jobId: true, score: true },
    });
    return new Map(results.map((result) => [result.jobId, result.score]));
  }

  private async withScore<T extends { jobId: string; job: object; followUpAt: Date | null }>(userId: string, row: T) {
    const scores = await this.scores(userId, [row.jobId]);
    return { ...row, job: { ...row.job, matchScore: scores.get(row.jobId) ?? null }, followUpDate: utcToFollowUpDate(row.followUpAt) };
  }

  async setStatus(userId: string, jobId: string, status: ApplicationStatus, now = new Date()) {
    await this.requireJob(userId, jobId);
    const current = await this.prisma.application.findUnique({ where: { userId_jobId: { userId, jobId } } });
    const next = applyStatusChange(current ? { ...current, status: current.status as ApplicationStatus } : null, status, now);
    const row = await this.prisma.application.upsert({
      where: { userId_jobId: { userId, jobId } },
      create: { userId, jobId, ...next },
      update: next,
      include: { job: { select: JOB_FIELDS } },
    });
    return this.withScore(userId, row);
  }

  /** Sets the follow-up date and/or notes; tracks the job as "saved" if it was not tracked. */
  async update(userId: string, jobId: string, input: { followUpDate?: string | null; notes?: string | null }) {
    await this.requireJob(userId, jobId);
    const data: { followUpAt?: Date | null; notes?: string | null } = {};
    if (input.followUpDate !== undefined) data.followUpAt = input.followUpDate ? followUpDateToUtc(input.followUpDate) : null;
    if (input.notes !== undefined) data.notes = input.notes?.trim() || null;
    const row = await this.prisma.application.upsert({
      where: { userId_jobId: { userId, jobId } }, create: { userId, jobId, status: 'saved', ...data }, update: data, include: { job: { select: JOB_FIELDS } },
    });
    return this.withScore(userId, row);
  }

  /** "Applied this week" = applications first marked applied since Monday 00:00 India time. */
  async stats(userId: string, now = new Date()) {
    const weekStart = kolkataWeekStart(now);
    const [appliedThisWeek, grouped, list] = await Promise.all([
      this.prisma.application.count({ where: { userId, appliedAt: { gte: weekStart, lte: now } } }),
      this.prisma.application.groupBy({ by: ['status'], where: { userId }, _count: { _all: true } }),
      this.prisma.application.findMany({ where: { userId }, select: { status: true, followUpAt: true, updatedAt: true } }),
    ]);
    const byStatus = Object.fromEntries(APPLICATION_STATUSES.map((status) => [status, grouped.find((group) => group.status === status)?._count._all ?? 0]));
    const overdue = orderApplications(list as Array<(typeof list)[number] & { status: ApplicationStatus }>, now).filter((row) => row.followUp === 'overdue').length;
    return { appliedThisWeek, weekStart: weekStart.toISOString(), byStatus, overdue };
  }

  /** The job must exist and be visible to this user (a pasted job belongs to one user). */
  private async requireJob(userId: string, jobId: string) {
    const job = await this.prisma.job.findFirst({ where: { id: jobId, ...visibleJobs(userId) }, select: { id: true } });
    if (!job) throw new NotFoundException('Job not found');
  }
}
