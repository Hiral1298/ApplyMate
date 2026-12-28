import { BadRequestException } from '@nestjs/common';
import type { ZodType } from 'zod';

/** Validates a request body; a failure is a 400 listing every problem. */
export function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new BadRequestException({ message: result.error.issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`), error: 'Bad Request', statusCode: 400 });
  }
  return result.data;
}
