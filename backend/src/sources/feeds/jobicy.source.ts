import { Injectable, Optional } from '@nestjs/common';
import { fetchJson } from '../http-fetch.js';
import type { FetchLike } from '../http-fetch.js';
import { emptyStats } from '../job-source.interface.js';
import type { JobSource, NormalizedJob, SourceStats } from '../job-source.interface.js';
import { countAge, feedJob, MinIntervalCache, sevenDayCutoff } from './feed-job.js';

interface JobicyJob {
  id?: number;
  url?: string;
  jobTitle?: string;
  companyName?: string;
  jobIndustry?: unknown[];
  jobGeo?: string;
  jobDescription?: string;
  pubDate?: string;
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string;
  salaryPeriod?: string;
}

interface JobicyPage { jobs?: JobicyJob[]; nextCursor?: string | null; hasMore?: boolean }

/**
 * Jobicy public API (https://jobicy.com/jobs-rss-feed): /api/jobs with
 * tag=nodejs,typescript,backend (comma = OR). Terms: credit Jobicy and keep
 * apply links on the Jobicy job page; start automated passes at most once an
 * hour. The feed only holds the last 7 days.
 */
export const JOBICY_TAGS = ['nodejs', 'typescript', 'backend'];
export const JOBICY_MAX_PAGES = 10;

@Injectable()
export class JobicySource implements JobSource {
  readonly name = 'jobicy';
  readonly filterLocation = true;
  lastStats: SourceStats = emptyStats();
  private readonly cache = new MinIntervalCache<JobicyJob[]>(60 * 60 * 1000);
  readonly minIntervalMs = 60 * 60 * 1000;

  constructor(@Optional() private readonly fetchImpl?: FetchLike, @Optional() private readonly now?: () => Date) {}

  async fetchJobs(since: Date): Promise<NormalizedJob[]> {
    const { value: all } = await this.cache.get(() => this.readAll());
    const { recent, stats } = countAge(all, (job) => (job.pubDate ? new Date(job.pubDate) : null), sevenDayCutoff(since, this.now?.()));
    this.lastStats = stats;
    return recent.flatMap(({ item: job, postedAt }) => {
      if (!job.id || !job.jobTitle || !job.companyName || !job.url) return [];
      return [feedJob({
        source: this.name,
        externalId: String(job.id),
        title: job.jobTitle,
        company: job.companyName,
        location: job.jobGeo ?? null,
        isRemote: true,
        description: job.jobDescription,
        sourceUrl: job.url,
        postedAt,
        salaryMin: job.salaryMin,
        salaryMax: job.salaryMax,
        currency: job.salaryCurrency,
        salaryPeriod: job.salaryPeriod,
        tags: (job.jobIndustry ?? []).filter((tag): tag is string => typeof tag === 'string'),
      })];
    });
  }

  private async readAll(): Promise<JobicyJob[]> {
    const all: JobicyJob[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < JOBICY_MAX_PAGES; page += 1) {
      const params = new URLSearchParams({ tag: JOBICY_TAGS.join(','), count: '100' });
      if (cursor) params.set('cursor', cursor);
      const data: JobicyPage = await fetchJson<JobicyPage>(`https://jobicy.com/api/jobs?${params.toString()}`, { fetchImpl: this.fetchImpl });
      all.push(...(data.jobs ?? []));
      cursor = data.nextCursor ?? null;
      if (!data.hasMore || !cursor || (data.jobs ?? []).length === 0) break;
    }
    return all;
  }
}
