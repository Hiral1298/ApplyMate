import { BadRequestException } from '@nestjs/common';
import { z, type ZodType } from 'zod';

// Video Q&A read in the browser (Part 6, D-044): what the page sends.

export const BrowserRunSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  sizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  durationSec: z.number().min(0).max(24 * 60 * 60),
  frameCount: z.number().int().min(1, 'No frames were taken from the recording.'),
});

/** One JPEG frame, base64 without the "data:" prefix. Under Vercel's 4.5 MB request limit. */
export const BrowserFrameSchema = z.object({
  seconds: z.number().min(0),
  image: z.string().min(100).max(3_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'The frame must be a base64 JPEG.'),
});

export const BrowserFoundSchema = z.object({
  found: z.array(z.object({
    question: z.string().max(2000),
    options: z.array(z.string().max(1000)).max(20),
    seconds: z.number().min(0),
  })).max(2000),
  unreadable: z.number().int().min(0),
});

export function parseOrThrow<T>(schema: ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`).join(' '));
  return parsed.data;
}
