import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { JobsModule } from '../jobs/jobs.module.js';
import { ArbeitnowSource } from './arbeitnow/arbeitnow.source.js';
import { AshbySource } from './company-boards/ashby.source.js';
import { GreenhouseSource } from './company-boards/greenhouse.source.js';
import { LeverSource } from './company-boards/lever.source.js';
import { SmartRecruitersSource } from './company-boards/smartrecruiters.source.js';
import { WorkableSource } from './company-boards/workable.source.js';
import { HackerNewsSource } from './feeds/hackernews.source.js';
import { JobicySource } from './feeds/jobicy.source.js';
import { RemoteOkSource } from './feeds/remoteok.source.js';
import { RemotiveSource } from './feeds/remotive.source.js';
import { WeWorkRemotelySource } from './feeds/weworkremotely.source.js';
import { HimalayasSource } from './himalayas/himalayas.source.js';
import type { JobSource } from './job-source.interface.js';
import { RefreshController } from './refresh/refresh.controller.js';
import { FEED_SOURCES, RefreshService } from './refresh/refresh.service.js';
import { PrismaRefreshRunStore, REFRESH_RUN_STORE } from './refresh/refresh-runs.store.js';

const FEEDS = [RemotiveSource, RemoteOkSource, JobicySource, WeWorkRemotelySource, HackerNewsSource];

@Module({
  imports: [JobsModule, AiModule],
  controllers: [RefreshController],
  providers: [
    HimalayasSource, ArbeitnowSource, GreenhouseSource, LeverSource, AshbySource, WorkableSource, SmartRecruitersSource,
    ...FEEDS,
    { provide: FEED_SOURCES, useFactory: (...sources: JobSource[]) => sources, inject: FEEDS },
    { provide: REFRESH_RUN_STORE, useClass: PrismaRefreshRunStore },
    RefreshService,
  ],
  exports: [HimalayasSource, ArbeitnowSource, GreenhouseSource, LeverSource, AshbySource, WorkableSource, SmartRecruitersSource, ...FEEDS, RefreshService],
})
export class SourcesModule {}
