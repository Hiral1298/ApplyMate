// Counts eligibility and trust labels for jobs from the last 7 days.
// Usage (after `npm run build`): node scripts/label-census.mjs [samples]
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

try { process.loadEnvFile('.env'); } catch { /* use the environment */ }
import { EligibilityTrustService } from '../dist/jobs/eligibility-trust.service.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const service = new EligibilityTrustService();
const samples = Number(process.argv[2] ?? 0);
const jobs = await prisma.job.findMany({ where: { postedAt: { gte: new Date(Date.now() - 7 * 864e5) } } });
const eligibility = {};
const trust = {};
const warnings = [];
for (const job of jobs) {
  const e = service.eligibility(job);
  const t = service.trust(job);
  (eligibility[job.source] ??= {})[e] = (eligibility[job.source][e] ?? 0) + 1;
  (trust[job.source] ??= {})[t.label] = (trust[job.source][t.label] ?? 0) + 1;
  if (t.label === 'Warning') {
    const text = job.description.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ');
    const hit = text.match(/.{0,70}(aadhaar|\bpan\b|passport|bank details|bank account|fee|deposit|\bpay\b).{0,50}/i);
    warnings.push(`${job.source} | ${job.title.slice(0, 40)} | ${hit?.[0] ?? t.reasons.join('; ')}`);
  }
}
console.log(`jobs in last 7 days: ${jobs.length}`);
console.log('ELIGIBILITY', JSON.stringify(eligibility));
console.log('TRUST', JSON.stringify(trust));
console.log(`Warnings: ${warnings.length}`);
for (const line of warnings.slice(0, samples)) console.log('  ', line);
await prisma.$disconnect();
