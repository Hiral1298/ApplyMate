import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { LOCAL_USER } from '../users/current-user.js';

/** Today's date in India ("YYYY-MM-DD"): the limit resets at midnight Asia/Kolkata. */
export function kolkataDay(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** AI_DAILY_LIMIT: chat calls a user may make a day. 0, empty or invalid = no limit. */
export function dailyLimit(value: string | undefined): number {
  const limit = Number(value ?? '');
  return Number.isInteger(limit) && limit > 0 ? limit : 0;
}

export type Take = { ok: true } | { ok: false; limit: number };

/**
 * Counts AI chat calls per user per day (decision D-042). The free cloud
 * tiers are shared by every user, so one person cannot use them up. The
 * built-in local user is counted but never limited.
 */
@Injectable()
export class AiUsageService {
  private readonly logger = new Logger('AiUsage');

  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}

  get limit(): number {
    return dailyLimit(this.config.get<string>('AI_DAILY_LIMIT'));
  }

  /** Counts one call, unless the user is at the limit. One statement, so parallel calls cannot pass it. */
  async take(userId: string, now = new Date()): Promise<Take> {
    const limit = userId === LOCAL_USER.id ? 0 : this.limit;
    const day = kolkataDay(now);
    try {
      const rows = limit > 0
        ? await this.prisma.$queryRawUnsafe<Array<{ calls: number }>>(
          `INSERT INTO "ai_usage" ("user_id", "day", "calls") VALUES ($1, $2::date, 1)
           ON CONFLICT ("user_id", "day") DO UPDATE SET "calls" = "ai_usage"."calls" + 1
           WHERE "ai_usage"."calls" < $3
           RETURNING "calls"`, userId, day, limit)
        : await this.prisma.$queryRawUnsafe<Array<{ calls: number }>>(
          `INSERT INTO "ai_usage" ("user_id", "day", "calls") VALUES ($1, $2::date, 1)
           ON CONFLICT ("user_id", "day") DO UPDATE SET "calls" = "ai_usage"."calls" + 1
           RETURNING "calls"`, userId, day);
      return limit === 0 || rows.length > 0 ? { ok: true } : { ok: false, limit };
    } catch (error) {
      // Counting must never stop the AI from working; the error is logged.
      this.logger.warn(`Could not count an AI call: ${error instanceof Error ? error.message : String(error)}`);
      return { ok: true };
    }
  }

  /** Calls used today and the limit (0 = none), for the AI status. */
  async today(userId: string, now = new Date()): Promise<{ used: number; limit: number }> {
    const limit = userId === LOCAL_USER.id ? 0 : this.limit;
    try {
      const row = await this.prisma.aiUsage.findUnique({ where: { userId_day: { userId, day: new Date(`${kolkataDay(now)}T00:00:00Z`) } } });
      return { used: row?.calls ?? 0, limit };
    } catch {
      return { used: 0, limit };
    }
  }
}

@Global()
@Module({ providers: [AiUsageService], exports: [AiUsageService] })
export class AiUsageModule {}
