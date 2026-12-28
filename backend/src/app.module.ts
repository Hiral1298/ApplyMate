import { AiUsageModule } from './ai/ai-usage.service.js';
import { ProfileModule } from './profile/profile.module.js';
import { AccountModule } from './users/account.module.js';
import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AiModule } from './ai/ai.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { SlowRequestMiddleware } from './common/slow-request.middleware.js';
import { EmailDraftsModule } from './email-drafts/email-drafts.module.js';
import { JobsModule } from './jobs/jobs.module.js';
import { ApplicationsModule } from './applications/applications.module.js';
import { ManualJobsModule } from './manual-jobs/manual-jobs.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ResumesModule } from './resumes/resumes.module.js';
import { SourcesModule } from './sources/sources.module.js';
import { VideoQaModule } from './video-qa/video-qa.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    AccountModule,
    ProfileModule,
    AiUsageModule,
    JobsModule,
    SourcesModule,
    ResumesModule,
    AiModule,
    ManualJobsModule,
    ApplicationsModule,
    EmailDraftsModule,
    VideoQaModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(SlowRequestMiddleware).forRoutes('*path');
  }
}
