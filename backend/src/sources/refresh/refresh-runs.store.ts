import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';

/** A refresh pass (D-043): the parts to run, in order, and when it ended. */
export interface RunRow {
  id: string;
  startedAt: Date;
  finishedAt: Date | null;
  parts: string[];
  roles: string[];
  trigger: string;
}

/** A part someone claimed; `result` is set when it finished. */
export interface PartRow {
  part: string;
  startedAt: Date;
  finishedAt: Date | null;
  result: unknown;
}

export const REFRESH_RUN_STORE = Symbol('REFRESH_RUN_STORE');

/**
 * Where refresh passes are kept. In Postgres, so a pass survives a restart
 * and steps can run in different server processes (Vercel). Claiming a part
 * is one statement, so two steps never run the same part.
 */
export interface RefreshRunStore {
  latest(): Promise<RunRow | null>;
  create(parts: string[], roles: string[], trigger: string): Promise<RunRow>;
  /** Claims the first part of `run` nobody has claimed; null when none is left (or another step won it). */
  claim(run: RunRow): Promise<string | null>;
  finishPart(runId: string, part: string, result: unknown): Promise<void>;
  partsOf(runId: string): Promise<PartRow[]>;
  /** Marks the run finished; true only for the one call that did it. */
  finishRun(runId: string): Promise<boolean>;
  /** When a part of this source last finished, in any run (for minIntervalMs). */
  lastFinished(source: string): Promise<Date | null>;
}

/** The source a part belongs to: "himalayas#node.js" -> "himalayas". */
export const sourceOfPart = (part: string) => part.split('#')[0];

@Injectable()
export class PrismaRefreshRunStore implements RefreshRunStore {
  constructor(private readonly prisma: PrismaService) {}

  latest(): Promise<RunRow | null> {
    return this.prisma.refreshRun.findFirst({ orderBy: { startedAt: 'desc' } });
  }

  create(parts: string[], roles: string[], trigger: string): Promise<RunRow> {
    return this.prisma.refreshRun.create({ data: { parts, roles, trigger } });
  }

  async claim(run: RunRow): Promise<string | null> {
    const rows = await this.prisma.$queryRawUnsafe<Array<{ part: string }>>(
      `INSERT INTO "refresh_parts" ("run_id", "part")
       SELECT $1, t.part FROM unnest($2::text[]) WITH ORDINALITY AS t(part, position)
        WHERE NOT EXISTS (SELECT 1 FROM "refresh_parts" p WHERE p."run_id" = $1 AND p."part" = t.part)
        ORDER BY t.position LIMIT 1
       ON CONFLICT DO NOTHING
       RETURNING "part"`,
      run.id, run.parts,
    );
    return rows[0]?.part ?? null;
  }

  async finishPart(runId: string, part: string, result: unknown): Promise<void> {
    await this.prisma.refreshPart.update({ where: { runId_part: { runId, part } }, data: { finishedAt: new Date(), result: result as Prisma.InputJsonValue } });
  }

  partsOf(runId: string): Promise<PartRow[]> {
    return this.prisma.refreshPart.findMany({ where: { runId } });
  }

  async finishRun(runId: string): Promise<boolean> {
    const { count } = await this.prisma.refreshRun.updateMany({ where: { id: runId, finishedAt: null }, data: { finishedAt: new Date() } });
    return count === 1;
  }

  async lastFinished(source: string): Promise<Date | null> {
    const row = await this.prisma.refreshPart.findFirst({
      where: { finishedAt: { not: null }, OR: [{ part: source }, { part: { startsWith: `${source}#` } }] },
      orderBy: { finishedAt: 'desc' },
      select: { finishedAt: true },
    });
    return row?.finishedAt ?? null;
  }
}

/** The same in memory: for tests, and a server with no store configured. */
export class MemoryRefreshRunStore implements RefreshRunStore {
  readonly runs: RunRow[] = [];
  readonly parts = new Map<string, PartRow[]>();
  private next = 1;

  constructor(private readonly now: () => Date = () => new Date()) {}

  async latest(): Promise<RunRow | null> {
    return this.runs.at(-1) ?? null;
  }

  async create(parts: string[], roles: string[], trigger: string): Promise<RunRow> {
    const run = { id: `run-${this.next++}`, startedAt: this.now(), finishedAt: null, parts: [...parts], roles: [...roles], trigger };
    this.runs.push(run);
    this.parts.set(run.id, []);
    return run;
  }

  async claim(run: RunRow): Promise<string | null> {
    const claimed = this.parts.get(run.id) ?? [];
    const part = run.parts.find((item) => !claimed.some((row) => row.part === item));
    if (part === undefined) return null;
    claimed.push({ part, startedAt: this.now(), finishedAt: null, result: null });
    this.parts.set(run.id, claimed);
    return part;
  }

  async finishPart(runId: string, part: string, result: unknown): Promise<void> {
    const row = this.parts.get(runId)?.find((item) => item.part === part);
    if (row) { row.finishedAt = this.now(); row.result = result; }
  }

  async partsOf(runId: string): Promise<PartRow[]> {
    return [...(this.parts.get(runId) ?? [])];
  }

  async finishRun(runId: string): Promise<boolean> {
    const run = this.runs.find((item) => item.id === runId);
    if (!run || run.finishedAt) return false;
    run.finishedAt = this.now();
    return true;
  }

  async lastFinished(source: string): Promise<Date | null> {
    let latest: Date | null = null;
    for (const rows of this.parts.values()) {
      for (const row of rows) {
        if (row.finishedAt && sourceOfPart(row.part) === source && (!latest || row.finishedAt > latest)) latest = row.finishedAt;
      }
    }
    return latest;
  }
}
