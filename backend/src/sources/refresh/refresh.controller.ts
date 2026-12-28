import { Controller, Get, Headers, NotFoundException, Post, Query, UnauthorizedException } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { Public } from '../../auth/auth.guard.js';
import { RefreshService } from './refresh.service.js';
import type { RefreshProgress, RefreshResult, RefreshStep } from './refresh.types.js';

/** Compares in constant time, so the secret cannot be guessed from response times. */
function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

@Controller()
export class RefreshController {
  constructor(private readonly refreshService: RefreshService) {}

  /**
   * The Refresh button. On a server it runs the whole pass. On Vercel it
   * runs steps for up to about 200 s and returns `progress.finished: false`;
   * the page then asks for the rest with POST /sources/refresh/step.
   */
  @Post('sources/refresh')
  refresh(): Promise<RefreshResult> {
    return this.refreshService.refresh('user');
  }

  /**
   * One part of the open pass (D-043). `start=if-due` (the job list on
   * open) begins a pass only when the last one is 6 hours old;
   * `start=always` (after pressing Refresh) begins one now.
   */
  @Post('sources/refresh/step')
  step(@Query('start') start?: string): Promise<RefreshStep> {
    const mode = start === 'always' || start === 'never' ? start : 'if-due';
    return this.refreshService.step({ start: mode, trigger: mode === 'always' ? 'user' : 'job list' });
  }

  /** The latest pass added up: new, updated and problems per source (shown after the steps end). */
  @Get('sources/refresh/result')
  async result(): Promise<RefreshResult> {
    const status = await this.refreshService.status();
    return status.runId ? this.refreshService.resultOf(status.runId) : { sources: {}, funnel: {} };
  }

  @Get('sources/refresh/status')
  status(): Promise<RefreshProgress & { runMode: 'server' | 'serverless' }> {
    return this.refreshService.status();
  }

  /**
   * Vercel's schedule, every 15 minutes (vercel.json, D-046). Vercel sends "Authorization: Bearer
   * <CRON_SECRET>". Without CRON_SECRET the route does not exist.
   */
  @Public()
  @Get('cron/refresh')
  async cron(@Headers('authorization') authorization?: string): Promise<RefreshProgress> {
    const secret = process.env.CRON_SECRET?.trim();
    if (!secret) throw new NotFoundException();
    if (!sameSecret(authorization ?? '', `Bearer ${secret}`)) throw new UnauthorizedException();
    const result = await this.refreshService.refresh('cron', { onlyIfDue: true });
    return result.progress ?? { runId: null, done: 0, total: 0, finished: true, startedAt: null, finishedAt: null };
  }
}
