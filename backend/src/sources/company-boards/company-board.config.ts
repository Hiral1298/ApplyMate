import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { NormalizedJob } from '../job-source.interface.js';
import { roleFamiliesOf, type RoleFamily } from '../../jobs/role-families.js';

export type BoardSystem = 'greenhouse' | 'lever' | 'ashby' | 'workable' | 'smartrecruiters';

export interface CompanyBoardEntry {
  /** Display name stored as the job's company. */
  name: string;
  system: BoardSystem;
  /** Board id on the hiring system (case-sensitive on SmartRecruiters). */
  board: string;
  /** Optional search text, e.g. Talabat posts on the Delivery Hero account. */
  query?: string;
  /** Optional brand filter: keep only postings whose brand field matches. */
  brand?: string;
  /** false = kept in the list for the record but not fetched. */
  enabled?: boolean;
  note?: string;
}

export interface CompanyFetchReport {
  company: string;
  system: BoardSystem;
  board: string;
  fetched: number;
  /** Older than 7 days (or no date). */
  tooOld?: number;
  /** Not a target role (title, then title + description). */
  skippedRole?: number;
  /** Not UAE, not India and not remote-open-to-India. */
  skippedLocation?: number;
  /** Shared accounts only (Delivery Hero): postings of another brand. */
  otherBrand?: number;
  kept: number;
  error?: string;
}

/**
 * Finds company-boards.json next to the compiled file (dist) or in src,
 * independent of the working directory the server was started from.
 */
export function companyBoardsPath(): string {
  const candidates = [
    join(import.meta.dirname, 'company-boards.json'),
    resolve(import.meta.dirname, '..', '..', '..', 'src', 'sources', 'company-boards', 'company-boards.json'),
    resolve(import.meta.dirname, '..', '..', '..', '..', 'src', 'sources', 'company-boards', 'company-boards.json'),
  ];
  const found = candidates.find((path) => existsSync(path));
  if (!found) throw new Error('company-boards.json was not found');
  return found;
}

export function loadCompanyBoards(system: BoardSystem, path = companyBoardsPath()): CompanyBoardEntry[] {
  const config = JSON.parse(readFileSync(path, 'utf8')) as Record<string, CompanyBoardEntry>;
  return Object.values(config).filter((entry) => entry.system === system && entry.enabled !== false);
}

/**
 * Runs one fetch per company. A failing company is reported and skipped;
 * it no longer stops the other companies on the same hiring system.
 */
export async function fetchPerCompany(
  entries: CompanyBoardEntry[],
  reports: CompanyFetchReport[],
  fetchOne: (entry: CompanyBoardEntry, report: CompanyFetchReport) => Promise<{ fetched: number; jobs: NormalizedJob[] }>,
  /** The role families to keep (D-041); the original ApplyMate roles when not given. */
  roles: readonly RoleFamily[] = ['node-backend'],
): Promise<NormalizedJob[]> {
  const result: NormalizedJob[] = [];
  for (const entry of entries) {
    const report: CompanyFetchReport = { company: entry.name, system: entry.system, board: entry.board, fetched: 0, tooOld: 0, skippedRole: 0, skippedLocation: 0, kept: 0 };
    reports.push(report);
    try {
      const { fetched, jobs: read } = await fetchOne(entry, report);
      // Full role check now that the description is known.
      const jobs = read.filter((job) => roleFamiliesOf(job.title, job.description, job.tags).some((family) => roles.includes(family)));
      report.skippedRole = (report.skippedRole ?? 0) + read.length - jobs.length;
      report.fetched = fetched;
      report.kept = jobs.length;
      result.push(...jobs);
    } catch (error) {
      report.error = error instanceof Error ? error.message : String(error);
    }
  }
  if (entries.length > 0 && reports.every((report) => report.error)) {
    throw new Error(reports.map((report) => `${report.company}: ${report.error}`).join('; '));
  }
  return result;
}
