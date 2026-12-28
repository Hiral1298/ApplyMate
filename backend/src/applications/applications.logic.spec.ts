import { applyStatusChange, followUpDateToUtc, followUpState, kolkataWeekStart, orderApplications, utcToFollowUpDate } from './applications.logic.js';

// Thursday 24 Dec 2026, 20:00 in India (14:30 UTC).
const now = new Date('2026-12-24T14:30:00Z');

describe('status changes', () => {
  it('first "applied" sets appliedAt and a follow-up 7 days later (India midnight)', () => {
    const next = applyStatusChange({ status: 'saved', appliedAt: null, followUpAt: null }, 'applied', now);
    expect(next.appliedAt).toEqual(now);
    expect(utcToFollowUpDate(next.followUpAt)).toBe('2026-12-31');
    expect(next.followUpAt?.toISOString()).toBe('2026-12-30T18:30:00.000Z');
  });

  it('later moves keep the first applied date and the chosen follow-up', () => {
    const appliedAt = new Date('2026-12-20T10:00:00Z');
    const followUpAt = followUpDateToUtc('2026-12-28');
    for (const status of ['replied', 'interview', 'offer', 'rejected'] as const) {
      expect(applyStatusChange({ status: 'applied', appliedAt, followUpAt }, status, now)).toEqual({ status, appliedAt, followUpAt });
    }
  });

  it('back to "saved" clears appliedAt (did not apply after all)', () => {
    expect(applyStatusChange({ status: 'applied', appliedAt: now, followUpAt: null }, 'saved', now).appliedAt).toBeNull();
  });

  it('a recruiter reply on an untracked job still counts as applied now, with no automatic follow-up', () => {
    expect(applyStatusChange(null, 'replied', now)).toEqual({ status: 'replied', appliedAt: now, followUpAt: null });
  });
});

describe('follow-up ordering', () => {
  const app = (id: string, status: 'saved' | 'applied' | 'interview' | 'offer' | 'rejected', followUp: string | null, updated = '2026-12-20T00:00:00Z') =>
    ({ id, status, followUpAt: followUp ? followUpDateToUtc(followUp) : null, updatedAt: new Date(updated) });

  it('overdue (oldest first), due today, upcoming (soonest first), none (newest change), closed last', () => {
    const ordered = orderApplications([
      app('none-old', 'saved', null, '2026-12-01T00:00:00Z'),
      app('upcoming-far', 'applied', '2027-01-10'),
      app('rejected-overdue', 'rejected', '2026-12-01'),
      app('today', 'applied', '2026-12-24'),
      app('overdue-recent', 'applied', '2026-12-23'),
      app('none-new', 'saved', null, '2026-12-22T00:00:00Z'),
      app('upcoming-soon', 'interview', '2026-12-26'),
      app('overdue-oldest', 'interview', '2026-12-10'),
      app('offer', 'offer', null),
    ], now);
    expect(ordered.map((row) => row.id)).toEqual(['overdue-oldest', 'overdue-recent', 'today', 'upcoming-soon', 'upcoming-far', 'none-new', 'none-old', 'rejected-overdue', 'offer']);
    expect(ordered.map((row) => row.followUp)).toEqual(['overdue', 'overdue', 'today', 'upcoming', 'upcoming', 'none', 'none', 'none', 'none']);
  });

  it('uses the India calendar day: due "today" until midnight IST, overdue after', () => {
    const due = { status: 'applied' as const, followUpAt: followUpDateToUtc('2026-12-24') };
    expect(followUpState(due, new Date('2026-12-24T18:29:00Z'))).toBe('today'); // 23:59 IST
    expect(followUpState(due, new Date('2026-12-24T18:31:00Z'))).toBe('overdue'); // 00:01 IST next day
  });
});

describe('week start (Asia/Kolkata)', () => {
  it('is Monday 00:00 IST', () => {
    expect(kolkataWeekStart(now).toISOString()).toBe('2026-12-20T18:30:00.000Z'); // Mon 21 Dec 00:00 IST
  });
  it('Sunday 23:00 IST still belongs to the previous week; Monday 00:30 IST starts a new one', () => {
    expect(kolkataWeekStart(new Date('2026-12-27T17:30:00Z')).toISOString()).toBe('2026-12-20T18:30:00.000Z');
    expect(kolkataWeekStart(new Date('2026-12-27T19:00:00Z')).toISOString()).toBe('2026-12-27T18:30:00.000Z');
  });
});
