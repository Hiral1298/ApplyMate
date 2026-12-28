import { Injectable, Optional } from '@nestjs/common';
import { fetchJson } from '../http-fetch.js';
import type { FetchLike } from '../http-fetch.js';
import { emptyStats } from '../job-source.interface.js';
import type { JobSource, NormalizedJob, SourceStats } from '../job-source.interface.js';
import { countAge, feedJob, MinIntervalCache, sevenDayCutoff } from './feed-job.js';

interface RemoteOkJob {
  id?: string | number;
  slug?: string;
  epoch?: number;
  date?: string;
  company?: string;
  position?: string;
  tags?: unknown[];
  description?: string;
  location?: string;
  salary_min?: number;
  salary_max?: number;
  url?: string;
  legal?: string;
}

/**
 * Remote OK public JSON API (https://remoteok.com/api). The first element
 * is the legal notice: "link back ... to the URL on Remote OK and mention
 * Remote OK as a source". So the apply link and source link are both the
 * Remote OK job page. No published rate limit: reused for 1 hour.
 */
export const REMOTE_OK_URL = 'https://remoteok.com/api';

@Injectable()
export class RemoteOkSource implements JobSource {
  readonly name = 'remoteok';
  readonly filterLocation = true;
  lastStats: SourceStats = emptyStats();
  private readonly cache = new MinIntervalCache<RemoteOkJob[]>(60 * 60 * 1000);
  readonly minIntervalMs = 60 * 60 * 1000;

  constructor(@Optional() private readonly fetchImpl?: FetchLike, @Optional() private readonly now?: () => Date) {}

  async fetchJobs(since: Date): Promise<NormalizedJob[]> {
    const { value: all } = await this.cache.get(async () => {
      const data = await fetchJson<RemoteOkJob[]>(REMOTE_OK_URL, { fetchImpl: this.fetchImpl });
      // Skip the legal notice (it has no id/position).
      return (Array.isArray(data) ? data : []).filter((job) => job.position !== undefined || job.id !== undefined).filter((job) => !job.legal);
    });
    const { recent, stats } = countAge(all, (job) => (typeof job.epoch === 'number' ? new Date(job.epoch * 1000) : job.date ? new Date(job.date) : null), sevenDayCutoff(since, this.now?.()));
    this.lastStats = stats;
    return recent.flatMap(({ item: job, postedAt }) => {
      if (job.id === undefined || !job.position || !job.company || !job.url) return [];
      return [feedJob({
        source: this.name,
        externalId: String(job.id),
        title: job.position,
        company: job.company,
        location: job.location ?? null,
        isRemote: true,
        description: job.description,
        sourceUrl: job.url,
        applyUrl: job.url,
        postedAt,
        salaryMin: job.salary_min,
        salaryMax: job.salary_max,
        currency: 'USD',
        salaryPeriod: 'year',
        tags: (job.tags ?? []).filter((tag): tag is string => typeof tag === 'string'),
      })];
    });
  }
}
