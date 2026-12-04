/**
 * What was spent, by month, from real sources only:
 *   Meta    the live Marketing API when a token is saved, else uploaded reports
 *   Google  the live Google Ads API
 *   SEO     the monthly costs entered under Admin
 *
 * A month with no source is null (unknown), never zero and never a guess.
 */
import { getDb, currentAccountId, PRIMARY_ACCOUNT_ID } from './db';
import { googleAdsConfig, googleMonthly } from './google-ads';
import { monthsBetween, lastDayOf, type Ym } from './store-sales';

// The first customer's ad account was written into the code before accounts
// existed. It is used for that account only, and only until an Ad Account ID
// is saved under Admin -> Connections -> Meta.
const LEGACY_PRIMARY_META_AD_ACCOUNT = 'act_1375323549379888';

function key(service: string): string {
  try {
    return (getDb().prepare('SELECT key_value FROM api_keys WHERE service = ?').get(service) as any)?.key_value || '';
  } catch {
    return '';
  }
}

/** The Meta ad account and token for this website. Either may be ''. */
export function metaConfig(): { token: string; adAccount: string } {
  let adAccount = key('meta_ad_account_id').trim();
  if (adAccount && !adAccount.startsWith('act_')) adAccount = `act_${adAccount}`;
  if (!adAccount && currentAccountId() === PRIMARY_ACCOUNT_ID) adAccount = LEGACY_PRIMARY_META_AD_ACCOUNT;
  return { token: key('facebook_access_token').trim(), adAccount };
}

export interface SpendSeries {
  source: 'live' | 'upload' | 'entered' | null;
  /** Spend per month. A missing month means unknown. */
  byMonth: Record<Ym, number>;
  /** Platform-reported conversion value per month, where the platform gives one. */
  revenueByMonth?: Record<Ym, number>;
  /** Uploaded reports only: the last day each month's spend runs to. */
  throughByMonth?: Record<Ym, string>;
  error?: string;
}

async function metaLive(from: Ym, to: Ym): Promise<SpendSeries | null> {
  const { token, adAccount } = metaConfig();
  if (!token || !adAccount) return null;
  const today = new Date().toISOString().slice(0, 10);
  const until = lastDayOf(to) > today ? today : lastDayOf(to);
  const range = encodeURIComponent(JSON.stringify({ since: `${from}-01`, until }));
  const res = await fetch(
    `https://graph.facebook.com/v19.0/${adAccount}/insights?fields=spend,purchase_roas&time_increment=monthly&time_range=${range}&limit=100&access_token=${token}`,
    { signal: AbortSignal.timeout(12000) }
  );
  const body = await res.json();
  if (body.error) throw new Error(body.error.message);
  const byMonth: Record<Ym, number> = {};
  const revenueByMonth: Record<Ym, number> = {};
  // Meta answered for the whole range, so a month it leaves out had no spend.
  for (const ym of monthsBetween(from, to)) byMonth[ym] = 0;
  for (const m of (body.data || [])) {
    const ym = String(m.date_start || '').slice(0, 7);
    if (!(ym in byMonth)) continue;
    const spend = parseFloat(m.spend || '0') || 0;
    byMonth[ym] += spend;
    const roas = parseFloat(m.purchase_roas?.[0]?.value || '0') || 0;
    if (roas > 0) revenueByMonth[ym] = (revenueByMonth[ym] || 0) + spend * roas;
  }
  return { source: 'live', byMonth, revenueByMonth };
}

function metaUploaded(from: Ym, to: Ym): SpendSeries | null {
  let rows: any[] = [];
  try {
    rows = getDb().prepare(
      "SELECT data, report_type, period, uploaded_at FROM uploaded_data WHERE platform = 'facebook' AND report_type IN ('combined_granular','performance') ORDER BY uploaded_at ASC"
    ).all() as any[];
  } catch {
    return null;
  }
  if (!rows.length) return null;

  // Daily rows first: they say exactly which month each dollar belongs to. A
  // later upload replaces an earlier one for the same day, so nothing is counted twice.
  const byDay = new Map<string, number>();
  const wholeMonth = new Map<Ym, number>();
  const wholeMonthEnd = new Map<Ym, string>();
  for (const row of rows) {
    let d: any;
    try { d = JSON.parse(row.data); } catch { continue; }
    if (Array.isArray(d.daily) && d.daily.length) {
      const own = new Map<string, number>();
      for (const day of d.daily) {
        const date = String(day?.date || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
        own.set(date, (own.get(date) || 0) + (Number(day.spend) || 0));
      }
      own.forEach((v, date) => byDay.set(date, v));
      continue;
    }
    // No daily rows: only usable when the report sits inside one month.
    const start = String(d.dateRange?.start || '').slice(0, 7);
    const end = String(d.dateRange?.end || '').slice(0, 7);
    const ym = start || String(row.period || '');
    if (!/^\d{4}-\d{2}$/.test(ym) || (end && end !== ym)) continue;
    wholeMonth.set(ym, Number(d.spend) || 0);
    wholeMonthEnd.set(ym, String(d.dateRange?.end || '').slice(0, 10) || lastDayOf(ym));
  }

  const daily = new Map<Ym, number>();
  const dailyEnd = new Map<Ym, string>();
  byDay.forEach((v, date) => {
    const ym = date.slice(0, 7);
    daily.set(ym, (daily.get(ym) || 0) + v);
    if (!dailyEnd.has(ym) || date > dailyEnd.get(ym)!) dailyEnd.set(ym, date);
  });

  const byMonth: Record<Ym, number> = {};
  const throughByMonth: Record<Ym, string> = {};
  for (const ym of monthsBetween(from, to)) {
    const v = daily.has(ym) ? daily.get(ym)! : wholeMonth.get(ym);
    if (v == null) continue;
    byMonth[ym] = Math.round(v * 100) / 100;
    throughByMonth[ym] = (daily.has(ym) ? dailyEnd.get(ym) : wholeMonthEnd.get(ym)) || lastDayOf(ym);
  }
  return { source: 'upload', byMonth, throughByMonth };
}

export async function metaSpend(from: Ym, to: Ym): Promise<SpendSeries> {
  let error: string | undefined;
  try {
    const live = await metaLive(from, to);
    if (live) return live;
  } catch (e: any) {
    error = e?.message || 'Meta did not answer';
    console.error('[spend] Meta live:', error);
  }
  const up = metaUploaded(from, to);
  if (up) return { ...up, error };
  return { source: null, byMonth: {}, error };
}

export async function googleSpend(from: Ym, to: Ym): Promise<SpendSeries> {
  try {
    const cfg = await googleAdsConfig();
    if (!cfg.ready) return { source: null, byMonth: {} };
    const got = await googleMonthly(cfg, from);
    const byMonth: Record<Ym, number> = {};
    const revenueByMonth: Record<Ym, number> = {};
    // Google answered for the whole range, so a month it leaves out had no spend.
    for (const ym of monthsBetween(from, to)) {
      byMonth[ym] = Math.round((got[ym]?.spend || 0) * 100) / 100;
      revenueByMonth[ym] = Math.round((got[ym]?.revenue || 0) * 100) / 100;
    }
    return { source: 'live', byMonth, revenueByMonth };
  } catch (e: any) {
    console.error('[spend] Google Ads:', e?.message);
    return { source: null, byMonth: {}, error: e?.message || 'Google Ads did not answer' };
  }
}

/** SEO costs as entered under Admin. A month nobody entered is unknown. */
export function seoCosts(from: Ym, to: Ym): SpendSeries {
  const byMonth: Record<Ym, number> = {};
  try {
    const rows = getDb().prepare('SELECT year, month, cost FROM seo_costs').all() as any[];
    for (const r of rows) {
      const ym = `${r.year}-${String(r.month).padStart(2, '0')}`;
      if (ym >= from && ym <= to) byMonth[ym] = Number(r.cost) || 0;
    }
  } catch {}
  return { source: Object.keys(byMonth).length ? 'entered' : null, byMonth };
}
