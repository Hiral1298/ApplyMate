import type { RoleFamily } from '../jobs/role-families.js';

export type JobKind = 'DIRECT' | 'POST';

export interface NormalizedJob {
  source: string;
  externalId: string;
  kind: JobKind;
  title: string;
  company: string;
  location: string | null;
  locationRestrictions: string[];
  timezoneRestrictions: string[];
  isRemote: boolean;
  description: string;
  applyUrl: string;
  sourceUrl: string;
  visaFilterMatched: boolean;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string | null;
  salaryPeriod: string | null;
  languageCode: string | null;
  isEnglish: boolean;
  postedAt: Date;
  expiresAt: Date | null;
  /** Source tags or categories (e.g. "nodejs", "Backend-Engineer"); used by the role filter, not stored. */
  tags?: string[];
}

/** How many jobs a source read and where they were dropped (one refresh). */
export interface SourceStats {
  /** Jobs read from the API, before any filter. */
  fetched: number;
  /** Older than 7 days. */
  tooOld: number;
  /** Not a target role (title, description and tags). */
  skippedRole: number;
  /** Not in India and not remote-open-to-India. */
  skippedLocation: number;
  /** Saved (new or updated). */
  saved: number;
}

export function emptyStats(): SourceStats {
  return { fetched: 0, tooOld: 0, skippedRole: 0, skippedLocation: 0, saved: 0 };
}

export interface JobSource {
  name: string;
  /**
   * `roles`: the role families anyone wants (D-041). Only sources that search by role use it.
   * `part`: one of `parts(roles)`, when a refresh step runs only that piece (D-043).
   */
  fetchJobs(since: Date, options?: { roles?: readonly RoleFamily[]; part?: string }): Promise<NormalizedJob[]>;
  /** Pieces a refresh step may run one at a time (Himalayas: one search each). None = the whole source is one step. */
  parts?(roles: readonly RoleFamily[]): string[];
  /** The least time between two fetches the source allows (Remotive: 6 hours). A refresh pass skips it until then. */
  minIntervalMs?: number;
  /** Counts from the last fetch; refresh adds the role, location and saved counts. */
  lastStats?: SourceStats;
  /**
   * true = refresh drops jobs that are not in India and not remote-open-to-India.
   * Himalayas (searched with country=India) and Arbeitnow (visa hint) leave it off.
   */
  filterLocation?: boolean;
}
