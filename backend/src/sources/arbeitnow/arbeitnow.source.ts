import { Injectable, Optional } from '@nestjs/common';
import { fetchJson } from '../http-fetch.js';
import type { FetchLike } from '../http-fetch.js';
import { emptyStats } from '../job-source.interface.js';
import type { JobSource, NormalizedJob, SourceStats } from '../job-source.interface.js';
import { detectLanguage } from '../../jobs/language.js';
import { normalizeDescriptionHtml } from '../html.js';
import { cleanArbeitnowCompany } from './company-name.js';

interface ArbeitnowJob {
  slug?: string;
  title?: string;
  company_name?: string;
  location?: string;
  remote?: boolean;
  description?: string;
  url?: string;
  created_at?: number;
  tags?: unknown[];
}

interface ArbeitnowResponse {
  data?: ArbeitnowJob[];
  links?: { next?: string | null };
}

@Injectable()
export class ArbeitnowSource implements JobSource {
  readonly name = 'arbeitnow';

  lastStats: SourceStats = emptyStats();

  constructor(@Optional() private readonly fetchImpl?: FetchLike) {}

  async fetchJobs(since: Date): Promise<NormalizedJob[]> {
    const cutoff = new Date(Math.max(since.getTime(), Date.now() - 7 * 24 * 60 * 60 * 1000));
    const jobsBySlug = new Map<string, NormalizedJob>();
    const visitedUrls = new Set<string>();
    let url: string | null = 'https://www.arbeitnow.com/api/job-board-api?visa_sponsorship=true';
    this.lastStats = emptyStats();

    while (url) {
      if (visitedUrls.has(url)) break;
      visitedUrls.add(url);

      const data: ArbeitnowResponse = await fetchJson<ArbeitnowResponse>(url, { fetchImpl: this.fetchImpl });
      const pageJobs = data.data ?? [];
      if (pageJobs.length === 0) break;

      let everyJobOlder = true;
      for (const job of pageJobs) {
        const postedAt = this.secondsToDate(job.created_at);
        this.lastStats.fetched += 1;
        if (!(postedAt && postedAt >= cutoff)) this.lastStats.tooOld += 1;
        if (postedAt && postedAt >= cutoff) {
          everyJobOlder = false;
          const mapped = this.mapJob(job, postedAt);
          if (mapped) jobsBySlug.set(mapped.externalId, mapped);
        }
      }

      if (everyJobOlder) break;
      url = data.links?.next ?? null;
    }

    return [...jobsBySlug.values()];
  }

  private secondsToDate(value: number | undefined): Date | null {
    if (value === undefined || !Number.isFinite(value)) return null;
    return new Date(value * 1000);
  }

  private mapJob(job: ArbeitnowJob, postedAt: Date): NormalizedJob | null {
    if (!job.slug || !job.title || !job.company_name) return null;

    const description = normalizeDescriptionHtml(job.description);
    const language = detectLanguage(`${job.title} ${description.replace(/<[^>]+>/g, ' ')}`);

    return {
      source: this.name,
      externalId: job.slug,
      kind: 'POST',
      title: job.title,
      company: cleanArbeitnowCompany(job.company_name),
      location: job.location?.trim() || null,
      locationRestrictions: [],
      timezoneRestrictions: [],
      isRemote: job.remote === true,
      description,
      applyUrl: job.url ?? `https://www.arbeitnow.com/jobs/${job.slug}`,
      sourceUrl: job.url ?? `https://www.arbeitnow.com/jobs/${job.slug}`,
      visaFilterMatched: true,
      salaryMin: null,
      salaryMax: null,
      currency: null,
      salaryPeriod: null,
      languageCode: language.languageCode,
      isEnglish: language.isEnglish,
      postedAt,
      expiresAt: null,
      tags: (job.tags ?? []).filter((value): value is string => typeof value === 'string'),
    };
  }
}
