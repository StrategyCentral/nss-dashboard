/**
 * Real store numbers, by month. Two questions, two sources:
 *
 *  - salesByMonth: what the store sold. One call to the WooCommerce sales
 *    report, the same figures WooCommerce shows under Reports.
 *  - channelMonth: which channel the month's orders came from. This has to
 *    read every order in the month (order attribution is stored per order),
 *    so it is worked out once in the background and kept in the website's own
 *    database. A screen that asks before it is ready gets "pending", never a
 *    guess.
 *
 * Nothing here estimates. No store connected means no number.
 */
import { getDb, currentAccountId } from './db';
import { storeCreds, siteUrl, cleanDomain } from './account';
import { getMeta, mapChannel } from './attribution';

export type Ym = string; // 'YYYY-MM'

export interface StoreCreds { url: string; key: string; secret: string }

export function storeConnected(creds: StoreCreds = storeCreds()): boolean {
  return !!(creds.url && creds.key && creds.secret);
}

export function ymOf(d: Date): Ym {
  return d.toISOString().slice(0, 7);
}

export function addMonths(ym: Ym, n: number): Ym {
  const [y, m] = ym.split('-').map(Number);
  return ymOf(new Date(Date.UTC(y, m - 1 + n, 1)));
}

export function monthsBetween(from: Ym, to: Ym): Ym[] {
  const out: Ym[] = [];
  for (let ym = from; ym <= to && out.length < 240; ym = addMonths(ym, 1)) out.push(ym);
  return out;
}

export function lastDayOf(ym: Ym): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function monthLabel(ym: Ym, long = false): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-AU', { month: long ? 'long' : 'short', year: long ? 'numeric' : undefined, timeZone: 'UTC' });
}

// ── What the store sold ───────────────────────────────────────────────────────

export interface MonthSales { sales: number; orders: number }

/**
 * Store sales and order count for each month from `from` to `to`, from the
 * WooCommerce sales report. Months with no sales come back as zero: the store
 * answered, and the answer was nothing.
 */
export async function salesByMonth(from: Ym, to: Ym, creds: StoreCreds = storeCreds()): Promise<Record<Ym, MonthSales>> {
  if (!storeConnected(creds)) throw new Error('No store connected');
  // The store keeps its own clock, which can be a day ahead of this server's. Ask up to
  // tomorrow so the store's "today" is never cut off; days that have not happened are zero.
  const ahead = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const dateMax = lastDayOf(to) > ahead ? ahead : lastDayOf(to);
  const res = await fetch(
    `${creds.url}/wp-json/wc/v3/reports/sales?date_min=${from}-01&date_max=${dateMax}&consumer_key=${creds.key}&consumer_secret=${creds.secret}`,
    { next: { revalidate: 1800 }, signal: AbortSignal.timeout(25000) }
  );
  if (!res.ok) throw new Error(`The store answered ${res.status}`);
  const body = await res.json();
  const totals = (Array.isArray(body) ? body[0]?.totals : body?.totals) || {};
  const out: Record<Ym, MonthSales> = {};
  for (const ym of monthsBetween(from, to)) out[ym] = { sales: 0, orders: 0 };
  // The report groups by day for a short range and by month for a long one.
  for (const [k, v] of Object.entries<any>(totals)) {
    const ym = String(k).slice(0, 7);
    if (!out[ym]) continue;
    out[ym].sales += parseFloat(v?.sales || '0') || 0;
    out[ym].orders += Number(v?.orders || 0) || 0;
  }
  for (const ym of Object.keys(out)) out[ym].sales = Math.round(out[ym].sales * 100) / 100;
  return out;
}

/**
 * Sales and orders per day for a date range (dates as YYYY-MM-DD), from the
 * same report. Asked one calendar month at a time, because the report switches
 * to monthly totals once a range runs past three months.
 */
export async function salesByDay(dateMin: string, dateMax: string, creds: StoreCreds = storeCreds()): Promise<{ date: string; revenue: number; orders: number }[]> {
  if (!storeConnected(creds)) throw new Error('No store connected');
  const months = monthsBetween(dateMin.slice(0, 7), dateMax.slice(0, 7)).slice(-24);
  const chunks = await Promise.all(months.map(async ym => {
    const from = `${ym}-01` < dateMin ? dateMin : `${ym}-01`;
    const to = lastDayOf(ym) > dateMax ? dateMax : lastDayOf(ym);
    const res = await fetch(
      `${creds.url}/wp-json/wc/v3/reports/sales?date_min=${from}&date_max=${to}&consumer_key=${creds.key}&consumer_secret=${creds.secret}`,
      { next: { revalidate: 1800 }, signal: AbortSignal.timeout(25000) }
    );
    if (!res.ok) throw new Error(`The store answered ${res.status}`);
    const body = await res.json();
    const first = Array.isArray(body) ? body[0] : body;
    return Object.entries<any>(first?.totals || {})
      .filter(([date]) => /^\d{4}-\d{2}-\d{2}$/.test(date))
      .map(([date, v]) => ({ date, revenue: Math.round((parseFloat(v?.sales || '0') || 0) * 100) / 100, orders: Number(v?.orders || 0) || 0 }));
  }));
  return chunks.flat().sort((a, b) => a.date.localeCompare(b.date));
}

// ── Which channel the orders came from ────────────────────────────────────────

export interface ChannelRow { channel: string; revenue: number; orders: number }
export interface ChannelMonth {
  ym: Ym;
  /** False when the month had more orders than one pass will read. */
  complete: boolean;
  orders: number;
  revenue: number;
  channels: ChannelRow[];
  computedAt: string;
}

const PAGE_CAP = 80;          // 8,000 orders in one month
const PARALLEL = 3;
const CURRENT_TTL_MS = 60 * 60 * 1000;
const SETTLE_DAYS = 3;        // a closed month is final once read this long after it ended

function ensureCache(db: any) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS channel_month_cache (
      ym TEXT NOT NULL, channel TEXT NOT NULL, revenue REAL NOT NULL DEFAULT 0, orders INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (ym, channel)
    );
    CREATE TABLE IF NOT EXISTS channel_month_meta (
      ym TEXT PRIMARY KEY, complete INTEGER NOT NULL DEFAULT 1, orders INTEGER NOT NULL DEFAULT 0,
      revenue REAL NOT NULL DEFAULT 0, computed_at TEXT NOT NULL
    );
  `);
}

function readCache(db: any, ym: Ym): ChannelMonth | null {
  const meta = db.prepare('SELECT * FROM channel_month_meta WHERE ym = ?').get(ym) as any;
  if (!meta) return null;
  const computed = new Date(meta.computed_at).getTime();
  const settled = new Date(`${addMonths(ym, 1)}-01T00:00:00Z`).getTime() + SETTLE_DAYS * 86400000;
  const fresh = computed >= settled || Date.now() - computed < CURRENT_TTL_MS;
  if (!fresh) return null;
  const channels = db.prepare('SELECT channel, revenue, orders FROM channel_month_cache WHERE ym = ? ORDER BY revenue DESC').all(ym) as ChannelRow[];
  return { ym, complete: !!meta.complete, orders: meta.orders, revenue: meta.revenue, channels, computedAt: meta.computed_at };
}

async function ordersPage(creds: StoreCreds, ym: Ym, page: number): Promise<{ orders: any[]; pages: number }> {
  // No time zone on the dates, so the store reads them in its own time.
  const res = await fetch(
    `${creds.url}/wp-json/wc/v3/orders?status=completed,processing&after=${ym}-01T00:00:00&before=${addMonths(ym, 1)}-01T00:00:00` +
    `&per_page=100&page=${page}&orderby=id&order=asc&_fields=id,total,meta_data&consumer_key=${creds.key}&consumer_secret=${creds.secret}`,
    { cache: 'no-store', signal: AbortSignal.timeout(30000) }
  );
  if (!res.ok) throw new Error(`The store answered ${res.status}`);
  return { orders: await res.json(), pages: Number(res.headers.get('x-wp-totalpages') || 1) };
}

async function compute(db: any, creds: StoreCreds, ownHost: string, ym: Ym): Promise<ChannelMonth> {
  let overrides = new Map<number, any>();
  try {
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'attribution_overrides'").get()) {
      overrides = new Map((db.prepare('SELECT * FROM attribution_overrides').all() as any[]).map(o => [Number(o.order_id), o]));
    }
  } catch {}

  const byChannel = new Map<string, ChannelRow>();
  let orders = 0;
  let revenue = 0;
  const take = (list: any[]) => {
    for (const order of list) {
      let source = getMeta(order, '_wc_order_attribution_utm_source');
      let medium = getMeta(order, '_wc_order_attribution_utm_medium');
      let campaign = getMeta(order, '_wc_order_attribution_utm_campaign');
      const referrer = getMeta(order, '_wc_order_attribution_referrer');
      const o = overrides.get(Number(order.id));
      if (o) {
        if (o.utm_source) source = o.utm_source;
        if (o.utm_medium) medium = o.utm_medium;
        if (o.utm_campaign) campaign = o.utm_campaign;
      }
      if (source === 'ig') { source = 'instagram'; medium = 'paid'; }
      const channel = o?.channel || mapChannel(source, medium, campaign, referrer, ownHost).channel;
      const total = parseFloat(order.total || '0') || 0;
      const row = byChannel.get(channel) || { channel, revenue: 0, orders: 0 };
      row.revenue += total;
      row.orders += 1;
      byChannel.set(channel, row);
      orders += 1;
      revenue += total;
    }
  };

  const first = await ordersPage(creds, ym, 1);
  take(first.orders);
  const pages = Math.min(first.pages, PAGE_CAP);
  for (let p = 2; p <= pages; p += PARALLEL) {
    const batch = [];
    for (let q = p; q < p + PARALLEL && q <= pages; q++) batch.push(ordersPage(creds, ym, q));
    for (const r of await Promise.all(batch)) take(r.orders);
  }

  const result: ChannelMonth = {
    ym,
    complete: first.pages <= PAGE_CAP,
    orders,
    revenue: Math.round(revenue * 100) / 100,
    channels: Array.from(byChannel.values()).map(c => ({ ...c, revenue: Math.round(c.revenue * 100) / 100 })).sort((a, b) => b.revenue - a.revenue),
    computedAt: new Date().toISOString(),
  };

  db.transaction(() => {
    db.prepare('DELETE FROM channel_month_cache WHERE ym = ?').run(ym);
    const ins = db.prepare('INSERT INTO channel_month_cache (ym, channel, revenue, orders) VALUES (?,?,?,?)');
    for (const c of result.channels) ins.run(ym, c.channel, c.revenue, c.orders);
    db.prepare('INSERT OR REPLACE INTO channel_month_meta (ym, complete, orders, revenue, computed_at) VALUES (?,?,?,?,?)')
      .run(ym, result.complete ? 1 : 0, result.orders, result.revenue, result.computedAt);
  })();
  return result;
}

// One month at a time per website, so a first load never floods the customer's store.
const inflight = new Map<string, Promise<ChannelMonth>>();
const queues = new Map<number, Promise<unknown>>();

/**
 * Attributed revenue by channel for one month. Returns null when the answer is
 * not ready within `waitMs`: the work carries on in the background and the next
 * load has it. Throws when the store cannot be read.
 */
export async function channelMonth(ym: Ym, waitMs: number): Promise<ChannelMonth | null> {
  const creds = storeCreds();
  if (!storeConnected(creds)) throw new Error('No store connected');
  const db = getDb();
  const account = currentAccountId();
  const ownHost = cleanDomain(siteUrl()).split('.')[0];
  ensureCache(db);

  const cached = readCache(db, ym);
  if (cached) return cached;

  const key = `${account}:${ym}`;
  let job = inflight.get(key);
  if (!job) {
    const prev = queues.get(account) || Promise.resolve();
    job = prev.catch(() => {}).then(() => compute(db, creds, ownHost, ym));
    inflight.set(key, job);
    queues.set(account, job);
    job.catch(e => console.error(`[channels] ${ym} failed:`, e?.message)).finally(() => inflight.delete(key));
  }
  if (waitMs <= 0) return null;
  return Promise.race([
    job,
    new Promise<null>(resolve => setTimeout(() => resolve(null), waitMs)),
  ]);
}

/** Start several months in the background and return what is ready within the wait. Newest first. */
export async function channelMonths(yms: Ym[], waitMs: number): Promise<Record<Ym, ChannelMonth | null>> {
  const started = Date.now();
  const order = [...yms].sort().reverse();
  // Queue every month now so the background work covers all of them.
  const jobs = order.map(ym => channelMonth(ym, Math.max(1, waitMs - (Date.now() - started))).catch(() => null));
  const done = await Promise.all(jobs);
  const out: Record<Ym, ChannelMonth | null> = {};
  order.forEach((ym, i) => { out[ym] = done[i]; });
  return out;
}
