import { Injectable, Optional } from '@nestjs/common';
import { fetchJson } from '../http-fetch.js';
import type { FetchLike } from '../http-fetch.js';
import { emptyStats } from '../job-source.interface.js';
import type { JobSource, NormalizedJob, SourceStats } from '../job-source.interface.js';
import { countAge, feedJob, MinIntervalCache, sevenDayCutoff } from './feed-job.js';

interface RemotiveJob {
  id?: number;
  url?: string;
  title?: string;
  company_name?: string;
  tags?: unknown[];
  publication_date?: string;
  candidate_required_location?: string;
  description?: string;
}

/**
 * Remotive public API (https://github.com/remotive-com/remote-jobs-api),
 * software-dev category. Terms: link back to the Remotive URL and name
 * Remotive as the source; "max. 4 times a day", so responses are reused for
 * 6 hours. Jobs are shown 24 hours late by Remotive.
 */
export const REMOTIVE_URL = 'https://remotive.com/api/remote-jobs?category=software-dev';

@Injectable()
export class RemotiveSource implements JobSource {
  readonly name = 'remotive';
  readonly filterLocation = true;
  lastStats: SourceStats = emptyStats();
  private readonly cache = new MinIntervalCache<RemotiveJob[]>(6 * 60 * 60 * 1000);
  readonly minIntervalMs = 6 * 60 * 60 * 1000;

  constructor(@Optional() private readonly fetchImpl?: FetchLike, @Optional() private readonly now?: () => Date) {}

  async fetchJobs(since: Date): Promise<NormalizedJob[]> {
    const { value: all } = await this.cache.get(async () => (await fetchJson<{ jobs?: RemotiveJob[] }>(REMOTIVE_URL, { fetchImpl: this.fetchImpl })).jobs ?? []);
    // publication_date has no zone ("2026-12-18T17:17:18"): Remotive sends UTC.
    const { recent, stats } = countAge(all, (job) => (job.publication_date ? new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(job.publication_date) ? job.publication_date : `${job.publication_date}Z`) : null), sevenDayCutoff(since, this.now?.()));
    this.lastStats = stats;
    return recent.flatMap(({ item: job, postedAt }) => {
      if (!job.id || !job.title || !job.company_name || !job.url) return [];
      return [feedJob({
        source: this.name,
        externalId: String(job.id),
        title: job.title,
        company: job.company_name,
        location: job.candidate_required_location ?? null,
        isRemote: true,
        description: job.description,
        sourceUrl: job.url,
        postedAt,
        tags: (job.tags ?? []).filter((tag): tag is string => typeof tag === 'string'),
      })];
    });
  }
}
