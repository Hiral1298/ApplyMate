import type { RoleFamily } from '../../jobs/role-families.js';
import { Injectable, Optional } from '@nestjs/common';
import { fetchJson } from '../http-fetch.js';
import type { FetchLike } from '../http-fetch.js';
import type { JobSource, NormalizedJob } from '../job-source.interface.js';
import { fetchPerCompany, loadCompanyBoards } from './company-board.config.js';
import type { CompanyFetchReport } from './company-board.config.js';
import { keepBoardPosting } from './company-board.helpers.js';
import { boardJob } from './board-job.js';

interface GreenhouseJob { id?: number; title?: string; absolute_url?: string; location?: { name?: string }; content?: string; first_published?: string; updated_at?: string }

@Injectable()
export class GreenhouseSource implements JobSource {
  readonly name = 'greenhouse';
  lastReport: CompanyFetchReport[] = [];

  constructor(@Optional() private readonly fetchImpl?: FetchLike, @Optional() private readonly configPath?: string) {}

  async fetchJobs(since: Date, options: { roles?: readonly RoleFamily[] } = {}): Promise<NormalizedJob[]> {
    this.lastReport = [];
    return fetchPerCompany(loadCompanyBoards('greenhouse', this.configPath), this.lastReport, async (entry, report) => {
      const response = await fetchJson<{ jobs?: GreenhouseJob[] }>(
        `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(entry.board)}/jobs?content=true`,
        { fetchImpl: this.fetchImpl },
      );
      const all = response.jobs ?? [];
      const jobs: NormalizedJob[] = [];
      for (const job of all) {
        if (!job.id || !job.title) continue;
        const location = job.location?.name ?? null;
        const published = job.first_published ?? job.updated_at;
        const postedAt = published ? new Date(published) : null;
        const isRemote = /remote/i.test(location ?? '');
        if (!keepBoardPosting(report, since, { title: job.title, postedAt, location, isRemote }) || !postedAt) continue;
        jobs.push(boardJob(entry, { externalId: String(job.id), title: job.title, location, isRemote, description: job.content, url: job.absolute_url ?? '', postedAt }));
      }
      return { fetched: all.length, jobs };
    }, options.roles);
  }
}
