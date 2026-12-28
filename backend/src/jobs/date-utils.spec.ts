import { getPostedAtRange, kolkataDayBounds } from './date-utils.js';

describe('Asia/Kolkata date filters', () => {
  it('starts today at 18:30 UTC for midnight in Asia/Kolkata', () => {
    const now = new Date('2026-12-22T12:00:00Z');
    const bounds = kolkataDayBounds(now);

    expect(bounds.start.toISOString()).toBe('2026-12-21T18:30:00.000Z');
    expect(bounds.end.toISOString()).toBe('2026-12-22T18:30:00.000Z');
  });

  it('builds today, 3d and 7d ranges in Asia/Kolkata', () => {
    const now = new Date('2026-12-22T12:00:00Z');

    expect(getPostedAtRange('today', now).start.toISOString()).toBe('2026-12-21T18:30:00.000Z');
    expect(getPostedAtRange('3d', now).start.toISOString()).toBe('2026-12-19T18:30:00.000Z');
    expect(getPostedAtRange('7d', now).start.toISOString()).toBe('2026-12-15T18:30:00.000Z');
  });
});
