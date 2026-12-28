import { EligibilityTrustService } from './eligibility-trust.service.js';

// Sentences below are copied from real job posts that were wrongly labelled.
const service = new EligibilityTrustService();
const job = (description: string) => ({
  source: 'arbeitnow', company: 'Example', applyUrl: 'https://example.com/apply', sourceUrl: 'https://example.com/job', description,
});

describe('trust rules: real false Warnings', () => {
  it.each([
    'To protect you from recruitment scams, please be aware that Airwallex will not ask for bank details, sensitive ID numbers (i.e. passport), or any form of payment.',
    'Phishing alert: Axon will never ask you to pay for any part of the hiring process, including training.',
    'We will never ask candidates for bank account details, checks, payment, or other sensitive financial information.',
    'We will not pay any fees to any unauthorized third party.',
    '🌍 Pan-European scope : support leading omnichannel brands.',
    'Document and communicate product feedback and new requirements to and from customers.',
    'Provide regular coaching, training and feedback to help team members grow.',
    'You are based in Lyon. Class B driving license. Valid Travel passport.',
    'We pay all visa and work permit costs for you and your family.',
    'Relocation, visa fees and flights are covered by the company.',
    '<div class="content-pay-transparency"><div class="pay-input">Salary range</div></div>',
    'This role will help drive customer and deposit growth across our Savings Products.',
  ])('does not warn: %s', (description) => {
    expect(service.trust(job(description)).label).not.toBe('Warning');
  });
});

describe('trust rules: real scam patterns still warn', () => {
  it.each([
    'Selected candidates must pay a registration fee of INR 2,500 before the interview.',
    'Pay the refundable security deposit to confirm your seat.',
    'Please send your Aadhaar and PAN card on WhatsApp.',
    'Candidates must pay visa and recruitment fees.',
    'Share a copy of your passport and bank account details to proceed.',
    "You don't need experience, just pay the training fee.",
  ])('warns: %s', (description) => {
    const result = service.trust(job(description));
    expect(result.label).toBe('Warning');
    expect(result.reasons[0]).toMatch(/"/); // quotes the exact sentence
  });
});

describe('eligibility: Arbeitnow and UAE location', () => {
  const base = { source: 'arbeitnow', location: 'Berlin', locationRestrictions: [] as string[], visaFilterMatched: true };

  it('never marks Arbeitnow as India OK even when the text says worldwide or India', () => {
    expect(service.eligibility({ ...base, description: 'We serve customers worldwide and have a team in India.' })).toBe('visa possible');
    expect(service.eligibility({ ...base, visaFilterMatched: false, description: 'Customers worldwide.' })).toBe('unclear');
  });

  it('keeps Arbeitnow no-sponsorship as not eligible', () => {
    expect(service.eligibility({ ...base, description: 'We cannot sponsor visas.' })).toBe('not eligible');
  });

  it('uses UAE rules only when the job is located in the UAE', () => {
    expect(service.eligibility({ ...base, description: 'Our offices are in Berlin and Dubai.' })).toBe('visa possible');
    expect(service.eligibility({ ...base, location: 'Dubai, United Arab Emirates', description: 'Any nationality welcome.' })).toBe('Visa by employer (UAE)');
  });
});
