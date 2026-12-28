'use client';

import Link from 'next/link';
import { ArrowRight, ArrowUpRight, CircleCheck, MapPin, RefreshCw, ShieldCheck, Target, TrendingUp } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from './components/app-shell';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useApplyPrompt } from './lib/apply-prompt';
import { STATUS_LABELS, fetchStats, type ApplicationStatus } from './lib/applications';
import { migrateOldKeys, useLocalValue } from './lib/local-store';
import { sourceLabel } from './lib/sources';
import { apiFetch } from './lib/api';

interface Job {
  id: string;
  title: string;
  company: string;
  location: string | null;
  locationRestrictions: string[];
  isRemote: boolean;
  source: string;
  sourceUrl: string;
  applyUrl: string;
  postedAt: string;
  matchScore?: number | null;
  eligibilityLabel?: string;
  trustLabel?: string;
  trustReasons?: string[];
  salaryMin?: number | null;
  salaryMax?: number | null;
  currency?: string | null;
  applicationStatus?: ApplicationStatus | null;
}

interface JobsResponse { data: Job[]; meta: { page: number; limit: number; total: number } }

function formatUaeSalary(job: Job): string | null {
  if (!job.salaryMin && !job.salaryMax) return null;
  const currency = (job.currency ?? 'AED').toUpperCase();
  const toAed = (value: number) => {
    if (currency === 'AED') return value;
    if (currency === 'USD') return value * 3.67;
    if (currency === 'EUR') return value * 4.0;
    if (currency === 'GBP') return value * 4.7;
    if (currency === 'INR') return value / 22.5;
    return value;
  };
  const min = job.salaryMin ? toAed(job.salaryMin) : null;
  const max = job.salaryMax ? toAed(job.salaryMax) : null;
  const aed = min && max
    ? `AED ${Math.round(min).toLocaleString()}–${Math.round(max).toLocaleString()}`
    : min ? `AED ${Math.round(min).toLocaleString()}+`
    : max ? `Up to AED ${Math.round(max).toLocaleString()}` : null;
  if (!aed) return null;
  const inrMin = min ? Math.round(min * 22.5).toLocaleString() : null;
  const inrMax = max ? Math.round(max * 22.5).toLocaleString() : null;
  const inr = inrMin && inrMax ? `≈ INR ${inrMin}–${inrMax}` : inrMin ? `≈ INR ${inrMin}+` : inrMax ? `≈ up to INR ${inrMax}` : '';
  return `${aed} · ${inr} · Tax-free UAE salary`;
}

const DATE_LABELS: Record<string, string> = { today: 'today', '3d': 'in the last 3 days', '7d': 'in the last 7 days' };

interface AiStatus {
  ollama?: string;
  running?: boolean;
  queued?: number;
  completed?: number;
  failed?: number;
  current?: string | null;
  lastError?: string | null;
  /** Serverless: scoring runs as steps this page asks for. */
  steps?: boolean;
  /** AI chat calls used today and the daily limit (0 = none), D-042. */
  aiCallsToday?: number;
  aiDailyLimit?: number;
}

interface LoadResult { key: string; jobs: Job[]; total: number; usedDate: string; error: string }

/** One refresh step's answer (D-043). */
interface RefreshStep { ran: string | null; done: number; total: number; finished: boolean; runMode: 'server' | 'serverless' }
type RefreshSummary = { sources: Record<string, { new: number; updated: number; failed: number; errors?: string[] }> };

function summarize(value: RefreshSummary): string {
  const totals = Object.values(value.sources).reduce((sum, item) => ({ new: sum.new + item.new, updated: sum.updated + item.updated }), { new: 0, updated: 0 });
  const failures = Object.entries(value.sources).flatMap(([name, item]) => (item.errors ?? []).map((message) => `${name}: ${message}`));
  return `${totals.new} new, ${totals.updated} updated.${failures.length ? ` Problems: ${failures.join(' · ')}` : ''}`;
}

/**
 * Serverless (Vercel): asks for refresh steps until the pass ends, one part
 * per request. `start`: "always" after pressing Refresh, "if-due" when the
 * page opens (only when the last pass is 6 hours old). Stops when the page
 * is left; the pass waits for the next visitor or the Vercel schedule (D-046).
 */
async function runRefreshSteps(start: 'always' | 'if-due', signal: AbortSignal, onProgress: (step: RefreshStep) => void): Promise<RefreshStep | null> {
  let mode: 'always' | 'if-due' | 'never' = start;
  let last: RefreshStep | null = null;
  while (!signal.aborted) {
    const response = await apiFetch(`/sources/refresh/step?start=${mode}`, { method: 'POST', signal });
    if (!response.ok) throw new Error(`Refresh step returned ${response.status}`);
    const step = await response.json() as RefreshStep;
    if (step.ran === null && step.finished) return last ?? step; // nothing to do
    last = step;
    onProgress(step);
    if (step.finished) return step;
    mode = 'never';
    // Another visitor holds the last part: wait a little before asking again.
    if (step.ran === null) await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  return last;
}

/** The job list never waits forever: after this, show an error with Retry. */
const JOBS_TIMEOUT_MS = 15_000;


async function fetchJobs(filters: { date: string; role: string; source: string; sort: string; showIneligible: boolean; showNonEnglish: boolean }, cancel?: AbortSignal): Promise<Omit<LoadResult, 'key'>> {
  // Stops after JOBS_TIMEOUT_MS, or at once when the filters change or the page is left.
  const signal = cancel ? AbortSignal.any([cancel, AbortSignal.timeout(JOBS_TIMEOUT_MS)]) : AbortSignal.timeout(JOBS_TIMEOUT_MS);
  const build = (date: string) => {
    const query = new URLSearchParams({ date, page: '1', limit: '50', sort: filters.sort, showIneligible: String(filters.showIneligible), showNonEnglish: String(filters.showNonEnglish) });
    if (filters.role) query.set('role', filters.role);
    if (filters.source) query.set('source', filters.source);
    return `/jobs?${query.toString()}`;
  };
  try {
    let response = await apiFetch(build(filters.date), { cache: 'no-store', signal });
    if (!response.ok) {
      // With the /api proxy a stopped backend is a 5xx with no JSON body, not a network error.
      const json = (response.headers.get('content-type') ?? '').includes('json');
      throw new Error(!json && response.status >= 500 ? 'The backend is not reachable. Start it, then retry.' : `Backend returned ${response.status}`);
    }
    let payload: JobsResponse = await response.json();
    let usedDate = filters.date;
    // Nothing posted yet today: show the last 3 days and say so.
    if (filters.date === 'today' && payload.data.length === 0) {
      response = await apiFetch(build('3d'), { cache: 'no-store', signal });
      if (response.ok) { payload = await response.json(); usedDate = '3d'; }
    }
    return { jobs: payload.data, total: payload.meta.total, usedDate, error: '' };
  } catch (caught) {
    const name = caught instanceof Error ? caught.name : '';
    const error = name === 'TimeoutError' || name === 'AbortError'
      ? `The backend did not answer within ${JOBS_TIMEOUT_MS / 1000} seconds. Check that it is running, then retry.`
      : caught instanceof TypeError
        ? 'The ApplyMate server is not reachable. Start it, then retry.'
        : caught instanceof Error ? caught.message : 'Could not load jobs';
    return { jobs: [], total: 0, usedDate: filters.date, error };
  }
}

function describeAi(status: AiStatus | null): string {
  if (!status) return 'Checking local AI…';
  if (status.running) {
    const done = (status.completed ?? 0) + (status.failed ?? 0);
    return `Scoring ${status.current ?? 'a job'} · ${status.queued ?? 0} waiting · ${done} done${status.failed ? ` (${status.failed} failed)` : ''}`;
  }
  const lastError = status.lastError && status.failed ? ` Last error: ${status.lastError}` : '';
  const limit = status.aiDailyLimit ? ` AI requests today: ${status.aiCallsToday ?? 0} of ${status.aiDailyLimit}.` : '';
  return `${status.ollama ?? 'Local AI status unavailable'}${limit}${lastError}`;
}

function JobsPageContent() {
  const router = useRouter();
  const params = useSearchParams();
  const date = params.get('date') ?? 'today';
  const role = params.get('role') ?? '';
  const source = params.get('source') ?? '';
  const sort: 'newest' | 'match' = params.get('sort') === 'match' ? 'match' : 'newest';
  const [showIneligible, setShowIneligible] = useState(false);
  const [showNonEnglish, setShowNonEnglish] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [result, setResult] = useState<LoadResult | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNote, setRefreshNote] = useState('');
  const [refreshProgress, setRefreshProgress] = useState<{ done: number; total: number } | null>(null);
  const refreshLoop = useRef<AbortController | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [aiNote, setAiNote] = useState('');
  const aiWasRunning = useRef(false);
  /** Checks the AI status now instead of at the next timer (set by the polling effect). */
  const pollNow = useRef<() => void>(() => undefined);
  const [lastRefreshed, setLastRefreshed] = useLocalValue('applymate-last-refreshed', '');
  const [appliedThisWeek, setAppliedThisWeek] = useState<number | null>(null);
  const loadStats = useCallback(() => { void fetchStats().then((stats) => setAppliedThisWeek(stats?.appliedThisWeek ?? null)); }, []);
  const { startApply, dialog } = useApplyPrompt(() => { loadStats(); setReloadToken((token) => token + 1); });

  const queryKey = JSON.stringify({ date, role, source, sort, showIneligible, showNonEnglish, reloadToken });
  // A refresh takes several minutes: keep showing the saved jobs meanwhile.
  const loading = result?.key !== queryKey;
  const jobs = result?.key === queryKey ? result.jobs : [];
  const error = result?.key === queryKey ? result.error : '';
  const usedDate = result?.key === queryKey ? result.usedDate : date;

  useEffect(() => {
    migrateOldKeys(window.localStorage);
    loadStats();
  }, [loadStats]);

  /** After the last step: the pass's totals, then a fresh list. */
  const finishRefresh = useCallback(async () => {
    const response = await apiFetch('/sources/refresh/result', { cache: 'no-store' });
    if (response.ok) setRefreshNote(summarize(await response.json() as RefreshSummary));
    setLastRefreshed(new Date().toISOString());
    setReloadToken((token) => token + 1);
  }, [setLastRefreshed, setRefreshNote, setReloadToken]);

  // Serverless: no background work on the server, so an open job list keeps
  // the job refresh going (it starts one only when the last is 6 hours old).
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      const response = await apiFetch('/sources/refresh/status', { cache: 'no-store', signal: controller.signal }).catch(() => null);
      if (!response?.ok) return;
      const status = await response.json() as RefreshStep;
      if (status.runMode !== 'serverless' || controller.signal.aborted || refreshLoop.current) return;
      refreshLoop.current = controller;
      try {
        const last = await runRefreshSteps('if-due', controller.signal, (step) => { setRefreshing(true); setRefreshProgress({ done: step.done, total: step.total }); });
        if (last && last.ran !== null && !controller.signal.aborted) await finishRefresh();
      } catch { /* the next visit tries again */ } finally {
        if (refreshLoop.current === controller) refreshLoop.current = null;
        if (!controller.signal.aborted) { setRefreshing(false); setRefreshProgress(null); }
      }
    })();
    return () => controller.abort();
  }, [finishRefresh]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchJobs({ date, role, source, sort, showIneligible, showNonEnglish }, controller.signal).then((loaded) => {
      if (!controller.signal.aborted) setResult({ ...loaded, key: queryKey });
    });
    return () => controller.abort();
  }, [queryKey, date, role, source, sort, showIneligible, showNonEnglish]);

  // Poll local AI progress; faster while a scoring run is going.
  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    let again = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      inFlight = true;
      let next: AiStatus | null = null;
      try {
        const response = await apiFetch(`/ai/status`, { cache: 'no-store' });
        next = response.ok ? await response.json() : { ollama: `AI status returned ${response.status}` };
        // Serverless "Score top 20": this page asks for each job in turn (D-043).
        if (next?.steps && next.running) {
          const step = await apiFetch(`/jobs/score-step`, { method: 'POST' });
          if (step.ok) next = { ...next, ...(await step.json() as AiStatus) };
        }
      } catch {
        next = { ollama: 'Backend is not reachable, so local AI status is unknown.' };
      }
      if (cancelled) return;
      // A scoring run just finished: reload so the new scores appear.
      if (aiWasRunning.current && !next?.running) setReloadToken((token) => token + 1);
      aiWasRunning.current = Boolean(next?.running);
      setAiStatus(next);
      inFlight = false;
      if (again) { again = false; void poll(); return; }
      timer = setTimeout(() => void poll(), next?.running ? (next.steps ? 200 : 3000) : 15000);
    };
    // One check at a time: a check asked for during another runs right after it.
    pollNow.current = () => {
      if (inFlight) { again = true; return; }
      if (timer) clearTimeout(timer);
      void poll();
    };
    void poll();
    return () => { cancelled = true; if (timer) clearTimeout(timer); pollNow.current = () => undefined; };
  }, []);

  function updateFilter(name: 'date' | 'role' | 'source' | 'sort', value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(name, value); else next.delete(name);
    router.replace(`/?${next.toString()}`);
  }

  async function refreshJobs() {
    setRefreshing(true); setRefreshNote('');
    try {
      const status = await apiFetch('/sources/refresh/status', { cache: 'no-store' }).then((response) => (response.ok ? response.json() as Promise<RefreshStep> : null)).catch(() => null);
      if (status?.runMode === 'serverless') {
        // One part per request (Vercel stops a request at 300 s).
        refreshLoop.current?.abort();
        const controller = new AbortController();
        refreshLoop.current = controller;
        try {
          await runRefreshSteps('always', controller.signal, (step) => setRefreshProgress({ done: step.done, total: step.total }));
          if (!controller.signal.aborted) await finishRefresh();
        } finally {
          if (refreshLoop.current === controller) refreshLoop.current = null;
        }
        return;
      }
      const response = await apiFetch(`/sources/refresh`, { method: 'POST' });
      if (!response.ok) throw new Error(`Refresh returned ${response.status}`);
      setRefreshNote(summarize(await response.json() as RefreshSummary));
      setLastRefreshed(new Date().toISOString());
    } catch (caught) {
      setRefreshNote(caught instanceof Error ? caught.message : 'Refresh failed');
    } finally {
      setRefreshing(false);
      setRefreshProgress(null);
      setReloadToken((token) => token + 1);
    }
  }

  async function scoreTop20() {
    setAiNote('Queueing the top 20 jobs for local AI…');
    try {
      const response = await apiFetch(`/jobs/score-top20`, { method: 'POST' });
      if (!response.ok) throw new Error(`Score queue returned ${response.status}`);
      const value = await response.json() as { queued: number; skippedAlreadyQueued?: number };
      setAiNote(`Queued ${value.queued} jobs${value.skippedAlreadyQueued ? ` (${value.skippedAlreadyQueued} already waiting)` : ''}; local Ollama scores one at a time.`);
      aiWasRunning.current = true;
      setAiStatus((previous) => ({ ...previous, running: true }));
      pollNow.current();
    } catch (caught) { setAiNote(caught instanceof Error ? caught.message : 'Could not start local AI scoring'); }
  }

  const strongMatches = jobs.filter((job) => (job.matchScore ?? 0) >= 75).length;
  const jobsLabel = `Jobs ${DATE_LABELS[usedDate] ?? usedDate}`;

  return (
    <AppShell active={sort === 'match' ? 'matches' : 'discover'}>
          <header className="topbar">
            <div>
              <p className="eyebrow">JOB BOARD · INDIA & WORLDWIDE</p>
              <h1>Find work worth <em>opening.</em></h1>
              {lastRefreshed && <p className="refreshed">Updated {new Date(lastRefreshed).toLocaleString()}</p>}
              {refreshing && <p className="refreshed refreshing" role="status"><span className="spinner small" /> Refreshing all sources{refreshProgress ? ` (${refreshProgress.done} of ${refreshProgress.total})` : ''}. This takes several minutes; the saved jobs below stay usable and the list updates when it is done.</p>}
              {!refreshing && refreshNote && <p className="refreshed" role="status">{refreshNote}</p>}
            </div>
            <button type="button" className="refresh-button" onClick={refreshJobs} disabled={refreshing}>
              <RefreshCw size={17} strokeWidth={2.4} aria-hidden="true" className={refreshing ? 'spin' : undefined} /> {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          </header>

          <section className="metrics" aria-label="Dashboard summary">
            <article><span className="metric-icon coral"><TrendingUp size={22} aria-hidden="true" /></span><div><strong>{result?.key === queryKey ? result.total : '–'}</strong><p>{jobsLabel}</p></div></article>
            <article><span className="metric-icon blue"><Target size={22} aria-hidden="true" /></span><div><strong>{strongMatches}</strong><p>Strong matches</p></div></article>
            <article><span className="metric-icon green"><CircleCheck size={22} aria-hidden="true" /></span><div><strong>{appliedThisWeek ?? '–'}</strong><p>Applied this week</p></div></article>
          </section>

          <section className="filters" aria-label="Job filters">
            <label>When
              <select value={date} onChange={(event) => updateFilter('date', event.target.value)}>
                <option value="today">Today</option><option value="3d">Last 3 days</option><option value="7d">Last 7 days</option>
              </select>
            </label>
            <label>Role
              <input value={role} onChange={(event) => updateFilter('role', event.target.value)} placeholder="Backend, NestJS…" />
            </label>
            <label>Source
              <select value={source} onChange={(event) => updateFilter('source', event.target.value)}>
                <option value="">All sources</option><option value="himalayas">Himalayas</option><option value="arbeitnow">Arbeitnow</option>
                <option value="remotive">Remotive</option><option value="remoteok">Remote OK</option><option value="jobicy">Jobicy</option>
                <option value="weworkremotely">We Work Remotely</option><option value="hackernews">Hacker News (Who is hiring)</option>
                <option value="manual">Added by hand</option>
                <option value="greenhouse">Greenhouse boards</option><option value="smartrecruiters">SmartRecruiters boards</option>
                <option value="workable">Workable boards</option><option value="lever">Lever boards</option><option value="ashby">Ashby boards</option>
              </select>
            </label>
          </section>

          <section className="ai-toolbar" aria-label="Matching and language controls">
            <label>Sort
              <select value={sort} onChange={(event) => updateFilter('sort', event.target.value === 'match' ? 'match' : '')}>
                <option value="newest">Newest</option>
                <option value="match">Match score</option>
              </select>
            </label>
            <label className="toggle-label"><input type="checkbox" checked={showIneligible} onChange={(event) => setShowIneligible(event.target.checked)} /> Show not eligible</label>
            <label className="toggle-label"><input type="checkbox" checked={showNonEnglish} onChange={(event) => setShowNonEnglish(event.target.checked)} /> Show non-English</label>
            <button type="button" className="score-button" onClick={scoreTop20}>Score top 20</button>
            <p className="ai-status" role="status">{aiNote ? `${aiNote} ` : ''}{describeAi(aiStatus)}</p>
          </section>

          {!loading && !error && usedDate !== date && <div className="state-card"><strong>No jobs posted today yet.</strong><p>Showing jobs from the last 3 days instead.</p></div>}
          {loading && (
            <div className="state-card" role="status">
              <span className="spinner" /> Finding jobs…
              {/* Pure CSS: shows after 20 s even when this tab's JavaScript is not running (e.g. the dev server was restarted). With JavaScript the 15 s limit shows an error first. */}
              <p className="stale-hint">Still loading? Reload the page (⌘R). If it keeps happening, check that the backend is running on port 3004.</p>
            </div>
          )}
          {error && <div className="state-card error" role="alert">{error}</div>}
          {error && <button type="button" className="ghost-button retry-button" onClick={() => setReloadToken((token) => token + 1)}>Retry</button>}
          {!loading && !error && jobs.length === 0 && <div className="state-card"><strong>No jobs found.</strong><p>Try the last three days or refresh the sources.</p></div>}

          {!loading && !error && jobs.length > 0 && (
            <section className="job-grid" aria-label="Job results">
              {jobs.map((job, index) => {
                const locationLabel = job.isRemote ? 'Remote' : job.locationRestrictions.length === 0 ? 'Worldwide' : job.location ?? 'Location unspecified';
                const trustLabel = job.trustLabel ?? 'Check carefully';
                const eligibilityLabel = job.eligibilityLabel ?? 'Unclear';
                return (
                  <article className="job-card" key={job.id} style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}>
                    <div className="card-top">
                      <span className="source-pill" title={job.source}>{sourceLabel(job.source)}</span>
                      {job.applicationStatus && <span className="app-status-pill">{STATUS_LABELS[job.applicationStatus]}</span>}
                      {job.matchScore != null ? <span className="score-pill">{job.matchScore}% match</span> : <span className="score-pill pending">Not scored</span>}
                    </div>
                    <div className="job-heading">
                      <h2><Link href={`/jobs/${job.id}`}>{job.title}</Link></h2>
                      <p>{job.company}</p>
                    </div>
                    <div className="job-meta">
                      <span><MapPin size={14} aria-hidden="true" /> {locationLabel}</span>
                      <time>{new Date(job.postedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>
                    </div>
                    <div className="trust-row">
                      <span className="trust trust-amber" title={`Rule result: ${eligibilityLabel}`}><ShieldCheck size={13} strokeWidth={2.4} aria-hidden="true" /> {eligibilityLabel}</span>
                      <span className="trust trust-blue" title={job.trustReasons?.join(' · ') ?? 'Trust could not be confirmed'}>{trustLabel}</span>
                    </div>
                    <div className="salary-row">
                      {job.salaryMin != null && job.salaryMax != null && job.currency && (
                        <p className="salary">
                          {job.currency === 'AED' ? `${job.salaryMin.toLocaleString()}–${job.salaryMax.toLocaleString()} AED` : formatUaeSalary(job)}
                        </p>
                      )}
                    </div>
                    <div className="card-actions">
                      <Link className="details-link" href={`/jobs/${job.id}`}>View role <ArrowRight size={15} aria-hidden="true" /></Link>
                      <a className="apply-link" href={job.applyUrl} target="_blank" rel="noopener noreferrer" onClick={() => startApply(job)}>Apply <ArrowUpRight size={15} strokeWidth={2.4} aria-hidden="true" /></a>
                    </div>
                  </article>
                );
              })}
            </section>
          )}
      {dialog}
    </AppShell>
  );
}

export default function JobsPage() {
  return (
    <Suspense fallback={<main className="loading-screen"><div>Loading ApplyMate…<p className="stale-hint">Still loading? Reload the page (⌘R). If it keeps happening, check that the backend is running on port 3004.</p></div></main>}>
      <JobsPageContent />
    </Suspense>
  );
}
