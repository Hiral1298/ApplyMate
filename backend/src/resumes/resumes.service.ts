import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { defaultStorageDir } from '../common/run-mode.js';
import { z } from 'zod';

/** POST /resume/read: the file's name and the text the browser read from it. */
const ReadResumeSchema = z.object({
  fileName: z.string().trim().min(1, 'The file name is missing.').max(255, 'The file name is too long.'),
  text: z.string().refine((value) => value.trim().length > 0, 'No text was read from the file.').refine((value) => value.length <= 90_000, 'The resume text is too long (90,000 characters at most).'),
});
import { isAbsolute, join, relative, resolve } from 'node:path';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';

const PDF_TYPE = 'application/pdf';
const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
/** Types browsers send when they do not know the file (often .docx without Word installed). */
const GENERIC_TYPES = new Set(['', 'application/octet-stream', 'binary/octet-stream', 'application/x-download']);

/** PDF or DOCX from the browser's type, or from the file name when the browser sent a generic type. */
export function resumeKind(mimeType: string | undefined, fileName: string): 'pdf' | 'docx' | null {
  const type = (mimeType ?? '').toLowerCase();
  if (type === PDF_TYPE) return 'pdf';
  if (type === DOCX_TYPE) return 'docx';
  if (!GENERIC_TYPES.has(type)) return null;
  const extension = fileName.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  return extension === 'pdf' ? 'pdf' : extension === 'docx' ? 'docx' : null;
}

@Injectable()
export class ResumesService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}

  /** <project>/storage/resumes, whatever folder the server was started from. */
  get storageDir(): string {
    return this.config.get<string>('RESUME_STORAGE_DIR')
      ?? defaultStorageDir(resolve(import.meta.dirname, '..', '..', '..'), 'resumes');
  }

  /** Where this user's files go: the main folder for `local`, a sub-folder for everyone else. */
  userDir(userId: string): string {
    return userId === 'local' ? this.storageDir : join(this.storageDir, userId.replace(/[^a-zA-Z0-9_-]/g, '_'));
  }

  /**
   * Deletes another user's resume folder (account deletion). Never the local
   * user's files and never anything outside the resumes folder.
   */
  async removeFilesOf(userId: string): Promise<void> {
    if (userId === 'local') throw new Error('The local user\'s resumes are never deleted.');
    const dir = this.userDir(userId);
    const inside = relative(this.storageDir, dir);
    if (!inside || inside.startsWith('..') || isAbsolute(inside)) return;
    await rm(dir, { recursive: true, force: true });
  }

  /** The user's active resume, or null. */
  async getActive(userId: string) {
    return this.prisma.resume.findFirst({
      where: { userId, active: true },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async upload(userId: string, file: Express.Multer.File) {
    if (!file) throw new BadRequestException('A resume file is required');
    if (file.size > 5 * 1024 * 1024) throw new BadRequestException('Resume must be 5 MB or smaller');

    const kind = resumeKind(file.mimetype, file.originalname);
    if (!kind) throw new BadRequestException('Only PDF or DOCX files are allowed');

    // Check the file really is what it says. A PDF header may start anywhere
    // in the first 1024 bytes (PDF standard); a DOCX is a zip file.
    const isPdf = kind === 'pdf';
    const valid = isPdf
      ? file.buffer.subarray(0, 1024).includes('%PDF')
      : file.buffer.subarray(0, 2).toString('latin1') === 'PK';
    if (!valid) {
      throw new BadRequestException(`This file is not a valid ${isPdf ? 'PDF' : 'DOCX'} file`);
    }

    let text: string;
    try {
      if (isPdf) {
        const parser = new PDFParse({ data: new Uint8Array(file.buffer) });
        try {
          // pdf-parse adds "-- 1 of 2 --" page markers; they are not resume text.
          text = (await parser.getText()).text.replace(/^\s*-- \d+ of \d+ --\s*$/gm, '').trim();
        } finally {
          await parser.destroy();
        }
      } else {
        text = (await mammoth.extractRawText({ buffer: file.buffer })).value;
      }
    } catch {
      throw new BadRequestException('The resume file could not be read. It may be damaged or password-protected.');
    }

    // One folder per user, so files of different people never mix.
    const storageDir = this.userDir(userId);
    await mkdir(storageDir, { recursive: true });
    const safeName = `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const filePath = join(storageDir, safeName);
    await writeFile(filePath, file.buffer);

    const [, created] = await this.prisma.$transaction([
      this.prisma.resume.updateMany({ where: { userId, active: true }, data: { active: false } }),
      this.prisma.resume.create({
        data: {
          userId,
          fileName: file.originalname,
          mimeType: kind === 'pdf' ? PDF_TYPE : DOCX_TYPE,
          filePath,
          text,
          active: true,
        },
      }),
    ]);
    // A scanned PDF has no text layer: keep the upload, but say so, so the
    // text can be pasted on the resume page.
    return text.trim()
      ? created
      : { ...created, warning: 'No text could be read from this file. If it is a scanned PDF, paste the text below and save.' };
  }

  /** A resume whose text was read in the browser: same checks on the name, no file stored. */
  async fromText(userId: string, body: unknown) {
    const parsed = ReadResumeSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((issue) => issue.message).join(' '));
    const { fileName, text } = parsed.data;
    const kind = resumeKind('', fileName);
    if (!kind) throw new BadRequestException('Only PDF or DOCX files are allowed');
    const [, created] = await this.prisma.$transaction([
      this.prisma.resume.updateMany({ where: { userId, active: true }, data: { active: false } }),
      this.prisma.resume.create({
        data: { userId, fileName, mimeType: kind === 'pdf' ? PDF_TYPE : DOCX_TYPE, filePath: '', text: text.trim(), active: true },
      }),
    ]);
    return created;
  }

  async updateText(userId: string, text: string) {
    if (typeof text !== 'string' || !text.trim()) throw new BadRequestException('Resume text is required');
    const active = await this.getActive(userId);
    if (!active) throw new BadRequestException('Upload a resume first');
    return this.prisma.resume.update({
      where: { id: active.id },
      data: { text },
    });
  }
}
