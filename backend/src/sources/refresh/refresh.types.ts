import type { HimalayasSearchReport } from '../himalayas/himalayas.source.js';
import type { CompanyFetchReport } from '../company-boards/company-board.config.js';
import type { SourceStats } from '../job-source.interface.js';

export interface SourceRefreshCounts {
  new: number;
  updated: number;
  failed: number;
  /** Jobs dropped before saving because they are not a target role. */
  skippedRole?: number;
  /** Fetch or upsert errors for this source, shown in the refresh result. */
  errors?: string[];
}

export interface RefreshResult {
  sources: Record<string, SourceRefreshCounts>;
  /** Per source: fetched, dropped at each filter (age, role, location) and saved. */
  funnel?: Record<string, SourceStats>;
  /** One line per configured company board: how many jobs were read and kept. */
  companies?: CompanyFetchReport[];
  /** One line per Himalayas search (all run with country=India). */
  himalayasSearches?: HimalayasSearchReport[];
  /** Cross-source duplicates marked after saving. */
  duplicates?: { groups: number; marked: number };
  /** The pass this result belongs to (D-043): parts done of all, and whether it ended. */
  progress?: RefreshProgress;
}

export interface RefreshProgress {
  runId: string | null;
  done: number;
  total: number;
  finished: boolean;
  startedAt: string | null;
  finishedAt: string | null;
}

/** One refresh step: the part it ran (null when there was nothing to claim) and where the pass is. */
export interface RefreshStep extends RefreshProgress {
  ran: string | null;
  /** "server" or "serverless": in serverless mode the browser keeps asking for steps. */
  runMode: 'server' | 'serverless';
  duplicates?: { groups: number; marked: number };
}
