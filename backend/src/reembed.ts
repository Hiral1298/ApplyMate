import { Logger, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AiUsageModule } from './ai/ai-usage.service.js';
import { MatchService } from './ai/match.service.js';
import { OllamaLlmService } from './ai/ollama.service.js';
import { EligibilityTrustService } from './jobs/eligibility-trust.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { PrismaService } from './prisma/prisma.service.js';
import { ProfileModule } from './profile/profile.module.js';

/**
 * `npm run reembed` (decision D-042): after EMBEDDING_PROVIDER or
 * EMBEDDING_MODEL changes, makes new vectors for every active resume and
 * every job from the last 7 days in one go, so the first "Score top 20" does
 * not have to. Vectors already made with the current model are skipped, so
 * running it twice costs nothing. `--all` also does older jobs.
 * Only the server's own modules load: no refresh, no AI queue, no web server.
 */
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, ProfileModule, AiUsageModule],
  providers: [MatchService, OllamaLlmService, EligibilityTrustService],
})
class ReembedModule {}

async function main() {
  const logger = new Logger('Reembed');
  const app = await NestFactory.createApplicationContext(ReembedModule, { logger: ['error', 'warn', 'log'] });
  try {
    const prisma = app.get(PrismaService);
    const match = app.get(MatchService);
    const model = process.env.EMBEDDING_MODEL ?? '';
    if (!model) throw new Error('EMBEDDING_MODEL is not set.');
    logger.log(`Embedding model: ${model}`);

    const resumes = await prisma.resume.findMany({ where: { active: true }, select: { userId: true }, distinct: ['userId'] });
    let resumeFailed = 0;
    for (const { userId } of resumes) if (!(await match.prepareResumeEmbedding(userId))) resumeFailed += 1;
    logger.log(`Resumes: ${resumes.length - resumeFailed} of ${resumes.length} ready`);

    const all = process.argv.includes('--all');
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const jobs = await prisma.job.findMany({ where: { duplicateOfId: null, ...(all ? {} : { postedAt: { gte: since } }) }, select: { id: true }, orderBy: { postedAt: 'desc' } });
    let failed = 0;
    for (const [index, { id }] of jobs.entries()) {
      if (!(await match.prepareJobEmbedding(id))) failed += 1;
      if ((index + 1) % 25 === 0 || index + 1 === jobs.length) logger.log(`Jobs: ${index + 1} of ${jobs.length} (${failed} failed)`);
    }
    if (jobs.length > 0 && failed === jobs.length) {
      throw new Error('No job could be embedded. Check EMBEDDING_PROVIDER, the key and the model name.');
    }
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  new Logger('Reembed').error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
