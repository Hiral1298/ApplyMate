import { Controller, Get, Param, Query } from '@nestjs/common';
import type { JobKind } from '@prisma/client';
import type { DateFilter } from './date-utils.js';
import { type AuthUser, CurrentUser } from '../users/current-user.js';
import { JobsService } from './jobs.service.js';

@Controller('jobs')
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query('date') date: DateFilter = 'today',
    @Query('role') role?: string,
    @Query('source') source?: string,
    @Query('kind') kind?: JobKind,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('showIneligible') showIneligible = 'false',
    @Query('sort') sort: 'newest' | 'match' = 'newest',
    @Query('showNonEnglish') showNonEnglish = 'false',
  ) {
    return this.jobsService.findAll(user.id, {
      date,
      role,
      source,
      kind,
      page: Number(page),
      limit: Number(limit),
      showIneligible: showIneligible === 'true',
      sort,
      showNonEnglish: showNonEnglish === 'true',
    });
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobsService.findOne(user.id, id);
  }
}
