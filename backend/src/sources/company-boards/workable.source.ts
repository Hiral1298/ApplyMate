import type { RoleFamily } from '../../jobs/role-families.js';
import { Injectable, Optional } from '@nestjs/common';
import { fetchJson } from '../http-fetch.js';
import type { FetchLike } from '../http-fetch.js';
import type { JobSource, NormalizedJob } from '../job-source.interface.js';
import { fetchPerCompany, loadCompanyBoards } from './company-board.config.js';
import type { CompanyFetchReport } from './company-board.config.js';
import { keepBoardPosting } from './company-board.helpers.js';
import { boardJob } from './board-job.js';

/** Shape of Workable's public job widget API (GET /api/v1/widget/accounts/{account}). */
interface WorkableJob {
  title?: string;
  shortcode?: string;
  telecommuting?: boolean;
  url?: string;
  application_url?: string;
  published_on?: string;
  created_at?: string;
  city?: string;
  state?: string;
  country?: string;
  locations?: Array<{ city?: string; region?: string; country?: string }>;
  description?: string;
}

@Injectable()
export class WorkableSource implements JobSource {
  readonly name = 'workable';
  lastReport: CompanyFetchReport[] = [];

  constructor(@Optional() private readonly fetchImpl?: FetchLike, @Optional() private readonly configPath?: string) {}

  async fetchJobs(since: Date, options: { roles?: readonly RoleFamily[] } = {}): Promise<NormalizedJob[]> {
    this.lastReport = [];
    return fetchPerCompany(loadCompanyBoards('workable', this.configPath), this.lastReport, async (entry, report) => {
      const data = await fetchJson<{ jobs?: WorkableJob[] }>(
        `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(entry.board)}?details=true`,
        { fetchImpl: this.fetchImpl },
      );
      const all = data.jobs ?? [];
      const jobs: NormalizedJob[] = [];
      for (const job of all) {
        if (!job.shortcode || !job.title) continue;
        const first = job.locations?.[0];
        const location = [job.city ?? first?.city, job.state ?? first?.region, job.country ?? first?.country].filter(Boolean).join(', ') || null;
        const isRemote = job.telecommuting === true;
        const published = job.published_on ?? job.created_at;
        const postedAt = published ? new Date(published) : null;
        const extraLocations = (job.locations ?? []).slice(1).map((item) => [item.city, item.region, item.country].filter(Boolean).join(', '));
        if (!keepBoardPosting(report, since, { title: job.title, postedAt, location, isRemote, extraLocations }) || !postedAt) continue;
        jobs.push(boardJob(entry, { externalId: job.shortcode, title: job.title, location, isRemote, description: job.description, url: job.application_url ?? job.url ?? '', postedAt }));
      }
      return { fetched: all.length, jobs };
    }, options.roles);
  }
}
