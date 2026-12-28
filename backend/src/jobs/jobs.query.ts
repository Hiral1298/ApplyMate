import type { JobKind } from '@prisma/client';
import type { DateFilter } from './date-utils.js';

export interface JobsQuery {
  date?: DateFilter;
  role?: string;
  source?: string;
  kind?: JobKind;
  page?: number;
  limit?: number;
  showIneligible?: boolean;
  sort?: 'newest' | 'match';
  showNonEnglish?: boolean;
}
