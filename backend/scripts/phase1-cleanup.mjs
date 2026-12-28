// One-off clean-up of jobs saved before the Phase 1 rules (24 Dec 2026).
// Back up the database first. Usage (after `npm run build`):
//   node scripts/phase1-cleanup.mjs           # dry run: counts only
//   node scripts/phase1-cleanup.mjs --apply   # make the changes
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

try { process.loadEnvFile('.env'); } catch { /* use the environment */ }
import { checkTargetRole } from '../dist/jobs/role-filter.js';
import { cleanArbeitnowCompany } from '../dist/sources/arbeitnow/company-name.js';
import { normalizeDescriptionHtml } from '../dist/sources/html.js';
import { DuplicatesService } from '../dist/jobs/duplicates.service.js';

const apply = process.argv.includes('--apply');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const jobs = await prisma.job.findMany({ select: { id: true, source: true, title: true, company: true, description: true, application: { select: { id: true } } } });

const perSource = {};
const toDelete = [];
const companyFixes = [];
const descriptionFixes = [];
for (const job of jobs) {
  const row = (perSource[job.source] ??= { before: 0, deleted: 0, after: 0 });
  row.before += 1;
  if (job.source === 'manual' || job.application) { row.after += 1; continue; } // pasted by hand or tracked: never deleted
  if (!checkTargetRole(job.title, job.description).match) { toDelete.push(job.id); row.deleted += 1; continue; }
  row.after += 1;
  if (job.source === 'arbeitnow') {
    const company = cleanArbeitnowCompany(job.company);
    if (company !== job.company) companyFixes.push({ id: job.id, from: job.company, to: company });
  }
  const description = normalizeDescriptionHtml(job.description);
  if (description !== job.description) descriptionFixes.push({ id: job.id, description });
}
const matchResults = await prisma.matchResult.count({ where: { jobId: { in: toDelete } } });

console.log(apply ? 'APPLYING' : 'DRY RUN (no changes)');
console.table(perSource);
console.log(`jobs to delete (not a target role): ${toDelete.length} (with ${matchResults} match results)`);
console.log(`company names to fix: ${companyFixes.length}`, companyFixes.slice(0, 5).map((fix) => `${fix.from} -> ${fix.to}`));
console.log(`escaped descriptions to decode: ${descriptionFixes.length}`);

if (apply) {
  for (let i = 0; i < toDelete.length; i += 500) await prisma.job.deleteMany({ where: { id: { in: toDelete.slice(i, i + 500) } } });
  for (const fix of companyFixes) await prisma.job.update({ where: { id: fix.id }, data: { company: fix.to } });
  for (const fix of descriptionFixes) await prisma.job.update({ where: { id: fix.id }, data: { description: fix.description } });
  const duplicates = await new DuplicatesService(prisma).markDuplicates();
  console.log('duplicates marked:', duplicates);
}
await prisma.$disconnect();
