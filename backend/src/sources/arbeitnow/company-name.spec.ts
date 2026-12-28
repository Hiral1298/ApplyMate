import { cleanArbeitnowCompany, UNKNOWN_COMPANY } from './company-name.js';
import { ArbeitnowSource } from './arbeitnow.source.js';

describe('Arbeitnow company names', () => {
  it('recovers Rightmove from the job title Arbeitnow puts in company_name (real API value)', () => {
    expect(cleanArbeitnowCompany('Legal Counsel - 12 month FTC at Rightmove Greenhouse')).toBe('Rightmove');
  });

  it.each([
    ['Channel Sales Support Agent - Block', 'Block'],
    ['Junior Data Scientist - Downstream Demand Forecast - Value Chain ...', UNKNOWN_COMPANY],
    ['BOAS - Save Fashion for Good', 'BOAS - Save Fashion for Good'],
    ['ServiceHunter AG - quitt, quinn', 'ServiceHunter AG - quitt, quinn'],
    ['stripe', 'stripe'],
    ['Wundermanthompson', 'Wundermanthompson'],
  ])('%s -> %s', (raw, expected) => {
    expect(cleanArbeitnowCompany(raw)).toBe(expected);
  });

  it('is applied when Arbeitnow jobs are read (record shape from the real API)', async () => {
    const record = { slug: 'senior-backend-engineer-london-1', company_name: 'Legal Counsel - 12 month FTC at Rightmove Greenhouse', title: 'Senior Backend Engineer', remote: false, url: 'https://www.arbeitnow.co.uk/jobs/companies/x/senior-backend-engineer-london-1', location: 'London', description: '<p>Node.js</p>', created_at: Math.floor(Date.now() / 1000) - 60 };
    const source = new ArbeitnowSource(async () => new Response(JSON.stringify({ data: [record], links: { next: null } }), { status: 200 }));
    const [job] = await source.fetchJobs(new Date(Date.now() - 864e5));
    expect(job.company).toBe('Rightmove');
  });
});
