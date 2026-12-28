import { BadRequestException, Body, Controller, Delete, Get, Param, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { runMode } from '../common/run-mode.js';
import { type AuthUser, CurrentUser } from '../users/current-user.js';
import { FileInterceptor } from '@nestjs/platform-express';
import { VideoQaService } from './video-qa.service.js';

@Controller('video-qa')
export class VideoQaController {
  constructor(private readonly videoQa: VideoQaService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.videoQa.list(user.id);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.videoQa.get(user.id, id);
  }

  /** Multipart field "file": the screen recording. Storage and limits are set in VideoQaModule. */
  @Post()
  @UseInterceptors(FileInterceptor('file'))
  upload(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    // Serverless: nothing may run after the response, so the page reads the recording itself (D-044).
    if (runMode() === 'serverless') throw new BadRequestException('On this server, recordings are read in your browser. Reload the page and choose the file again.');
    if (!file) throw new BadRequestException('A screen recording file is required');
    return this.videoQa.create(user.id, file);
  }

  /** Part 6: the page took the frames; it starts a run, then sends one frame per request. */
  @Post('browser')
  createFromBrowser(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.videoQa.createFromBrowser(user.id, body);
  }

  @Post(':id/frame')
  readFrame(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.videoQa.readBrowserFrame(user.id, id, body);
  }

  @Post(':id/frames-done')
  framesDone(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.videoQa.finishBrowserReading(user.id, id, body);
  }

  @Post(':id/answer-step')
  answerStep(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.videoQa.answerBrowserStep(user.id, id);
  }

  @Post(':id/retry')
  retry(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.videoQa.retry(user.id, id);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.videoQa.remove(user.id, id);
  }
}
