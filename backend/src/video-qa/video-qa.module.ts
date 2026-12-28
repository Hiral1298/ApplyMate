import { BadRequestException, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule, type MulterModuleOptions } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { diskStorage } from 'multer';
import { AiModule } from '../ai/ai.module.js';
import { VideoQaController } from './video-qa.controller.js';
import { VideoQaService, videoStorageDir } from './video-qa.service.js';
import { MAX_VIDEO_BYTES, VIDEO_TYPES } from './video-qa.schemas.js';

/** Recordings can be large, so they stream to storage/recordings instead of memory. */
export function videoUploadOptions(config: ConfigService): MulterModuleOptions {
  const dir = videoStorageDir(config);
  mkdirSync(dir, { recursive: true });
  return {
    storage: diskStorage({
      destination: dir,
      filename: (_req, file, done) => done(null, `${randomUUID()}.${VIDEO_TYPES[file.mimetype] ?? 'video'}`),
    }),
    limits: { fileSize: MAX_VIDEO_BYTES, files: 1 },
    fileFilter: (_req, file, done) => {
      if (VIDEO_TYPES[file.mimetype]) return done(null, true);
      done(new BadRequestException('Upload a screen recording: MP4, MOV, WebM or MKV.'), false);
    },
  };
}

@Module({
  imports: [AiModule, MulterModule.registerAsync({ inject: [ConfigService], useFactory: videoUploadOptions })],
  controllers: [VideoQaController],
  providers: [VideoQaService],
  exports: [VideoQaService],
})
export class VideoQaModule {}
