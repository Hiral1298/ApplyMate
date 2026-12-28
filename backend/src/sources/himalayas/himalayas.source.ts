import type { RoleFamily } from '../../jobs/role-families.js';
import { Injectable, Optional } from '@nestjs/common';
import { fetchJson } from '../http-fetch.js';
import type { FetchLike } from '../http-fetch.js';
import { emptyStats } from '../job-source.interface.js';
import type { JobSource, NormalizedJob, SourceStats } from '../job-source.interface.js';
import { detectLanguage } from '../../jobs/language.js';
import { normalizeDescriptionHtml } from '../html.js';

interface HimalayasJob {
  guid?: string;
  title?: string;
  companyName?: string;
  locationRestrictions?: unknown[];
  timezoneRestrictions?: unknown[];
  description?: string;
  applicationLink?: string;
  pubDate?: number;
  expiryDate?: number;
  minSalary?: number | null;
  maxSalary?: number | null;
  currency?: string | null;
  salaryPeriod?: string | null;
  categories?: unknown[];
}

interface HimalayasResponse { jobs?: HimalayasJob[]; totalCount?: number }

/**
 * Every search runs with country=India: Himalayas then returns jobs open to
 * India plus worldwide jobs (empty locationRestrictions).
 */
export const HIMALAYAS_SEARCHES = ['node.js', 'nestjs', 'typescript', 'backend developer', 'backend engineer', 'full stack', 'ai engineer'];

/** Extra searches per role family. `node-backend` uses HIMALAYAS_SEARCHES (or the list the source was built with). */
const SEARCHES_BY_FAMILY: Record<Exclude<RoleFamily, 'node-backend'>, string[]> = {
  backend: ['backend developer', 'backend engineer', 'python developer', 'java developer', 'golang'],
  'full-stack': ['full stack'],
  frontend: ['frontend developer', 'react developer'],
  mobile: ['mobile developer', 'ios developer', 'android developer'],
  'ai-ml': ['ai engineer', 'machine learning engineer'],
  devops: ['devops engineer', 'site reliability engineer'],
  data: ['data engineer'],
};

/** The searches for the families someone wants, without repeats (about 20 requests each). */
export function himalayasSearchesFor(roles: readonly RoleFamily[], nodeSearches: string[] = HIMALAYAS_SEARCHES): string[] {
  const searches = roles.flatMap((role) => (role === 'node-backend' ? nodeSearches : SEARCHES_BY_FAMILY[role]));
  return [...new Set(searches)];
}

/**
 * Himalayas' sort=recent is NOT date order: on 24 Dec 2026 "ai engineer"
 * still had recent jobs on page 41, after 7 pages with none. So every search
 * pages until the API returns an empty page (as its docs say), with a cap.
 */
export const HIMALAYAS_MAX_PAGES = 60;
/** Unkeyed API allowance is 60 requests a minute; stay under it. */
export const HIMALAYAS_PAGE_DELAY_MS = 1100;

export interface HimalayasSearchReport {
  search: string;
  country: 'India';
  pages: number;
  recent: number;
  worldwide: number;
  /** true when the page cap stopped the search before an empty page. */
  capped?: boolean;
  error?: string;
}

@Injectable()
export class HimalayasSource implements JobSource {
  readonly name = 'himalayas';

  constructor(
    @Optional() private readonly fetchImpl?: FetchLike,
    @Optional() private readonly roles: string[] = HIMALAYAS_SEARCHES,
    @Optional() private readonly pageDelayMs: number = HIMALAYAS_PAGE_DELAY_MS,
  ) {}

  lastStats: SourceStats = emptyStats();

  /** One refresh step per search: a search pages until empty (up to 60 pages, about a minute). */
  parts(roles: readonly RoleFamily[]): string[] {
    return roles.length ? himalayasSearchesFor(roles, this.roles) : this.roles;
  }

  async fetchJobs(since: Date, options: { roles?: readonly RoleFamily[]; part?: string } = {}): Promise<NormalizedJob[]> {
    const all = this.parts(options.roles ?? []);
    const searches = options.part !== undefined ? all.filter((search) => search === options.part) : all;
    const cutoff = new Date(Math.max(since.getTime(), Date.now() - 7 * 24 * 60 * 60 * 1000));
    const jobsByGuid = new Map<string, NormalizedJob>();

    const failures: string[] = [];
    this.lastSearchReport = [];
    this.lastStats = emptyStats();
    const seen = new Set<string>();
    let firstRequest = true;
    for (const role of searches) {
      const report: HimalayasSearchReport = { search: role, country: 'India', pages: 0, recent: 0, worldwide: 0 };
      this.lastSearchReport.push(report);
      for (let page = 1; page <= HIMALAYAS_MAX_PAGES; page += 1) {
        if (!firstRequest && this.pageDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.pageDelayMs));
        firstRequest = false;
        const params = new URLSearchParams({ q: role, country: 'India', sort: 'recent', page: String(page) });
        let data: HimalayasResponse;
        try {
          data = await fetchJson<HimalayasResponse>(
            `https://himalayas.app/jobs/api/search?${params.toString()}`,
            { fetchImpl: this.fetchImpl },
          );
        } catch (error) {
          // One failed search must not throw away the other roles' results.
          failures.push(`${role} page ${page}: ${error instanceof Error ? error.message : String(error)}`);
          report.error = failures[failures.length - 1];
          break;
        }
        const pageJobs = data.jobs ?? [];
        if (pageJobs.length === 0) break;
        report.pages = page;

        for (const job of pageJobs) {
          const postedAt = this.secondsToDate(job.pubDate);
          // Searches overlap: count each job once in the funnel.
          const firstSeen = !seen.has(job.guid ?? '');
          if (job.guid) seen.add(job.guid);
          if (firstSeen) this.lastStats.fetched += 1;
          if (firstSeen && !(postedAt && postedAt >= cutoff)) this.lastStats.tooOld += 1;
          if (postedAt && postedAt >= cutoff) {
            report.recent += 1;
            if ((job.locationRestrictions ?? []).length === 0) report.worldwide += 1;
            const mapped = this.mapJob(job, postedAt);
            if (mapped) jobsByGuid.set(mapped.externalId, mapped);
          }
        }

        // No date-based stop: an all-old page can be followed by recent jobs.
        if (page === HIMALAYAS_MAX_PAGES) report.capped = true;
      }
    }

    if (failures.length === searches.length && jobsByGuid.size === 0) throw new Error(failures.join('; '));
    this.lastFailures = failures;
    return [...jobsByGuid.values()];
  }

  lastFailures: string[] = [];
  lastSearchReport: HimalayasSearchReport[] = [];

  private secondsToDate(value: number | undefined): Date | null {
    if (value === undefined || !Number.isFinite(value)) return null;
    return new Date(value * 1000);
  }

  private mapJob(job: HimalayasJob, postedAt: Date): NormalizedJob | null {
    if (!job.guid || !job.title || !job.companyName) return null;

    const locationRestrictions = (job.locationRestrictions ?? []).filter((value): value is string => typeof value === 'string');
    const timezoneRestrictions = (job.timezoneRestrictions ?? []).filter((value): value is string => typeof value === 'string');
    const description = normalizeDescriptionHtml(job.description);
    const language = detectLanguage(`${job.title} ${description.replace(/<[^>]+>/g, ' ')}`);

    return {
      source: this.name,
      externalId: job.guid,
      kind: 'POST',
      title: job.title,
      company: job.companyName,
      location: null,
      locationRestrictions,
      timezoneRestrictions,
      isRemote: locationRestrictions.length === 0,
      description,
      applyUrl: job.applicationLink ?? job.guid,
      sourceUrl: job.guid,
      visaFilterMatched: false,
      salaryMin: job.minSalary ?? null,
      salaryMax: job.maxSalary ?? null,
      currency: job.currency ?? null,
      salaryPeriod: job.salaryPeriod ?? null,
      languageCode: language.languageCode,
      isEnglish: language.isEnglish,
      postedAt,
      expiresAt: this.secondsToDate(job.expiryDate),
      tags: (job.categories ?? []).filter((value): value is string => typeof value === 'string'),
    };
  }
}
