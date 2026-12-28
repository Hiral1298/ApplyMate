import { Controller, Param, Post } from '@nestjs/common';
import { EmailDraftsService } from './email-drafts.service.js';
import { type AuthUser, CurrentUser } from '../users/current-user.js';

@Controller('jobs')
export class EmailDraftsController {
  constructor(private readonly drafts: EmailDraftsService) {}

  /** Returns a draft to edit, copy or download. Nothing is sent. */
  @Post(':id/email-draft')
  draft(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.drafts.draft(user.id, id);
  }
}
