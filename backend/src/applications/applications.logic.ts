import { asiaKolkataDateParts, kolkataDayBounds } from '../jobs/date-utils.js';

export const APPLICATION_STATUSES = ['saved', 'applied', 'replied', 'interview', 'offer', 'rejected'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
/** No follow-up is needed once the process has ended. */
const CLOSED: ApplicationStatus[] = ['offer', 'rejected'];
const DAY = 24 * 60 * 60 * 1000;
export const DEFAULT_FOLLOW_UP_DAYS = 7;

export interface ApplicationState {
  status: ApplicationStatus;
  appliedAt: Date | null;
  followUpAt: Date | null;
}

/**
 * The new state after a status change:
 * - leaving "saved" the first time sets appliedAt (it is kept on later moves);
 * - back to "saved" means "not applied after all", so appliedAt is cleared;
 * - becoming "applied" with no follow-up sets one 7 days later.
 */
export function applyStatusChange(current: ApplicationState | null, status: ApplicationStatus, now = new Date()): ApplicationState {
  const appliedAt = status === 'saved' ? null : current?.appliedAt ?? now;
  const followUpAt = current?.followUpAt
    ?? (status === 'applied' ? new Date(kolkataDayBounds(now).start.getTime() + DEFAULT_FOLLOW_UP_DAYS * DAY) : null);
  return { status, appliedAt, followUpAt };
}

/** "2026-12-31" → midnight of that day in India, stored in UTC. */
export function followUpDateToUtc(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, -5, -30));
}

/** The calendar date (India) of a stored follow-up, as "YYYY-MM-DD". */
export function utcToFollowUpDate(value: Date | null): string | null {
  if (!value) return null;
  const { year, month, day } = asiaKolkataDateParts(value);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export type FollowUpState = 'overdue' | 'today' | 'upcoming' | 'none';

/** Overdue = the follow-up day (India) has passed and the process is still open. */
export function followUpState(app: { status: ApplicationStatus; followUpAt: Date | null }, now = new Date()): FollowUpState {
  if (!app.followUpAt || CLOSED.includes(app.status)) return 'none';
  const today = kolkataDayBounds(now);
  if (app.followUpAt < today.start) return 'overdue';
  if (app.followUpAt < today.end) return 'today';
  return 'upcoming';
}

const RANK: Record<FollowUpState, number> = { overdue: 0, today: 1, upcoming: 2, none: 3 };

/**
 * Overdue follow-ups first (oldest first), then due today, then upcoming
 * (soonest first), then the rest by last change; offers and rejections last.
 */
export function orderApplications<T extends { status: ApplicationStatus; followUpAt: Date | null; updatedAt: Date }>(apps: T[], now = new Date()): Array<T & { followUp: FollowUpState }> {
  return apps
    .map((app) => ({ ...app, followUp: followUpState(app, now) }))
    .sort((a, b) => {
      const closed = Number(CLOSED.includes(a.status)) - Number(CLOSED.includes(b.status));
      if (closed) return closed;
      const rank = RANK[a.followUp] - RANK[b.followUp];
      if (rank) return rank;
      if (a.followUp !== 'none' && a.followUpAt && b.followUpAt) return a.followUpAt.getTime() - b.followUpAt.getTime();
      return b.updatedAt.getTime() - a.updatedAt.getTime();
    });
}

/** Monday 00:00 in India (Asia/Kolkata) of the week containing `now`, in UTC. */
export function kolkataWeekStart(now = new Date()): Date {
  const { year, month, day } = asiaKolkataDateParts(now);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay(); // 0 = Sunday
  const daysSinceMonday = (weekday + 6) % 7;
  return new Date(kolkataDayBounds(now).start.getTime() - daysSinceMonday * DAY);
}
