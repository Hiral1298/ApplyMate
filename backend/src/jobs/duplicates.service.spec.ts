import type { PrismaService } from '../prisma/prisma.service.js';
import { DuplicatesService } from './duplicates.service.js';

// Pasted jobs are private (D-038): they must never hide a shared job from other users (I-046).
const row = (id: string, extra: Record<string, unknown> = {}) => ({
  id, source: 'himalayas', company: 'Acme', title: 'Senior Node.js Engineer', location: null, locationRestrictions: [],
  descriptionLength: 400, hasSalary: false, kind: 'DIRECT', firstSeenAt: new Date('2026-12-27T00:00:00Z'), duplicateOfId: null, ownerUserId: null, ...extra,
});

function setup(rows: Array<ReturnType<typeof row>>) {
  const prisma = {
    $queryRaw: vi.fn(async () => rows),
    job: { update: vi.fn(async () => ({})), updateMany: vi.fn(async () => ({ count: 0 })) },
  };
  return { prisma, service: new DuplicatesService(prisma as unknown as PrismaService) };
}

describe('DuplicatesService.markDuplicates', () => {
  it('never marks a shared job as a duplicate of a private pasted job', async () => {
    // The pasted copy has more detail, so it would win and hide the shared one from everyone.
    const { prisma, service } = setup([row('shared'), row('pasted', { source: 'manual', kind: 'POST', hasSalary: true, descriptionLength: 2000, ownerUserId: 'user-b' })]);
    await service.markDuplicates();
    expect(prisma.job.update).not.toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'shared' } }));
    expect(prisma.job.update).not.toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'pasted' } }));
  });

  it('clears an old mark that points a shared job at a private one, and old marks on private jobs', async () => {
    const { prisma, service } = setup([row('shared', { duplicateOfId: 'pasted' }), row('pasted', { source: 'manual', ownerUserId: 'user-b' })]);
    await service.markDuplicates();
    expect(prisma.job.update).toHaveBeenCalledWith({ where: { id: 'shared' }, data: { duplicateOfId: null } });
    expect(prisma.job.updateMany).toHaveBeenCalledWith({ where: { ownerUserId: { not: null }, duplicateOfId: { not: null } }, data: { duplicateOfId: null } });
  });

  it('still marks duplicates between shared jobs', async () => {
    const { prisma, service } = setup([row('a', { hasSalary: true }), row('b', { source: 'remotive' })]);
    await expect(service.markDuplicates()).resolves.toEqual({ groups: 1, marked: 1 });
    expect(prisma.job.update).toHaveBeenCalledWith({ where: { id: 'b' }, data: { duplicateOfId: 'a' } });
  });
});
