import { BadRequestException, Body, Controller, Get, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { type AuthUser, CurrentUser } from '../users/current-user.js';
import { ResumesService } from './resumes.service.js';

@Controller('resume')
export class ResumesController {
  constructor(private readonly resumes: ResumesService) {}

  @Get()
  getActive(@CurrentUser() user: AuthUser) {
    return this.resumes.getActive(user.id);
  }

  @Post()
  @UseInterceptors(FileInterceptor('file', {
    storage: memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
  }))
  upload(@CurrentUser() user: AuthUser, @UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('A resume file is required');
    return this.resumes.upload(user.id, file);
  }

  /**
   * The browser read the file and sends only its text (Part 6, D-044): no
   * file is kept, so this works on Vercel (4.5 MB requests, no disk).
   */
  @Post('read')
  fromText(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.resumes.fromText(user.id, body);
  }

  @Post('text')
  updateText(@CurrentUser() user: AuthUser, @Body('text') text: string) {
    return this.resumes.updateText(user.id, text);
  }
}
