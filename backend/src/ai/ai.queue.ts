import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';

export interface AiProgress {
  running: boolean;
  /** Jobs waiting, not counting the one in progress. */
  queued: number;
  completed: number;
  failed: number;
  /** Title of the job the local AI is working on now. */
  current: string | null;
  lastError: string | null;
  message: string;
}

interface QueueItem {
  key: string;
  /** The user this work is for (decision D-038). Progress is shown per owner. */
  owner: string;
  label: string;
  task: () => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

/**
 * Runs AI work one item at a time, so Ollama is never asked for two jobs at
 * once. Items belong to a user: the same job can be queued once per user, and
 * each user sees only their own progress and errors.
 */
@Injectable()
export class AiQueue implements OnModuleDestroy {
  private readonly logger = new Logger(AiQueue.name);
  private queue: QueueItem[] = [];
  private active: QueueItem | null = null;
  private running = false;
  private readonly counts = new Map<string, { completed: number; failed: number; lastError: string | null }>();
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  /** Short pause between Ollama calls so the machine stays responsive. */
  pauseMs = 750;

  /**
   * @param key   identity used to avoid queueing the same job twice for one user (job id)
   * @param label shown in progress (job title); defaults to the key
   * @param owner the user id the work is for
   */
  enqueue<T>(key: string, task: () => Promise<T>, label = key, owner = 'local'): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ key, owner, label, task, resolve: (value) => resolve(value as T), reject });
      this.start();
    });
  }

  has(key: string, owner = 'local'): boolean {
    const same = (item: QueueItem | null) => item !== null && item.key === key && item.owner === owner;
    return same(this.active) || this.queue.some(same);
  }

  /** Progress of one user's work. Other users' jobs are never shown. */
  progress(owner = 'local'): AiProgress {
    const mine = this.queue.filter((item) => item.owner === owner).length;
    const activeIsMine = this.active?.owner === owner;
    const counts = this.counts.get(owner) ?? { completed: 0, failed: 0, lastError: null };
    const running = activeIsMine || mine > 0;
    return {
      running,
      queued: mine,
      completed: counts.completed,
      failed: counts.failed,
      current: activeIsMine ? this.active!.label : null,
      lastError: counts.lastError,
      message: running ? 'Local AI is working one job at a time.' : 'Local AI is idle.',
    };
  }

  private count(owner: string) {
    let counts = this.counts.get(owner);
    if (!counts) {
      counts = { completed: 0, failed: 0, lastError: null };
      this.counts.set(owner, counts);
    }
    return counts;
  }

  private start() {
    if (this.running || this.stopped) return;
    this.running = true;
    this.timer = setTimeout(() => void this.drain(), 0);
  }

  private async drain() {
    while (this.queue.length > 0 && !this.stopped) {
      const item = this.queue.shift()!;
      this.active = item;
      try {
        const value = await item.task();
        this.count(item.owner).completed += 1;
        item.resolve(value);
      } catch (error) {
        const counts = this.count(item.owner);
        counts.failed += 1;
        counts.lastError = error instanceof Error ? error.message : String(error);
        this.logger.error(counts.lastError);
        item.reject(error);
      } finally {
        this.active = null;
      }
      if (this.queue.length > 0 && this.pauseMs > 0) await new Promise((resolve) => setTimeout(resolve, this.pauseMs));
    }
    this.running = false;
  }

  /** Account deletion: drops the user's waiting work (a running item finishes or fails on its own). */
  dropOwner(owner: string): number {
    const dropped = this.queue.filter((item) => item.owner === owner);
    this.queue = this.queue.filter((item) => item.owner !== owner);
    for (const item of dropped) item.reject(new Error('The account was deleted.'));
    this.counts.delete(owner);
    return dropped.length;
  }

  onModuleDestroy() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }
}
