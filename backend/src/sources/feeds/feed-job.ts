import { detectLanguage } from '../../jobs/language.js';
import { decodeHtmlEntities, normalizeDescriptionHtml } from '../html.js';
import { emptyStats } from '../job-source.interface.js';
import type { NormalizedJob, SourceStats } from '../job-source.interface.js';

/** Maps one feed job to the common format. Every job links back to its page on the source. */
export function feedJob(fields: {
  source: string;
  externalId: string;
  title: string;
  company: string;
  location: string | null;
  locationRestrictions?: string[];
  isRemote: boolean;
  description: string | null | undefined;
  /** The job's page on the source (Remotive, Remote OK, Jobicy, WWR and HN all ask for a link back). */
  sourceUrl: string;
  applyUrl?: string;
  postedAt: Date;
  salaryMin?: number | null;
  salaryMax?: number | null;
  currency?: string | null;
  salaryPeriod?: string | null;
  tags?: string[];
}): NormalizedJob {
  const description = normalizeDescriptionHtml(fields.description);
  const title = decodeHtmlEntities(fields.title).trim();
  const language = detectLanguage(`${title} ${description.replace(/<[^>]+>/g, ' ')}`);
  const positive = (value: number | null | undefined) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);
  const salaryMin = positive(fields.salaryMin);
  const salaryMax = positive(fields.salaryMax);
  return {
    source: fields.source,
    externalId: fields.externalId,
    kind: 'POST',
    title,
    company: decodeHtmlEntities(fields.company).trim(),
    location: fields.location?.trim() || null,
    locationRestrictions: fields.locationRestrictions ?? [],
    timezoneRestrictions: [],
    isRemote: fields.isRemote,
    description,
    applyUrl: fields.applyUrl || fields.sourceUrl,
    sourceUrl: fields.sourceUrl,
    visaFilterMatched: false,
    salaryMin,
    salaryMax,
    currency: salaryMin != null || salaryMax != null ? fields.currency ?? null : null,
    salaryPeriod: salaryMin != null || salaryMax != null ? fields.salaryPeriod ?? null : null,
    languageCode: language.languageCode,
    isEnglish: language.isEnglish,
    postedAt: fields.postedAt,
    expiresAt: null,
    tags: fields.tags ?? [],
  };
}

/** "Last 7 days" ends at `now` (a fixed clock in tests, so saved fixtures stay valid). */
export function sevenDayCutoff(since: Date, now: Date = new Date()): Date {
  return new Date(Math.max(since.getTime(), now.getTime() - 7 * 24 * 60 * 60 * 1000));
}

/**
 * Keeps the last response for `minIntervalMs`, so pressing Refresh again
 * does not call an API more often than its owner asks (Remotive: at most
 * 4 times a day; Jobicy: once an hour; WWR feed TTL 60 minutes).
 */
export class MinIntervalCache<T> {
  private value: T | null = null;
  private fetchedAt = 0;

  constructor(private readonly minIntervalMs: number, private readonly now: () => number = Date.now) {}

  async get(load: () => Promise<T>): Promise<{ value: T; cached: boolean }> {
    if (this.value !== null && this.now() - this.fetchedAt < this.minIntervalMs) return { value: this.value, cached: true };
    const value = await load();
    this.value = value;
    this.fetchedAt = this.now();
    return { value, cached: false };
  }
}

/** Counts fetched and too-old jobs while mapping; refresh adds the rest. */
export function countAge<T>(items: T[], dateOf: (item: T) => Date | null, cutoff: Date): { recent: Array<{ item: T; postedAt: Date }>; stats: SourceStats } {
  const stats = emptyStats();
  const recent: Array<{ item: T; postedAt: Date }> = [];
  for (const item of items) {
    stats.fetched += 1;
    const postedAt = dateOf(item);
    if (!postedAt || Number.isNaN(postedAt.getTime()) || postedAt < cutoff) {
      stats.tooOld += 1;
      continue;
    }
    recent.push({ item, postedAt });
  }
  return { recent, stats };
}
