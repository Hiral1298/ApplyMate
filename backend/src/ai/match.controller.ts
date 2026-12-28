import { Controller, Get, Param, Post } from '@nestjs/common';
import { runMode } from '../common/run-mode.js';
import { AiQueue } from './ai.queue.js';
import { MatchService } from './match.service.js';
import { type AuthUser, CurrentUser } from '../users/current-user.js';

@Controller('jobs')
export class MatchController {
  constructor(private readonly matches: MatchService, private readonly queue: AiQueue) {}

  @Get('ai/status')
  aiStatus() {
    return this.matches.status();
  }

  @Post(':id/score')
  score(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.queue.enqueue(id, () => this.matches.scoreJob(id, user.id), `job ${id}`, user.id);
  }

  /** Old (title-based) and new (embedding) top 20 side by side. */
  @Get('ranking/top20')
  top20Preview(@CurrentUser() user: AuthUser) {
    return this.matches.top20Preview(user.id);
  }

  @Post('score-top20')
  scoreTop20(@CurrentUser() user: AuthUser) {
    // Serverless: nothing may run after the response, so the page drives the scoring (D-043).
    if (runMode() === 'serverless') return this.matches.planTop20(user.id);
    return this.matches.scoreTop20(this.queue, user.id);
  }

  /** Serverless "Score top 20": scores the next job of the plan and returns the progress. */
  @Post('score-step')
  scoreStep(@CurrentUser() user: AuthUser) {
    return this.matches.scoreStep(user.id);
  }
}
