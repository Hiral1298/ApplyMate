import { duplicateKey, findDuplicates, type DuplicateCandidate } from './duplicates.js';

const job = (id: string, extra: Partial<DuplicateCandidate> = {}): DuplicateCandidate => ({
  id, company: 'Elastic', title: 'Principal Java Engineer - Distributed Systems, Serverless - Elasticsearch', location: null, locationRestrictions: [],
  descriptionLength: 1000, hasSalary: false, kind: 'POST', firstSeenAt: new Date('2026-12-20T00:00:00Z'), ...extra,
});

describe('cross-source duplicates', () => {
  it('groups the same company, title and location across sources, ignoring case, punctuation, gender tags and legal suffixes', () => {
    expect(duplicateKey({ company: 'Acme GmbH', title: 'Senior Backend Engineer (m/w/d)', location: 'Berlin', locationRestrictions: [] }))
      .toBe(duplicateKey({ company: 'acme', title: 'Senior Backend-Engineer', location: 'BERLIN', locationRestrictions: [] }));
  });

  it('keeps the copy with the most details and marks the others', () => {
    const jobs = [
      job('arbeitnow-short', { descriptionLength: 800 }),
      job('greenhouse-full', { descriptionLength: 6000, kind: 'DIRECT', hasSalary: true }),
      job('himalayas-mid', { descriptionLength: 3000 }),
    ];
    const { groups, duplicateOf } = findDuplicates(jobs);
    expect(groups).toBe(1);
    expect(Object.fromEntries(duplicateOf)).toEqual({ 'arbeitnow-short': 'greenhouse-full', 'himalayas-mid': 'greenhouse-full' });
  });

  it('two identical posts (the real Elastic case): keeps the one seen first', () => {
    const { duplicateOf } = findDuplicates([job('b', { firstSeenAt: new Date('2026-12-22') }), job('a', { firstSeenAt: new Date('2026-12-21') })]);
    expect(Object.fromEntries(duplicateOf)).toEqual({ b: 'a' });
  });

  it('does not merge different locations or titles', () => {
    const { groups } = findDuplicates([job('1', { location: 'London' }), job('2', { location: 'Berlin' }), job('3', { title: 'Staff Java Engineer' })]);
    expect(groups).toBe(0);
  });
});
