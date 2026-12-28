import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { EmailDraftsController } from './email-drafts.controller.js';
import { EmailDraftsService } from './email-drafts.service.js';

@Module({ imports: [AiModule], controllers: [EmailDraftsController], providers: [EmailDraftsService] })
export class EmailDraftsModule {}
