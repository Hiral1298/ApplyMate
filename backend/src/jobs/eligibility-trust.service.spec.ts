import { EligibilityTrustService } from './eligibility-trust.service.js';

describe('EligibilityTrustService', () => {
  const base = {
    source: 'himalayas',
    location: null,
    locationRestrictions: [] as string[],
    description: '',
    visaFilterMatched: false,
  };

  it('uses India/worldwide rules before unclear', () => {
    const service = new EligibilityTrustService();
    expect(service.eligibility({ ...base, locationRestrictions: ['India'] })).toBe('India OK');
    expect(service.eligibility(base)).toBe('India OK');
  });

  it('marks explicit no-sponsorship and residents-only as not eligible', () => {
    const service = new EligibilityTrustService();
    expect(service.eligibility({ ...base, description: 'No sponsorship available' })).toBe('not eligible');
    expect(service.eligibility({ ...base, description: 'Residents only' })).toBe('not eligible');
  });

  it('never confirms Arbeitnow visa from the hint', () => {
    const service = new EligibilityTrustService();
    expect(service.eligibility({ ...base, source: 'arbeitnow', visaFilterMatched: true })).toBe('visa possible');
  });

  it('warns on fees and sensitive document requests', () => {
    const service = new EligibilityTrustService();
    const result = service.trust({
      source: 'arbeitnow',
      company: 'Example',
      applyUrl: 'https://example.com/apply',
      sourceUrl: 'https://example.com/job',
      description: 'Pay an application fee and send your PAN and bank details.',
    });
    expect(result.label).toBe('Warning');
    expect(result.reasons.length).toBeGreaterThanOrEqual(2);
  });

  describe('UAE-specific tests', () => {
    const uaeBase = { source: 'greenhouse:careem', location: 'Dubai, UAE', locationRestrictions: ['Dubai, UAE'] as string[], description: '', visaFilterMatched: false };

    it('uses UAE-specific eligibility rules', () => {
      const service = new EligibilityTrustService();
      expect(service.eligibility({ ...uaeBase, description: 'Any nationality is welcome. Relocation provided.' })).toBe('Visa by employer (UAE)');
      expect(service.eligibility({ ...uaeBase, description: 'UAE residents only; visit visa holders need not apply.' })).toBe('Not eligible');
      expect(service.eligibility({ ...uaeBase, description: 'Full-time backend engineering role.' })).toBe('Unclear, ask recruiter');
    });

    it('warns on visa, permit or recruitment fees', () => {
      const service = new EligibilityTrustService();
      const result = service.trust({ source: 'greenhouse:careem', company: 'Careem', applyUrl: 'https://boards.greenhouse.io/careem/jobs/1', sourceUrl: 'https://boards.greenhouse.io/careem/jobs/1', description: 'Candidates must pay visa and recruitment fees.' });
      expect(result.label).toBe('Warning');
    });

    it('never confirms UAE visa from remote hints', () => {
      const service = new EligibilityTrustService();
      expect(service.eligibility({ ...uaeBase, source: 'greenhouse:careem', location: 'Dubai, UAE', description: 'Backend role', visaFilterMatched: true })).toBe('Unclear, ask recruiter');
    });
  });
});
