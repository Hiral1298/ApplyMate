import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BLANKS, MAX_WORDS, buildDraft, countWords, flatten, type DraftInput, type EmailDraft } from './email-draft.js';
import { skillsIn } from './skills.js';

// Made-up resume (no real person). Lines wrap like text taken from a PDF.
const resumeText = readFileSync('test/fixtures/resume/sample-resume.txt', 'utf8');
const input: DraftInput = {
  to: 'priya.recruiter@acmefintech.example',
  resumeText,
  job: {
    title: 'Senior Node.js Developer', company: 'Acme Fintech', skills: ['Node.js', 'NestJS', 'Kafka'],
    text: 'Contact Priya Shah. We need Node.js, NestJS, PostgreSQL, Redis, Kafka and Kubernetes. 6+ years required. Good communication.',
  },
};

/**
 * Every line of the body must be either a fixed template line, or a fact that
 * is in the resume (quotes, name, contact) or in both resume and post (skills).
 */
function claimsNotInResume(draft: EmailDraft, data: DraftInput): string[] {
  const resume = flatten(data.resumeText).toLowerCase();
  const templateLines = new Set([
    '', 'From my resume:', `I would like to apply for the ${data.job.title} role at ${data.job.company}.`,
    `Notice period: ${BLANKS.notice}`, `Expected salary: ${BLANKS.salary}`,
    'I have attached my resume. Thank you for your time.', 'Best regards,', BLANKS.name,
  ]);
  return draft.body.split('\n').filter((line) => {
    if (templateLines.has(line)) return false;
    if (/^Hi (Hiring team|.+),$/.test(line)) return !(line === 'Hi Hiring team,' || data.job.text.includes(line.slice(3, -1)));
    if (line.startsWith('- ')) return !resume.includes(line.slice(2).replace(/…$/, '').toLowerCase());
    if (line.startsWith('Skills from your post that I have: ')) {
      return line.slice(35, -1).split(', ').some((skill) => !skillsIn(data.resumeText).includes(skill) || !skillsIn(`${data.job.text} ${data.job.skills.join(' ')}`).includes(skill));
    }
    // Name and contact line: every part must be in the resume.
    return !line.split(' · ').every((part) => resume.includes(part.toLowerCase()));
  });
}

const good = { resumeQuotes: ['Built payment processing services in Node.js and NestJS handling 2 million transactions a month.', 'Reduced API response time by 40% by adding Redis caching and query tuning in PostgreSQL'], recruiterName: 'Priya Shah' };
const invented = { resumeQuotes: ['Led a team of 20 engineers at Google building Kafka pipelines.', 'Built payment processing services in Node.js and NestJS handling 2 million transactions a month.', 'Expert in Kubernetes with 8 years of experience'], recruiterName: 'Rahul Verma' };

describe('email draft', () => {
  it.each([
    ['good AI quotes', good, 'ai'],
    ['invented AI quotes', invented, 'ai'],
    ['no AI answer (Ollama down)', null, 'rules'],
    ['empty AI answer', { resumeQuotes: [] as string[] }, 'ai'],
  ] as const)('contains no claim missing from the resume: %s', (_name, suggestion, by) => {
    const draft = buildDraft(input, suggestion, by);
    expect(claimsNotInResume(draft, input)).toEqual([]);
    expect(draft.body).toContain('Notice period: [notice period]');
    expect(draft.body).toContain('Expected salary: [expected salary]');
    expect(draft.wordCount).toBeLessThan(MAX_WORDS);
    expect(draft.wordCount).toBe(countWords(draft.body));
  });

  it('keeps quotes copied from the resume even across PDF line breaks', () => {
    const draft = buildDraft(input, good, 'ai');
    expect(draft.facts.resumeQuotes).toEqual([
      'Built payment processing services in Node.js and NestJS handling 2 million transactions a month',
      'Reduced API response time by 40% by adding Redis caching and query tuning in PostgreSQL',
    ]);
    expect(draft.body).toContain('Hi Priya Shah,');
    expect(draft.subject).toBe('Application for Senior Node.js Developer at Acme Fintech – Asha Mehta');
    expect(draft.body).toMatch(/Asha Mehta\nasha\.mehta@example\.com · \+91-90000-00000$/);
  });

  it('drops invented experience and a recruiter name that is not in the post, and says so', () => {
    const draft = buildDraft(input, invented, 'ai');
    expect(draft.body).not.toMatch(/Google|20 engineers|8 years|Expert in Kubernetes|Rahul/);
    expect(draft.body).toContain('Hi Hiring team,');
    expect(draft.warnings).toEqual(expect.arrayContaining([
      expect.stringContaining('Led a team of 20 engineers'),
      expect.stringContaining('Expert in Kubernetes'),
      'Left out the name "Rahul Verma": it is not in the job post',
    ]));
  });

  it('never greets the part of an email address as a name', () => {
    const post = { ...input, job: { ...input.job, text: `${input.job.text} Send CVs to priya.recruiter@acmefintech.example` } };
    for (const recruiterName of ['priya.recruiter', 'priya.recruiter@acmefintech.example', 'acmefintech']) {
      expect(buildDraft(post, { resumeQuotes: [], recruiterName }, 'ai').body).toContain('Hi Hiring team,');
    }
    expect(buildDraft(post, { resumeQuotes: [], recruiterName: 'Priya Shah' }, 'ai').body).toContain('Hi Priya Shah,');
  });

  it('lists only skills that are in both the post and the resume', () => {
    const draft = buildDraft(input, good, 'ai');
    // Kafka and Kubernetes are asked for but not in the resume; years ("6+") are never claimed.
    expect(draft.facts.skills).toEqual(['Node.js', 'NestJS', 'PostgreSQL', 'Redis']);
    expect(draft.body).not.toMatch(/Kafka|Kubernetes|6\+ years/);
  });

  it('stays under 150 words with long quotes', () => {
    const longResume = `${resumeText}\n${Array.from({ length: 6 }, (_, i) => `● Delivered project number ${i} with Node.js NestJS PostgreSQL Redis Docker AWS GraphQL REST APIs microservices and careful testing across many teams and long release cycles every quarter`).join('\n')}`;
    const quotes = Array.from({ length: 3 }, (_, i) => `Delivered project number ${i} with Node.js NestJS PostgreSQL Redis Docker AWS GraphQL REST APIs microservices and careful testing across many teams and long release cycles every quarter`);
    const draft = buildDraft({ ...input, resumeText: longResume }, { resumeQuotes: quotes }, 'ai');
    expect(draft.wordCount).toBeLessThan(MAX_WORDS);
    expect(claimsNotInResume(draft, { ...input, resumeText: longResume })).toEqual([]);
  });

  it('leaves a visible blank for the name when the resume has none', () => {
    const draft = buildDraft({ ...input, resumeText: resumeText.split('\n').slice(1).join('\n') }, good, 'ai');
    expect(draft.subject).toContain('[your name]');
    expect(draft.blanks).toEqual(['[notice period]', '[expected salary]', '[your name]']);
  });

  it('skill matching does not confuse Java/JavaScript, Nest/nested or "good"/Go', () => {
    expect(skillsIn('JavaScript and nested good code')).toEqual(['JavaScript']);
    expect(skillsIn('Java, Golang, NestJS, Postgres')).toEqual(['NestJS', 'PostgreSQL', 'Go', 'Java']);
  });
});

describe('no email sending code', () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });

  it('nothing in src sends mail (no SMTP, nodemailer or Gmail send)', () => {
    const offenders = files('src').filter((path) => /nodemailer|smtp|sendMail|messages\.send|drafts\.send|gmail\.send/i.test(readFileSync(path, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
