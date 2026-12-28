import type { Prisma } from '@prisma/client';

/**
 * Jobs a user may see (decision D-038): every job from a job source (no
 * owner) plus the jobs they pasted by hand. A pasted job is private.
 */
export function visibleJobs(userId: string): Prisma.JobWhereInput {
  return { OR: [{ ownerUserId: null }, { ownerUserId: userId }] };
}
