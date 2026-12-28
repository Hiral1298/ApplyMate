import { readFileSync } from 'node:fs';
import { checkSoftwareRole, fitsSeniority, mayBeSoftwareRole, roleFamiliesOf, seniorityOf } from './role-families.js';
import { checkTargetRole } from './role-filter.js';

describe('roleFamiliesOf', () => {
  it.each([
    ['Senior Node.js Engineer', '', ['node-backend', 'backend']],
    // The original rule keeps every backend title, whatever the language.
    ['Senior Backend Engineer (Python)', '', ['node-backend', 'backend']],
    ['Java Developer', '', ['backend']],
    ['Full Stack Developer (React, Node)', 'React and Node.js with TypeScript.', ['node-backend', 'full-stack']],
    ['Senior Frontend Engineer', '', ['frontend']],
    ['React Developer', '', ['frontend']],
    ['iOS Engineer', '', ['mobile']],
    ['React Native Developer', '', ['mobile']],
    ['Machine Learning Engineer', '', ['ai-ml']],
    ['Senior Data Scientist', '', ['ai-ml']],
    ['Site Reliability Engineer', '', ['devops']],
    ['DevOps Engineer', '', ['devops']],
    ['Data Engineer', '', ['data']],
    ['Software Engineer', '<p>Build REST APIs and microservices in Go.</p>', ['backend']],
  ])('%s', (title, description, families) => {
    expect(roleFamiliesOf(title, description).sort()).toEqual([...families].sort());
  });

  it.each([
    ['Software Engineering Intern'], ['AI Trainer (Python)'], ['Account Executive'], ['Product Designer'], ['Customer Support Engineer'], ['Recruiter, Engineering'],
  ])('keeps nothing for %s', (title) => {
    expect(roleFamiliesOf(title, 'Python, Node.js, APIs')).toEqual([]);
  });

  it('a generic Software Engineer with no server-side work is not counted', () => {
    expect(roleFamiliesOf('Software Engineer', '<p>Build product features with our team.</p>')).toEqual([]);
  });
});

describe('fetch-time rule', () => {
  it('keeps every job the original Node.js rule keeps (it is a superset)', () => {
    const cases: Array<[string, string, string[]]> = [
      ['Tech Lead – Terminal.exe', 'Node.js and TypeScript services. Node.js in production.', []],
      ['Sr.SDE - Users', 'TypeScript, Node.js, NestJS, Express.js', []],
      ['Software Development Engineer III (Backend) - Contacts', '', []],
      ['AI Applications Engineer', 'Build backend services and APIs.', []],
      ['Senior Engineer', 'APIs in TypeScript.', ['backend']],
      ['Software Engineer', 'We use Node and TypeScript.', []],
    ];
    for (const [title, description, tags] of cases) {
      expect(checkTargetRole(title, description, tags).match).toBe(true);
      expect(checkSoftwareRole(title, description, tags).match).toBe(true);
    }
  });

  it('names the families, or the old reason when nothing fits', () => {
    expect(checkSoftwareRole('Senior Frontend Engineer')).toEqual({ match: true, reason: 'frontend' });
    expect(checkSoftwareRole('Marketing Manager')).toEqual({ match: false, reason: 'not an engineering title' });
  });

  it('lets a board title through when the description may still make it fit', () => {
    expect(mayBeSoftwareRole('Software Engineer')).toBe(true);
    expect(mayBeSoftwareRole('Senior Frontend Engineer')).toBe(true);
    expect(mayBeSoftwareRole('Sales Manager')).toBe(false);
    expect(mayBeSoftwareRole('Software Engineering Intern')).toBe(false);
  });

  it('every saved job of the original rule still passes (real titles from the fixtures)', () => {
    const jobs = ['himalayas-search-india-page-1', 'himalayas-search-nodejs-india-page-1', 'himalayas-search-india-worldwide-page-1', 'arbeitnow-page-1-unfiltered']
      .flatMap((name) => {
        const data = JSON.parse(readFileSync(`test/fixtures/${name}.json`, 'utf8')) as { jobs?: Array<{ title: string; description?: string; categories?: string[] }>; data?: Array<{ title: string; description?: string; tags?: string[] }> };
        return [...(data.jobs ?? []), ...(data.data ?? []).map((job) => ({ ...job, categories: job.tags }))];
      });
    expect(jobs.length).toBeGreaterThan(40);
    const kept = jobs.filter((job) => checkTargetRole(job.title, job.description ?? '', job.categories ?? []).match);
    expect(kept.length).toBeGreaterThan(0);
    for (const job of kept) expect(checkSoftwareRole(job.title, job.description ?? '', job.categories ?? []).match).toBe(true);
  });
});

describe('seniority', () => {
  it.each([
    ['Junior Backend Developer', 'junior'], ['Graduate Software Engineer', 'junior'], ['Associate Engineer', 'junior'],
    ['Senior Node.js Engineer', 'senior'], ['Staff Engineer, APIs', 'senior'], ['Tech Lead', 'senior'], ['Backend Engineer', 'mid'],
  ] as const)('%s is %s', (title, level) => {
    expect(seniorityOf(title)).toBe(level);
  });

  it('senior and mid people never see junior roles; junior people never see senior ones', () => {
    expect([fitsSeniority('senior', 'junior'), fitsSeniority('senior', 'mid'), fitsSeniority('senior', 'senior')]).toEqual([false, true, true]);
    expect([fitsSeniority('mid', 'junior'), fitsSeniority('mid', 'senior')]).toEqual([false, true]);
    expect([fitsSeniority('junior', 'junior'), fitsSeniority('junior', 'mid'), fitsSeniority('junior', 'senior')]).toEqual([true, true, false]);
  });
});
