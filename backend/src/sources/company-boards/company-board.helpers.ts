import { mayBeSoftwareRole } from '../../jobs/role-families.js';
import { checkOpenToIndia } from '../location-filter.js';
import type { CompanyFetchReport } from './company-board.config.js';

export function isUaeLocation(location: string | null, restrictions: string[] = []): boolean {
  const text = `${location ?? ''} ${restrictions.join(' ')}`.toLowerCase();
  return /\b(dubai|abu dhabi|united arab emirates|\buae\b)/i.test(text);
}

export function isIndiaRemote(location: string | null, restrictions: string[], isRemote: boolean): boolean {
  const text = `${location ?? ''} ${restrictions.join(' ')}`.toLowerCase();
  return isRemote && (/india|worldwide|world wide|anywhere/i.test(text) || restrictions.length === 0);
}

/**
 * Title check used while reading a board, before the description is known.
 * Passes titles that already match, or that can match once the description
 * is read (full-stack, AI, generic software engineer). The full filter
 * (title + description) runs again in RefreshService before saving.
 */
export function isTargetRole(title: string): boolean {
  // Any software role: the refresh keeps only the families someone wants (D-041).
  return mayBeSoftwareRole(title);
}

export function unixOrIsoDate(value: number | string | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return new Date(value * 1000);
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Company boards keep UAE jobs (UAE companies), jobs in India, and remote
 * jobs open to India. "Remote - US" or "Remote, Europe" are dropped.
 * `extraLocations` are a posting's other offices (Lever allLocations,
 * Ashby secondaryLocations, Workable locations).
 */
export function isWantedBoardLocation(location: string | null, isRemote = false, extraLocations: string[] = []): boolean {
  if (isUaeLocation(location, extraLocations)) return true;
  return checkOpenToIndia(location, extraLocations, isRemote).keep;
}

/**
 * The checks every board runs on a posting, in funnel order: age, role
 * (title only; the description is checked again later), then location.
 * Each drop is counted on the company's report.
 */
export function keepBoardPosting(report: CompanyFetchReport, since: Date, posting: {
  title: string;
  postedAt: Date | null;
  location: string | null;
  isRemote: boolean;
  extraLocations?: string[];
}): boolean {
  if (!posting.postedAt || Number.isNaN(posting.postedAt.getTime()) || posting.postedAt < since) {
    report.tooOld = (report.tooOld ?? 0) + 1;
    return false;
  }
  if (!isTargetRole(posting.title)) {
    report.skippedRole = (report.skippedRole ?? 0) + 1;
    return false;
  }
  if (!isWantedBoardLocation(posting.location, posting.isRemote, posting.extraLocations)) {
    report.skippedLocation = (report.skippedLocation ?? 0) + 1;
    return false;
  }
  return true;
}
