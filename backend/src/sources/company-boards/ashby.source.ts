import type { RoleFamily } from '../../jobs/role-families.js';
import { Injectable, Optional } from '@nestjs/common';
import { fetchJson } from '../http-fetch.js';
import type { FetchLike } from '../http-fetch.js';
import type { JobSource, NormalizedJob } from '../job-source.interface.js';
import { fetchPerCompany, loadCompanyBoards } from './company-board.config.js';
import type { CompanyFetchReport } from './company-board.config.js';
import { keepBoardPosting } from './company-board.helpers.js';
import { boardJob } from './board-job.js';

interface AshbyJob { id?: string; title?: string; location?: string; secondaryLocations?: Array<{ location?: string }>; isRemote?: boolean; descriptionHtml?: string; publishedAt?: string; jobUrl?: string; isListed?: boolean }

@Injectable()
export class AshbySource implements JobSource {
  readonly name = 'ashby';
  lastReport: CompanyFetchReport[] = [];

  constructor(@Optional() private readonly fetchImpl?: FetchLike, @Optional() private readonly configPath?: string) {}

  async fetchJobs(since: Date, options: { roles?: readonly RoleFamily[] } = {}): Promise<NormalizedJob[]> {
    this.lastReport = [];
    return fetchPerCompany(loadCompanyBoards('ashby', this.configPath), this.lastReport, async (entry, report) => {
      const data = await fetchJson<{ jobs?: AshbyJob[] } | AshbyJob[]>(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(entry.board)}`, { fetchImpl: this.fetchImpl });
      const all = Array.isArray(data) ? data : (data.jobs ?? []);
      const jobs: NormalizedJob[] = [];
      for (const job of all) {
        if (!job.id || !job.title || job.isListed === false) continue;
        const location = job.location ?? null;
        const isRemote = job.isRemote === true || /remote/i.test(location ?? '');
        const postedAt = job.publishedAt ? new Date(job.publishedAt) : null;
        const extraLocations = (job.secondaryLocations ?? []).map((item) => item.location ?? '').filter(Boolean);
        if (!keepBoardPosting(report, since, { title: job.title, postedAt, location, isRemote, extraLocations }) || !postedAt) continue;
        jobs.push(boardJob(entry, { externalId: job.id, title: job.title, location, isRemote, description: job.descriptionHtml, url: job.jobUrl ?? '', postedAt }));
      }
      return { fetched: all.length, jobs };
    }, options.roles);
  }
}
