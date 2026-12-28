import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AiQueue } from '../ai/ai.queue.js';
import { MatchService } from '../ai/match.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ResumesService } from '../resumes/resumes.service.js';
import { VideoQaService } from '../video-qa/video-qa.service.js';
import { type AuthUser, LOCAL_USER } from './current-user.js';

/**
 * "Delete my account" (decision D-040): the user's rows go first (the database
 * cascade removes resumes, scores, applications, recordings, pasted jobs and
 * sessions), then their files. Shared jobs stay.
 */
@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly resumes: ResumesService,
    private readonly videoQa: VideoQaService,
    private readonly queue: AiQueue,
    private readonly matches: MatchService,
  ) {}

  async delete(user: AuthUser, confirm: unknown): Promise<{ deleted: true }> {
    if (user.id === LOCAL_USER.id) throw new BadRequestException('The local user cannot be deleted: it holds this computer\'s data (sign-in off, or LOCAL_OWNER_EMAIL).');
    if (typeof confirm !== 'string' || confirm.trim().toLowerCase() !== user.email.toLowerCase()) {
      throw new BadRequestException('Type your email address to confirm.');
    }
    const videoFiles = await this.videoQa.filesOf(user.id);
    this.queue.dropOwner(user.id);
    this.matches.lastRanking.delete(user.id);
    const deleted = await this.prisma.user.deleteMany({ where: { id: user.id } });
    if (deleted.count === 0) throw new NotFoundException('Account not found');
    await this.resumes.removeFilesOf(user.id);
    await this.videoQa.removeFiles(videoFiles);
    // No email in the log: the id is enough to trace it.
    this.logger.log(`Account ${user.id} deleted.`);
    return { deleted: true };
  }
}
