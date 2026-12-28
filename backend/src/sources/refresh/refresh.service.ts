import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { JobKind as PrismaJobKind } from '@prisma/client';
import { JobsRepository } from '../../jobs/jobs.repository.js';
import { ArbeitnowSource } from '../arbeitnow/arbeitnow.source.js';
import { HimalayasSource } from '../himalayas/himalayas.source.js';
import { GreenhouseSource } from '../company-boards/greenhouse.source.js';
import { LeverSource } from '../company-boards/lever.source.js';
import { AshbySource } from '../company-boards/ashby.source.js';
import { WorkableSource } from '../company-boards/workable.source.js';
import { SmartRecruitersSource } from '../company-boards/smartrecruiters.source.js';
import { emptyStats } from '../job-source.interface.js';
import type { JobSource, NormalizedJob, SourceStats } from '../job-source.interface.js';
import { checkOpenToIndia } from '../location-filter.js';
import type { RefreshProgress, RefreshResult, RefreshStep, SourceRefreshCounts } from './refresh.types.js';
import { MemoryRefreshRunStore, REFRESH_RUN_STORE, sourceOfPart, type RefreshRunStore, type RunRow } from './refresh-runs.store.js';
import { runMode, stepBudgetMs } from '../../common/run-mode.js';
import type { RoleFamily } from '../../jobs/role-families.js';
import type { CompanyFetchReport } from '../company-boards/company-board.config.js';
import type { HimalayasSearchReport } from '../himalayas/himalayas.source.js';
import { roleFamiliesOf } from '../../jobs/role-families.js';
import { DuplicatesService } from '../../jobs/duplicates.service.js';

/** Feed sources (Remotive, Remote OK, Jobicy, We Work Remotely, Hacker News), provided as one list. */
export const FEED_SOURCES = Symbol('FEED_SOURCES');

/** What one part (a source, or one Himalayas search) produced. Stored in refresh_parts.result. */
export interface PartResult {
  source: string;
  counts: SourceRefreshCounts;
  stats: SourceStats;
  companies?: CompanyFetchReport[];
  himalayasSearches?: HimalayasSearchReport[];
}

/** A new pass starts on its own at most this often (start-up, schedule, cron, open job list). */
const PASS_EVERY_MS = 6 * 60 * 60 * 1000;
/** A claimed part with no result after this is given up (its step was stopped, e.g. a Vercel timeout). */
const ABANDON_MS = 15 * 60 * 1000;
// A pass that only waits for the next step: Vercel Schedules call every 15
// minutes with up to 15 minutes of jitter, so allow 45 (D-046).
const IDLE_PASS_MS = 45 * 60 * 1000;

@Injectable()
export class RefreshService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RefreshService.name);
  private readonly sources: JobSource[];
  private refreshPromise: Promise<RefreshResult> | null = null;
  private interval: NodeJS.Timeout | null = null;
  private readonly jobsRepository: JobsRepository;
  private readonly store: RefreshRunStore;
  /** The clock (tests move it). */
  now: () => Date = () => new Date();
  /** Steps in one process run one at a time (sources keep per-fetch state such as lastStats). */
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    jobsRepository: JobsRepository,
    himalayas: HimalayasSource,
    arbeitnow: ArbeitnowSource,
    greenhouse: GreenhouseSource,
    lever: LeverSource,
    ashby: AshbySource,
    workable: WorkableSource,
    smartRecruiters: SmartRecruitersSource,
    @Optional() private readonly duplicates?: DuplicatesService,
    @Optional() @Inject(FEED_SOURCES) feedSources: JobSource[] = [],
    @Optional() @Inject(REFRESH_RUN_STORE) store?: RefreshRunStore,
  ) {
    this.jobsRepository = jobsRepository;
    this.sources = [himalayas, arbeitnow, ...(feedSources ?? []), greenhouse, lever, ashby, workable, smartRecruiters];
    this.store = store ?? new MemoryRefreshRunStore(() => this.now());
  }

  onModuleInit(): void {
    // Serverless (Vercel): nothing in the background; the cron and the job list ask for steps.
    if (runMode() === 'serverless') return;
    void this.refresh('start-up', { onlyIfDue: true });
    this.interval = setInterval(() => {
      void this.refresh('schedule', { onlyIfDue: true });
    }, PASS_EVERY_MS);
    this.interval.unref();
  }

  onModuleDestroy(): void {
    if (this.interval) clearInterval(this.interval);
  }

  /**
   * A whole pass in this request: starts one (or joins the open one) and runs
   * steps until it ends or the time budget is used. Locally the budget has no
   * end, so this is the old full refresh. `onlyIfDue`: start only when the
   * last pass began 6 hours ago or more.
   */
  refresh(trigger = 'user', options: { onlyIfDue?: boolean; budgetMs?: number } = {}): Promise<RefreshResult> {
    if (this.refreshPromise) return this.refreshPromise;
    this.refreshPromise = this.runPass(trigger, options.onlyIfDue ?? false, options.budgetMs ?? stepBudgetMs());
    void this.refreshPromise.finally(() => {
      this.refreshPromise = null;
    }).catch(() => undefined);
    return this.refreshPromise;
  }

  private async runPass(trigger: string, onlyIfDue: boolean, budgetMs: number): Promise<RefreshResult> {
    const started = Date.now();
    let duplicates: RefreshResult['duplicates'];
    let step = await this.step({ start: onlyIfDue ? 'if-due' : 'always', trigger });
    if (step.runId === null) return { sources: {}, funnel: {}, progress: progressOf(step) };
    const runId = step.runId;
    while (!step.finished && Date.now() - started < budgetMs) {
      if (step.ran === null) await new Promise((resolve) => setTimeout(resolve, 1000)); // another process holds the last part
      step = await this.step({ start: 'never', trigger });
      if (step.runId !== runId) break;
    }
    if (step.duplicates) duplicates = step.duplicates;
    const result = await this.resultOf(runId);
    if (duplicates) result.duplicates = duplicates;
    return result;
  }

  /**
   * One step: claims the next part of the open pass and runs it. `start`:
   * "always" begins a pass when none is open, "if-due" only when 6 hours
   * have passed, "never" only continues one.
   */
  step(options: { start?: 'always' | 'if-due' | 'never'; trigger?: string } = {}): Promise<RefreshStep> {
    const next = this.chain.then(() => this.runStep(options.start ?? 'if-due', options.trigger ?? 'user'));
    this.chain = next.catch(() => undefined);
    return next;
  }

  private async runStep(start: 'always' | 'if-due' | 'never', trigger: string): Promise<RefreshStep> {
    let run = await this.openRun();
    if (!run && start !== 'never') {
      const latest = await this.store.latest();
      const due = !latest || this.now().getTime() - latest.startedAt.getTime() >= PASS_EVERY_MS;
      if (start === 'always' || due) run = await this.createRun(trigger);
    }
    if (!run) {
      const latest = await this.store.latest();
      return { ...(await this.progress(latest)), ran: null, runMode: runMode() };
    }

    const part = await this.store.claim(run);
    if (part !== null) {
      const result = await this.runPart(part, run.roles as RoleFamily[]);
      await this.store.finishPart(run.id, part, result);
    }
    let duplicates: RefreshStep['duplicates'];
    if (await this.allPartsDone(run) && await this.store.finishRun(run.id)) {
      if (this.duplicates) duplicates = await this.duplicates.markDuplicates().catch((error: unknown) => {
        this.logger.error(`Duplicate check failed: ${this.errorMessage(error)}`);
        return { groups: 0, marked: 0 };
      });
      this.logger.log(`Refresh pass ${run.id} finished (${run.parts.length} parts, ${run.trigger})`);
    }
    const latest = await this.store.latest();
    return { ...(await this.progress(latest)), ran: part, runMode: runMode(), ...(duplicates ? { duplicates } : {}) };
  }

  /** Where the latest pass is, for GET /sources/refresh/status. */
  async status(): Promise<RefreshProgress & { runMode: 'server' | 'serverless' }> {
    await this.openRun(); // gives up a pass whose steps stopped
    return { ...(await this.progress(await this.store.latest())), runMode: runMode() };
  }

  /**
   * The open pass, or null. It is finished as it is after 15 minutes when a
   * step was cut off (a part claimed, never finished), or after 45 idle
   * minutes when it only waits for the next step.
   */
  private async openRun(): Promise<RunRow | null> {
    const run = await this.store.latest();
    if (!run || run.finishedAt) return null;
    const parts = await this.store.partsOf(run.id);
    const last = Math.max(run.startedAt.getTime(), ...parts.map((row) => (row.finishedAt ?? row.startedAt).getTime()));
    const stopped = parts.some((row) => row.finishedAt === null);
    if (this.now().getTime() - last >= (stopped ? ABANDON_MS : IDLE_PASS_MS)) {
      await this.store.finishRun(run.id);
      this.logger.warn(`Refresh pass ${run.id} stopped with ${parts.filter((row) => row.finishedAt).length} of ${run.parts.length} parts; a new one can start`);
      return null;
    }
    return run;
  }

  private async createRun(trigger: string): Promise<RunRow> {
    // Only the role families someone picked are searched and saved (D-041).
    const wanted = await this.jobsRepository.wantedRoleFamilies();
    const parts: string[] = [];
    for (const source of this.sources) {
      if (source.minIntervalMs) {
        const last = await this.store.lastFinished(source.name);
        if (last && this.now().getTime() - last.getTime() < source.minIntervalMs) continue; // e.g. Remotive: at most once in 6 hours
      }
      const pieces = source.parts?.(wanted);
      if (pieces?.length) parts.push(...pieces.map((piece) => `${source.name}#${piece}`));
      else parts.push(source.name);
    }
    return this.store.create(parts, [...wanted], trigger);
  }

  private async allPartsDone(run: RunRow): Promise<boolean> {
    const rows = await this.store.partsOf(run.id);
    if (rows.length < run.parts.length) return false;
    const now = this.now().getTime();
    return rows.every((row) => row.finishedAt !== null || now - row.startedAt.getTime() >= ABANDON_MS);
  }

  private async progress(run: RunRow | null): Promise<RefreshProgress> {
    if (!run) return { runId: null, done: 0, total: 0, finished: true, startedAt: null, finishedAt: null };
    const rows = await this.store.partsOf(run.id);
    return {
      runId: run.id,
      done: rows.filter((row) => row.finishedAt).length,
      total: run.parts.length,
      finished: run.finishedAt !== null,
      startedAt: run.startedAt.toISOString(),
      finishedAt: run.finishedAt?.toISOString() ?? null,
    };
  }

  /** The pass's parts added up into the old refresh result. */
  async resultOf(runId: string): Promise<RefreshResult> {
    const run = (await this.store.latest())?.id === runId ? await this.store.latest() : null;
    const sources: Record<string, SourceRefreshCounts> = {};
    const funnel: Record<string, SourceStats> = {};
    const companies: CompanyFetchReport[] = [];
    let himalayasSearches: HimalayasSearchReport[] | undefined;
    const rows = await this.store.partsOf(runId);
    const order = new Map((run?.parts ?? []).map((part, index) => [part, index]));
    rows.sort((a, b) => (order.get(a.part) ?? 0) - (order.get(b.part) ?? 0));
    for (const row of rows) {
      const result = row.result as PartResult | null;
      if (!result) continue;
      const counts = sources[result.source] ??= { new: 0, updated: 0, failed: 0 };
      counts.new += result.counts.new;
      counts.updated += result.counts.updated;
      counts.failed += result.counts.failed;
      if (result.counts.skippedRole) counts.skippedRole = (counts.skippedRole ?? 0) + result.counts.skippedRole;
      if (result.counts.errors?.length) (counts.errors ??= []).push(...result.counts.errors);
      const stats = funnel[result.source] ??= emptyStats();
      for (const key of Object.keys(stats) as Array<keyof SourceStats>) stats[key] += result.stats[key];
      if (result.companies) companies.push(...result.companies);
      if (result.himalayasSearches) (himalayasSearches ??= []).push(...result.himalayasSearches);
    }
    const value: RefreshResult = { sources, funnel };
    if (companies.length > 0) value.companies = companies;
    if (himalayasSearches) value.himalayasSearches = himalayasSearches;
    if (run) value.progress = await this.progress(run);
    return value;
  }

  /** Fetches one part and saves its jobs: the per-source work of the old refresh, unchanged. */
  private async runPart(part: string, wanted: readonly RoleFamily[]): Promise<PartResult> {
    const name = sourceOfPart(part);
    const piece = part.includes('#') ? part.slice(name.length + 1) : undefined;
    const counts: SourceRefreshCounts = { new: 0, updated: 0, failed: 0 };
    const stats = emptyStats();
    const result: PartResult = { source: name, counts, stats };
    const source = this.sources.find((item) => item.name === name);
    if (!source) {
      counts.failed += 1;
      counts.errors = [`Unknown source ${name}`];
      return result;
    }
    const since = new Date(this.now().getTime() - 7 * 24 * 60 * 60 * 1000);
    const companies: CompanyFetchReport[] = [];

    try {
      let jobs: NormalizedJob[] = [];
      try {
        jobs = await source.fetchJobs(since, piece === undefined ? { roles: wanted } : { roles: wanted, part: piece });
      } finally {
        const report = (source as { lastReport?: CompanyFetchReport[] }).lastReport;
        if (source.lastStats) {
          stats.fetched = source.lastStats.fetched;
          stats.tooOld = source.lastStats.tooOld;
          stats.skippedRole = source.lastStats.skippedRole;
          stats.skippedLocation = source.lastStats.skippedLocation;
        } else if (report) {
          // Company boards: one line per company, summed per hiring system.
          for (const item of report) {
            stats.fetched += item.fetched;
            stats.tooOld += item.tooOld ?? 0;
            stats.skippedRole += item.skippedRole ?? 0;
            stats.skippedLocation += item.skippedLocation ?? 0;
          }
        } else {
          stats.fetched = jobs.length;
        }
        if (report) {
          companies.push(...report);
          for (const item of report) {
            if (item.error) {
              counts.failed += 1;
              (counts.errors ??= []).push(`${item.company}: ${item.error}`);
            }
          }
        }
        const searches = (source as { lastSearchReport?: HimalayasSearchReport[] }).lastSearchReport;
        if (searches) result.himalayasSearches = [...searches];
        const failures = (source as { lastFailures?: string[] }).lastFailures;
        if (failures?.length) (counts.errors ??= []).push(...failures);
      }
      const seenThisRefresh = new Set<string>();

      for (const job of jobs) {
        try {
          const key = `${job.source}:${job.externalId}`;
          if (seenThisRefresh.has(key)) continue;
          seenThisRefresh.add(key);

          // Wanted roles only, for every source, before saving.
          if (!roleFamiliesOf(job.title, job.description, job.tags).some((family) => wanted.includes(family))) {
            counts.skippedRole = (counts.skippedRole ?? 0) + 1;
            stats.skippedRole += 1;
            continue;
          }

          // Remote boards list jobs from everywhere: keep India and remote-open-to-India.
          if (source.filterLocation && !checkOpenToIndia(job.location, job.locationRestrictions, job.isRemote).keep) {
            stats.skippedLocation += 1;
            continue;
          }

          const existing = await this.jobsRepository.findBySourceExternalId(job.source, job.externalId);
          await this.jobsRepository.upsert(this.toPrismaInput(job));

          if (existing) counts.updated += 1;
          else counts.new += 1;
          stats.saved += 1;
        } catch (error) {
          counts.failed += 1;
          this.logger.error(`Failed to upsert ${source.name}/${job.externalId}: ${this.errorMessage(error)}`);
        }
      }
    } catch (error) {
      // Company-board failures were already counted one per company above.
      const companyFailures = companies.some((item) => item.system === source.name && item.error);
      if (!companyFailures) {
        counts.failed += 1;
        (counts.errors ??= []).push(this.errorMessage(error));
      }
      this.logger.error(`Failed to refresh ${part}: ${this.errorMessage(error)}`);
    }
    if (companies.length > 0) result.companies = companies;
    return result;
  }

  private toPrismaInput(job: NormalizedJob) {
    return {
      source: job.source,
      externalId: job.externalId,
      kind: job.kind === 'DIRECT' ? PrismaJobKind.DIRECT : PrismaJobKind.POST,
      title: job.title,
      company: job.company,
      location: job.location,
      locationRestrictions: job.locationRestrictions,
      timezoneRestrictions: job.timezoneRestrictions,
      isRemote: job.isRemote,
      description: job.description,
      applyUrl: job.applyUrl,
      sourceUrl: job.sourceUrl,
      visaFilterMatched: job.visaFilterMatched,
      salaryMin: job.salaryMin,
      salaryMax: job.salaryMax,
      currency: job.currency,
      salaryPeriod: job.salaryPeriod,
      languageCode: job.languageCode,
      isEnglish: job.isEnglish,
      postedAt: job.postedAt,
      expiresAt: job.expiresAt,
    };
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}

function progressOf(step: RefreshStep): RefreshProgress {
  return { runId: step.runId, done: step.done, total: step.total, finished: step.finished, startedAt: step.startedAt, finishedAt: step.finishedAt };
}
