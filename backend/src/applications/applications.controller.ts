import { Body, Controller, Get, Param, Patch, Put } from '@nestjs/common';
import { parseBody } from '../common/zod-body.js';
import { type AuthUser, CurrentUser } from '../users/current-user.js';
import { ApplicationsService } from './applications.service.js';
import { StatusSchema, UpdateApplicationSchema } from './applications.schemas.js';

@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  /** Overdue follow-ups first. */
  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.applications.list(user.id);
  }

  @Get('stats')
  stats(@CurrentUser() user: AuthUser) {
    return this.applications.stats(user.id);
  }

  @Put(':jobId/status')
  setStatus(@CurrentUser() user: AuthUser, @Param('jobId') jobId: string, @Body() body: unknown) {
    return this.applications.setStatus(user.id, jobId, parseBody(StatusSchema, body).status);
  }

  @Patch(':jobId')
  update(@CurrentUser() user: AuthUser, @Param('jobId') jobId: string, @Body() body: unknown) {
    return this.applications.update(user.id, jobId, parseBody(UpdateApplicationSchema, body));
  }
}
