export type DateFilter = 'today' | '3d' | '7d';

export function asiaKolkataDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const value = (type: 'year' | 'month' | 'day') =>
    Number(parts.find((part) => part.type === type)?.value);
  return { year: value('year'), month: value('month'), day: value('day') };
}

export function kolkataDayBounds(date = new Date()) {
  const { year, month, day } = asiaKolkataDateParts(date);
  const start = new Date(Date.UTC(year, month - 1, day, -5, -30, 0, 0));
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

export function getPostedAtRange(filter: DateFilter, now = new Date()) {
  const today = kolkataDayBounds(now).start;
  const days = filter === 'today' ? 0 : filter === '3d' ? 2 : 6;
  const start = new Date(today.getTime() - days * 24 * 60 * 60 * 1000);
  const end = new Date(kolkataDayBounds(now).end);
  return { start, end };
}
