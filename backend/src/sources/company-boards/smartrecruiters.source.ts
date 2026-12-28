import type { RoleFamily } from '../../jobs/role-families.js';
import { Injectable, Optional } from '@nestjs/common';
import { fetchJson } from '../http-fetch.js';
import type { FetchLike } from '../http-fetch.js';
import type { JobSource, NormalizedJob } from '../job-source.interface.js';
import { fetchPerCompany, loadCompanyBoards } from './company-board.config.js';
import type { CompanyBoardEntry, CompanyFetchReport } from './company-board.config.js';
import { keepBoardPosting } from './company-board.helpers.js';
import { boardJob } from './board-job.js';

interface SrJob {
  id?: string;
  ref?: string;
  name?: string;
  location?: { city?: string; region?: string; country?: string; fullLocation?: string; remote?: boolean };
  customField?: Array<{ fieldLabel?: string; valueLabel?: string }>;
  releasedDate?: string;
  jobAd?: { sections?: Record<string, { title?: string; text?: string } | undefined> };
  postingUrl?: string;
  applyUrl?: string;
}

interface SrPage { offset?: number; limit?: number; totalFound?: number; content?: SrJob[] }

const PAGE_SIZE = 100;
const MAX_PAGES = 10;

@Injectable()
export class SmartRecruitersSource implements JobSource {
  readonly name = 'smartrecruiters';
  lastReport: CompanyFetchReport[] = [];

  constructor(@Optional() private readonly fetchImpl?: FetchLike, @Optional() private readonly configPath?: string) {}

  async fetchJobs(since: Date, options: { roles?: readonly RoleFamily[] } = {}): Promise<NormalizedJob[]> {
    this.lastReport = [];
    return fetchPerCompany(loadCompanyBoards('smartrecruiters', this.configPath), this.lastReport, async (entry, report) => {
      const all = await this.listPostings(entry);
      const jobs: NormalizedJob[] = [];
      for (const job of all) {
        const id = job.id ?? job.ref;
        if (!id || !job.name) continue;
        // A shared account (Delivery Hero) lists other brands too.
        if (entry.brand && !job.customField?.some((field) => field.valueLabel?.toLowerCase() === entry.brand!.toLowerCase())) {
          report.otherBrand = (report.otherBrand ?? 0) + 1;
          continue;
        }
        const location = job.location?.fullLocation?.replace(/,\s*,/g, ',')
          ?? ([job.location?.city, job.location?.region, job.location?.country].filter(Boolean).join(', ') || null);
        const isRemote = job.location?.remote === true;
        // Country codes: "ae" and "in" are not in the location text on some postings.
        const country = job.location?.country?.toLowerCase();
        const extraLocations = country === 'ae' ? ['United Arab Emirates'] : country === 'in' ? ['India'] : [];
        const postedAt = job.releasedDate ? new Date(job.releasedDate) : null;
        if (!keepBoardPosting(report, since, { title: job.name, postedAt, location, isRemote, extraLocations }) || !postedAt) continue;
        // The list endpoint has no job text; read the posting itself for the description.
        const detail = await fetchJson<SrJob>(
          `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(entry.board)}/postings/${encodeURIComponent(id)}`,
          { fetchImpl: this.fetchImpl },
        ).catch(() => null);
        const sections = Object.values(detail?.jobAd?.sections ?? job.jobAd?.sections ?? {});
        const description = sections.map((section) => section?.text ?? '').filter(Boolean).join('\n');
        const url = detail?.postingUrl ?? detail?.applyUrl ?? `https://jobs.smartrecruiters.com/${entry.board}/${id}`;
        jobs.push(boardJob(entry, { externalId: id, title: job.name, location, isRemote, description, url, postedAt }));
      }
      return { fetched: all.length, jobs };
    }, options.roles);
  }

  private async listPostings(entry: CompanyBoardEntry): Promise<SrJob[]> {
    const all: SrJob[] = [];
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
      if (entry.query) params.set('q', entry.query);
      const data = await fetchJson<SrPage>(
        `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(entry.board)}/postings?${params.toString()}`,
        { fetchImpl: this.fetchImpl },
      );
      const content = data.content ?? [];
      all.push(...content);
      if (content.length < PAGE_SIZE || all.length >= (data.totalFound ?? 0)) break;
    }
    return all;
  }
}
