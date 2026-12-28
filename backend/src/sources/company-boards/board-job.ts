import { detectLanguage } from '../../jobs/language.js';
import { normalizeDescriptionHtml } from '../html.js';
import type { NormalizedJob } from '../job-source.interface.js';
import type { CompanyBoardEntry } from './company-board.config.js';

export function boardJob(entry: CompanyBoardEntry, fields: {
  externalId: string;
  title: string;
  location: string | null;
  isRemote: boolean;
  description: string | null | undefined;
  url: string;
  postedAt: Date;
}): NormalizedJob {
  const description = normalizeDescriptionHtml(fields.description);
  const language = detectLanguage(`${fields.title} ${description.replace(/<[^>]+>/g, ' ')}`);
  return {
    source: `${entry.system}:${entry.board}`,
    externalId: fields.externalId,
    kind: 'DIRECT',
    title: fields.title.trim(),
    company: entry.name,
    location: fields.location,
    locationRestrictions: fields.location ? [fields.location] : [],
    timezoneRestrictions: [],
    isRemote: fields.isRemote,
    description,
    applyUrl: fields.url,
    sourceUrl: fields.url,
    visaFilterMatched: false,
    salaryMin: null,
    salaryMax: null,
    currency: null,
    salaryPeriod: null,
    languageCode: language.languageCode,
    isEnglish: language.isEnglish,
    postedAt: fields.postedAt,
    expiresAt: null,
  };
}
