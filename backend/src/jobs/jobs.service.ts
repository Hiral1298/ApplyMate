import { jobFitsProfile } from '../profile/profile.js';
import { ProfileService } from '../profile/profile.service.js';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, JobKind } from '@prisma/client';
import { getPostedAtRange } from './date-utils.js';
import type { JobsQuery } from './jobs.query.js';
import { JobsRepository } from './jobs.repository.js';
import { EligibilityTrustService } from './eligibility-trust.service.js';
import { normalizeDescriptionHtml } from '../sources/html.js';
import { contactEmailOf } from '../email-drafts/email-drafts.service.js';
import { visibleJobs } from './visibility.js';

/** Replaces the joined tracker rows (this user's only) with a plain "applicationStatus" (null = not tracked). */
export function withoutApplication<T extends { applications?: Array<{ status: string }> }>(job: T) {
  const { applications, ...rest } = job;
  return { ...rest, applicationStatus: applications?.[0]?.status ?? null };
}

type Score = { score: number; matchedSkills: string[]; missingSkills: string[]; reason: string; status: string };

/** The user's own match result in the fields the frontend reads (decision D-038). */
export function withScore<T extends object>(job: T, score: Score | undefined) {
  return {
    ...job,
    matchScore: score && score.status === 'ok' ? score.score : null,
    matchedSkills: score?.matchedSkills ?? [],
    missingSkills: score?.missingSkills ?? [],
    matchReason: score?.reason ?? null,
    matchStatus: score?.status ?? 'unclear',
  };
}

/** Prisma Decimal turns into a JSON string; the UI needs numbers to format salaries. */
export function salaryNumbers(job: { salaryMin?: unknown; salaryMax?: unknown }) {
  const toNumber = (value: unknown) => (value == null ? null : Number(value));
  return { salaryMin: toNumber(job.salaryMin), salaryMax: toNumber(job.salaryMax) };
}

@Injectable()
export class JobsService {
  constructor(
    private readonly jobsRepository: JobsRepository,
    private readonly eligibilityTrust: EligibilityTrustService,
    private readonly profiles: ProfileService,
  ) {}

  async findAll(userId: string, query: JobsQuery) {
    const date = query.date ?? 'today';
    if (!['today', '3d', '7d'].includes(date)) return { data: [], meta: { page: 1, limit: 20, total: 0 } };

    const page = Number.isInteger(query.page) && (query.page ?? 0) > 0 ? query.page! : 1;
    const limit = Number.isInteger(query.limit) && (query.limit ?? 0) > 0 ? Math.min(query.limit!, 100) : 20;
    const range = getPostedAtRange(date);

    const where: Prisma.JobWhereInput = {
      postedAt: { gte: range.start, lt: range.end },
      duplicateOfId: null,
      AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, visibleJobs(userId)],
    };

    if (query.role?.trim()) where.title = { contains: query.role.trim(), mode: 'insensitive' };
    const source = query.source?.trim();
    if (source) {
      // "greenhouse" also matches every Greenhouse company board ("greenhouse:careem").
      where.OR = source.includes(':')
        ? [{ source: { equals: source, mode: 'insensitive' } }]
        : [{ source: { equals: source, mode: 'insensitive' } }, { source: { startsWith: `${source}:`, mode: 'insensitive' } }];
    }
    if (query.kind && Object.values(JobKind).includes(query.kind)) where.kind = query.kind;
    if (!query.showNonEnglish) where.isEnglish = true;

    // Eligibility is computed in code, so every row in the date range is read
    // (at most 7 days); a fixed cap made totals and "match" sorting wrong.
    const [rows, profile] = await Promise.all([
      this.jobsRepository.findMany(userId, { where, orderBy: [{ postedAt: 'desc' }] }),
      this.profiles.get(userId),
    ]);
    const scores = await this.jobsRepository.scores(userId, rows.map((job) => job.id));

    const enriched = rows.map((row) => {
      const job = withScore(row, scores.get(row.id));
      const eligibilityLabel = this.eligibilityTrust.eligibility(job);
      const eligibilityEvidence = this.eligibilityTrust.eligibilityEvidence(job);
      const trust = this.eligibilityTrust.trust(job);
      return { ...withoutApplication(job), ...salaryNumbers(job), description: normalizeDescriptionHtml(job.description), eligibilityLabel, eligibilityEvidence, trustLabel: trust.label, trustReasons: trust.reasons };
    });

    // The user's roles, level and places to work (D-041). "Show not eligible"
    // also shows places they did not pick; roles and level always apply.
    const visible = enriched.filter((job) => (query.showIneligible || (job.eligibilityLabel !== 'not eligible' && job.eligibilityLabel !== 'Not eligible'))
      && jobFitsProfile(job, job.eligibilityLabel, profile, query.showIneligible));
    // Scores belong to each user, so "best match" is sorted here: highest first,
    // unscored last, newest first within the same score (rows are newest first).
    const sorted = query.sort === 'match'
      ? [...visible].sort((a, b) => (b.matchScore ?? -1) - (a.matchScore ?? -1))
      : visible;
    const start = (page - 1) * limit;
    const data = sorted.slice(start, start + limit);

    return { data, meta: { page, limit, total: visible.length } };
  }

  async findOne(userId: string, id: string) {
    const row = await this.jobsRepository.findVisible(userId, { id, ...visibleJobs(userId) });
    if (!row) throw new NotFoundException('Job not found');
    const job = withScore(row, (await this.jobsRepository.scores(userId, [id])).get(id));
    const eligibilityLabel = this.eligibilityTrust.eligibility(job);
    const eligibilityEvidence = this.eligibilityTrust.eligibilityEvidence(job);
    const trust = this.eligibilityTrust.trust(job);
    return { ...withoutApplication(job), ...salaryNumbers(job), description: normalizeDescriptionHtml(job.description), eligibilityLabel, eligibilityEvidence, trustLabel: trust.label, trustReasons: trust.reasons, contactEmail: contactEmailOf(job) };
  }
}
