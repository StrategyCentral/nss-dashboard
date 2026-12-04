/**
 * Search Console totals and a position trend for the SEO Rankings tab. Pure
 * arithmetic over the rows Search Console returns (one row per day), kept
 * apart from the route so it can be checked on its own.
 *
 * Nothing is filled in: a period Search Console does not fully cover has no
 * "previous", and a day it has no row for adds nothing.
 */
export const SUMMARY_DAYS: Record<string, number> = { '7d': 7, '30d': 30, '90d': 90, '12m': 365 };

export interface DayRow { date: string; clicks: number; impressions: number; position: number }
interface DayTotals { clicks: number; impressions: number; posWeight: number }

function isoDay(d: Date) { return d.toISOString().slice(0, 10); }
export function addDays(day: string, n: number) { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return isoDay(d); }

/** The dates one summary covers: the period, and the equal period before it. */
export function summaryRange(periodKey: string, today = isoDay(new Date())) {
  const n = SUMMARY_DAYS[periodKey] || 30;
  const end = addDays(today, -3); // Search Console runs about three days behind
  const curStart = addDays(end, -(n - 1));
  const prevEnd = addDays(curStart, -1);
  const prevStart = addDays(prevEnd, -(n - 1));
  return { n, end, curStart, prevEnd, prevStart };
}

function totalsOf(days: DayTotals[]) {
  const clicks = days.reduce((s, d) => s + d.clicks, 0);
  const impressions = days.reduce((s, d) => s + d.impressions, 0);
  const posWeight = days.reduce((s, d) => s + d.posWeight, 0);
  return {
    clicks,
    impressions,
    ctr: impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : 0,
    // Average position has to be weighted by impressions, or a quiet day counts as much as a busy one.
    position: impressions > 0 ? Math.round((posWeight / impressions) * 10) / 10 : null,
  };
}

/** `rows` may hold several rows for one day (one per Search Console property); they are added together. */
export function buildSearchSummary(rows: DayRow[], periodKey: string, today = isoDay(new Date())) {
  const { n, end, curStart, prevEnd, prevStart } = summaryRange(periodKey, today);

  const byDay = new Map<string, DayTotals>();
  for (const row of rows) {
    if (!row.date) continue;
    const t = byDay.get(row.date) || { clicks: 0, impressions: 0, posWeight: 0 };
    t.clicks += row.clicks || 0;
    t.impressions += row.impressions || 0;
    t.posWeight += (row.position || 0) * (row.impressions || 0);
    byDay.set(row.date, t);
  }

  const daysIn = (from: string, to: string) => Array.from(byDay.keys()).filter(d => d >= from && d <= to).sort();
  const curDays = daysIn(curStart, end);
  const prevDays = daysIn(prevStart, prevEnd);
  if (!curDays.length) return { source: 'no_data' as const, period: periodKey, range: { start: curStart, end } };

  // Only compare with the earlier period when Search Console covers nearly all of it.
  const hasPrevious = prevDays.length >= n * 0.9;

  // Trend: daily for a week or a month, weekly for 90 days, monthly for a year.
  const bucketDays = n <= 30 ? 1 : n <= 90 ? 7 : 0;
  const bucketOf = (offset: number, day: string) => (bucketDays ? Math.floor(offset / bucketDays) : Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)));
  const fmtLabel = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleString('en-AU', bucketDays ? { day: 'numeric', month: 'short', timeZone: 'UTC' } : { month: 'short', timeZone: 'UTC' });

  const series = (start: string) => {
    const buckets = new Map<number, { first: string; days: DayTotals[] }>();
    for (let i = 0; i < n; i++) {
      const day = addDays(start, i);
      const t = byDay.get(day);
      const key = bucketOf(i, day);
      if (!buckets.has(key)) buckets.set(key, { first: day, days: [] });
      if (t) buckets.get(key)!.days.push(t);
    }
    return Array.from(buckets.entries()).sort((a, b) => a[0] - b[0]).map(([, b]) => ({ first: b.first, ...totalsOf(b.days) }));
  };
  const cur = series(curStart);
  const prev = hasPrevious ? series(prevStart) : [];
  const trend = cur.map((b, i) => ({
    label: fmtLabel(b.first),
    current: b.position,
    previous: prev[i]?.position ?? null,
    clicks: b.clicks,
    impressions: b.impressions,
  }));

  return {
    source: 'live' as const,
    period: periodKey,
    range: { start: curStart, end },
    current: totalsOf(curDays.map(d => byDay.get(d)!)),
    previous: hasPrevious ? totalsOf(prevDays.map(d => byDay.get(d)!)) : null,
    trend,
  };
}
