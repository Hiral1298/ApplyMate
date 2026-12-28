import { Injectable, Logger, Optional } from '@nestjs/common';
import { OllamaLlmService } from '../../ai/ollama.service.js';
import { fetchJson } from '../http-fetch.js';
import type { FetchLike } from '../http-fetch.js';
import { emptyStats } from '../job-source.interface.js';
import type { JobSource, NormalizedJob, SourceStats } from '../job-source.interface.js';
import { feedJob } from './feed-job.js';
import { groundHnJob, HN_KEYWORDS, HnJobSchema, hnPrompt, ruleBasedHnJob } from './hn-extract.js';
import type { GroundedHnJob } from './hn-extract.js';

const API = 'https://hacker-news.firebaseio.com/v0';

interface HnItem {
  id?: number;
  by?: string;
  type?: string;
  title?: string;
  text?: string;
  time?: number;
  kids?: number[];
  deleted?: boolean;
  dead?: boolean;
}

/** At most this many model calls per refresh; the rest wait for the next refresh. */
export const HN_MAX_EXTRACTIONS = 40;
const CONCURRENCY = 6;

/**
 * Hacker News "Ask HN: Who is hiring?" via the official API: the latest
 * monthly thread posted by the "whoishiring" account, top-level comments
 * only. Comments older than 7 days are skipped (CLAUDE.md), then comments
 * that do not mention Node.js, TypeScript or backend, all before any model
 * call. The local model extracts title, company, location and remote rules
 * (validated with Zod, then checked against the comment text). Every job
 * links back to its HN comment.
 */
@Injectable()
export class HackerNewsSource implements JobSource {
  readonly name = 'hackernews';
  readonly filterLocation = true;
  lastStats: SourceStats = emptyStats();
  lastThread: { id: number; title: string } | null = null;
  private readonly logger = new Logger(HackerNewsSource.name);
  /** Extractions by comment id, kept for the life of the process (comments rarely change). */
  private readonly extracted = new Map<number, GroundedHnJob | null>();

  constructor(
    @Optional() private readonly llm?: OllamaLlmService,
    @Optional() private readonly fetchImpl?: FetchLike,
    @Optional() private readonly now?: () => Date,
  ) {}

  async fetchJobs(since: Date): Promise<NormalizedJob[]> {
    this.lastStats = emptyStats();
    const thread = await this.latestThread();
    if (!thread) throw new Error('No "Ask HN: Who is hiring?" thread found for user whoishiring');
    this.lastThread = { id: thread.id!, title: thread.title ?? '' };

    const now = (this.now?.() ?? new Date()).getTime();
    const cutoff = Math.max(since.getTime(), now - 7 * 24 * 60 * 60 * 1000);
    const comments = (await this.items(thread.kids ?? [])).filter((item) => item.id && item.text && !item.deleted && !item.dead);

    const candidates: HnItem[] = [];
    for (const comment of comments) {
      this.lastStats.fetched += 1;
      if (!comment.time || comment.time * 1000 < cutoff) {
        this.lastStats.tooOld += 1;
        continue;
      }
      if (!HN_KEYWORDS.test(comment.text!)) {
        this.lastStats.skippedRole += 1;
        continue;
      }
      candidates.push(comment);
    }

    const jobs: NormalizedJob[] = [];
    let calls = 0;
    for (const comment of candidates) {
      let grounded = this.extracted.get(comment.id!);
      if (grounded === undefined) {
        if (calls >= HN_MAX_EXTRACTIONS) continue;
        calls += 1;
        grounded = await this.extract(comment.text!);
        this.extracted.set(comment.id!, grounded);
      }
      if (!grounded) {
        // No grounded job title in the comment: nothing to label.
        this.lastStats.skippedRole += 1;
        continue;
      }
      const url = `https://news.ycombinator.com/item?id=${comment.id}`;
      jobs.push(feedJob({
        source: this.name,
        externalId: String(comment.id),
        title: grounded.title,
        company: grounded.company,
        location: grounded.location,
        locationRestrictions: grounded.remoteRegions,
        isRemote: grounded.isRemote,
        description: comment.text,
        sourceUrl: url,
        postedAt: new Date(comment.time! * 1000),
      }));
    }
    return jobs;
  }

  private async extract(commentHtml: string): Promise<GroundedHnJob | null> {
    if (this.llm) {
      const response = await this.llm.generateJson(hnPrompt(commentHtml), HnJobSchema);
      if (response.status === 'ok' && response.value) {
        const grounded = groundHnJob(commentHtml, response.value, 'ai');
        if (grounded) return grounded;
      } else {
        this.logger.warn(`Local AI unavailable for an HN comment (${response.error ?? 'no valid result'}); using the header line`);
      }
    }
    const rules = ruleBasedHnJob(commentHtml);
    return rules ? groundHnJob(commentHtml, rules, 'rules') : null;
  }

  private async latestThread(): Promise<HnItem | null> {
    const user = await fetchJson<{ submitted?: number[] }>(`${API}/user/whoishiring.json`, { fetchImpl: this.fetchImpl });
    // Newest first; the account posts three threads a month.
    for (const id of (user.submitted ?? []).slice(0, 6)) {
      const item = await fetchJson<HnItem>(`${API}/item/${id}.json`, { fetchImpl: this.fetchImpl });
      if (item?.title && /^Ask HN: Who is hiring\?/i.test(item.title)) return item;
    }
    return null;
  }

  private async items(ids: number[]): Promise<HnItem[]> {
    const result: HnItem[] = [];
    let next = 0;
    await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
      while (next < ids.length) {
        const id = ids[next++];
        const item = await fetchJson<HnItem | null>(`${API}/item/${id}.json`, { fetchImpl: this.fetchImpl }).catch(() => null);
        if (item) result.push(item);
      }
    }));
    return result;
  }
}
