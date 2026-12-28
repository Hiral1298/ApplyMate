import type { RoleFamily } from '../../jobs/role-families.js';
import { Injectable, Optional } from '@nestjs/common';
import { fetchJson } from '../http-fetch.js';
import type { FetchLike } from '../http-fetch.js';
import type { JobSource, NormalizedJob } from '../job-source.interface.js';
import { fetchPerCompany, loadCompanyBoards } from './company-board.config.js';
import type { CompanyFetchReport } from './company-board.config.js';
import { keepBoardPosting } from './company-board.helpers.js';
import { boardJob } from './board-job.js';

interface LeverJob { id?: string; text?: string; hostedUrl?: string; categories?: { location?: string; allLocations?: string[] }; workplaceType?: string; description?: string; descriptionPlain?: string; lists?: Array<{ text?: string; content?: string }>; additional?: string; createdAt?: number }

/**
 * Lever splits a posting: `description` is often only the intro, while the
 * requirements are in `lists` (heading + <li> items) and `additional`.
 * The job page shows all three, so the saved text does too.
 */
export function leverDescription(job: LeverJob): string {
  const lists = (job.lists ?? []).map((list) => `<h3>${list.text ?? ''}</h3><ul>${list.content ?? ''}</ul>`).join('');
  return [job.description ?? job.descriptionPlain ?? '', lists, job.additional ?? ''].filter(Boolean).join('\n');
}

@Injectable()
export class LeverSource implements JobSource {
  readonly name = 'lever';
  lastReport: CompanyFetchReport[] = [];

  constructor(@Optional() private readonly fetchImpl?: FetchLike, @Optional() private readonly configPath?: string) {}

  async fetchJobs(since: Date, options: { roles?: readonly RoleFamily[] } = {}): Promise<NormalizedJob[]> {
    this.lastReport = [];
    return fetchPerCompany(loadCompanyBoards('lever', this.configPath), this.lastReport, async (entry, report) => {
      const all = await fetchJson<LeverJob[]>(`https://api.lever.co/v0/postings/${encodeURIComponent(entry.board)}?mode=json`, { fetchImpl: this.fetchImpl });
      const jobs: NormalizedJob[] = [];
      for (const job of Array.isArray(all) ? all : []) {
        if (!job.id || !job.text) continue;
        const location = job.categories?.location ?? null;
        const isRemote = job.workplaceType === 'remote' || /remote/i.test(location ?? '');
        // Lever sends createdAt in milliseconds.
        const postedAt = typeof job.createdAt === 'number' ? new Date(job.createdAt) : null;
        const extraLocations = job.categories?.allLocations ?? [];
        if (!keepBoardPosting(report, since, { title: job.text, postedAt, location, isRemote, extraLocations }) || !postedAt) continue;
        jobs.push(boardJob(entry, { externalId: job.id, title: job.text, location, isRemote, description: leverDescription(job), url: job.hostedUrl ?? '', postedAt }));
      }
      return { fetched: Array.isArray(all) ? all.length : 0, jobs };
    }, options.roles);
  }
}
