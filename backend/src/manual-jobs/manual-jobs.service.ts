import { Injectable, Logger } from '@nestjs/common';
import { JobKind } from '@prisma/client';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { JobsService } from '../jobs/jobs.service.js';
import { detectLanguage } from '../jobs/language.js';
import { AiQueue } from '../ai/ai.queue.js';
import { MatchService } from '../ai/match.service.js';
import type { SaveManualJob } from './manual-jobs.schemas.js';

export const MANUAL_SOURCE = 'manual';

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Pasted plain text -> safe HTML paragraphs for the job page. */
export function textToHtml(text: string): string {
  return text.trim().split(/\n\s*\n/).map((block) => `<p>${escapeHtml(block.trim()).replace(/\n/g, '<br>')}</p>`).join('\n');
}

/** Same pasted text and link -> same id, so saving twice updates one job. */
/**
 * Same text and link = same job, so pasting twice updates it. Each user has
 * their own copy (decision D-038): the id starts with the user id, except for
 * the local user, whose ids stay as they were before users existed.
 */
export function manualExternalId(text: string, link?: string, userId = 'local'): string {
  const hash = createHash('sha256').update(`${text.replace(/\s+/g, ' ').trim()}\n${link ?? ''}`).digest('hex').slice(0, 24);
  return userId === 'local' ? hash : `${userId}:${hash}`;
}

@Injectable()
export class ManualJobsService {
  private readonly logger = new Logger(ManualJobsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly matches: MatchService,
    private readonly queue: AiQueue,
  ) {}

  /**
   * Saves a pasted job (kind POST, source "manual"). The link is stored only,
   * never fetched. Eligibility and trust are applied by JobsService; the match
   * score is queued for the local AI.
   */
  async save(userId: string, input: SaveManualJob) {
    const externalId = manualExternalId(input.text, input.link, userId);
    const language = detectLanguage(input.text);
    const data = {
      kind: JobKind.POST,
      title: input.title,
      company: input.company,
      location: input.location,
      locationRestrictions: input.location ? [input.location] : [],
      timezoneRestrictions: [],
      isRemote: /\bremote\b|work from home|wfh/i.test(`${input.location ?? ''} ${input.text}`),
      description: textToHtml(input.text),
      applyUrl: input.link ?? '',
      sourceUrl: input.link ?? '',
      visaFilterMatched: false,
      salaryMin: input.salaryMin ?? null,
      salaryMax: input.salaryMax ?? null,
      currency: input.currency,
      salaryPeriod: input.salaryPeriod,
      languageCode: language.languageCode,
      isEnglish: language.isEnglish,
      skills: input.skills,
      recruiterEmail: input.recruiterEmail ?? null,
    };
    const saved = await this.prisma.job.upsert({
      where: { source_externalId: { source: MANUAL_SOURCE, externalId } },
      create: { source: MANUAL_SOURCE, externalId, postedAt: new Date(), ownerUserId: userId, ...data },
      update: data,
    });

    const matchQueued = !this.queue.has(saved.id, userId);
    if (matchQueued) {
      this.queue.enqueue(saved.id, async () => {
        await this.matches.prepareJobEmbedding(saved.id);
        const result = await this.matches.scoreJob(saved.id, userId);
        if (result.status !== 'ok') throw new Error(`${saved.title}: ${result.reason}`);
        return result;
      }, saved.title, userId).catch((error: unknown) => this.logger.warn(error instanceof Error ? error.message : String(error)));
    }
    // findOne adds the eligibility and trust labels.
    return { job: await this.jobs.findOne(userId, saved.id), matchQueued };
  }
}
