import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { OllamaLlmService } from '../ai/ollama.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { htmlToPlainText } from '../sources/html.js';
import { visibleJobs } from '../jobs/visibility.js';
import { buildDraft, draftPrompt, DraftSuggestionSchema, type EmailDraft } from './email-draft.js';

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;

/** The recruiter email saved for the job, or the first one written in the post. */
export function contactEmailOf(job: { recruiterEmail?: string | null; description?: string | null }): string | null {
  return job.recruiterEmail ?? htmlToPlainText(job.description).match(EMAIL)?.[0] ?? null;
}

/** Writes drafts only. There is no code here (or anywhere in ApplyMate) that sends email. */
@Injectable()
export class EmailDraftsService {
  constructor(private readonly prisma: PrismaService, private readonly llm: OllamaLlmService) {}

  async draft(userId: string, jobId: string): Promise<EmailDraft> {
    const job = await this.prisma.job.findFirst({ where: { id: jobId, ...visibleJobs(userId) } });
    if (!job) throw new NotFoundException('Job not found');
    const to = contactEmailOf(job);
    if (!to) throw new BadRequestException('This job has no recruiter email, so there is no one to write to.');
    const resume = await this.prisma.resume.findFirst({ where: { userId, active: true }, orderBy: { updatedAt: 'desc' } });
    if (!resume?.text.trim()) throw new BadRequestException('Upload your resume first: the draft uses only facts from it.');

    const input = { job: { title: job.title, company: job.company, text: htmlToPlainText(job.description), skills: job.skills ?? [] }, to, resumeText: resume.text };
    const response = await this.llm.generateJson(draftPrompt(input), DraftSuggestionSchema, { userId });
    if (response.status === 'ok' && response.value) return buildDraft(input, response.value, 'ai');
    const draft = buildDraft(input, null, 'rules');
    draft.warnings.unshift(`Local AI was not available (${response.error ?? 'no answer'}); resume lines were picked by matching skills.`);
    return draft;
  }
}
