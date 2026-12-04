/**
 * Live readers for stores that can be read without a person: WooCommerce (the
 * website's own connected store, or another WooCommerce store with its own
 * keys) and Gumroad.
 *
 * Everything here reads totals only. No customer names, emails or addresses
 * are asked for or kept.
 *
 * Nothing here estimates. A store that cannot be read throws, and the screen
 * says so.
 */
import { safeFetch } from './safe-fetch';
import { lastDayOf, monthsBetween } from './store-sales';

export interface WooCreds { url: string; key: string; secret: string }
export interface DayRow { date: string; gross: number; orders: number; units: number }
export interface ProductRow { externalId: string; name: string; sku: string; units: number; gross: number }

const TTL_MS = 15 * 60 * 1000;
const cache = new Map<string, { at: number; value: any }>();

function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return Promise.resolve(hit.value as T);
  return load().then(value => {
    cache.set(key, { at: Date.now(), value });
    if (cache.size > 500) for (const [k, v] of cache) if (Date.now() - v.at > TTL_MS) cache.delete(k);
    return value;
  });
}

/** Forget what was read for one store (after its keys or address change). */
export function forgetStore(scope: string) {
  for (const k of cache.keys()) if (k.startsWith(`${scope}|`)) cache.delete(k);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * One GET to a WooCommerce store. `trusted` is the website's own connected
 * store (saved by an admin under Connections). Any other address is fetched
 * through safeFetch, which refuses private and internal hosts.
 */
async function wooGet(creds: WooCreds, path: string, params: Record<string, string>, trusted: boolean): Promise<any> {
  const qs = new URLSearchParams({ ...params, consumer_key: creds.key, consumer_secret: creds.secret });
  const url = `${creds.url.replace(/\/+$/, '')}/wp-json/${path}?${qs}`;
  const init: RequestInit = { cache: 'no-store', signal: AbortSignal.timeout(25000), headers: { Accept: 'application/json' } };
  const res = trusted ? await fetch(url, init) : await safeFetch(url, init);
  if (res.status === 401 || res.status === 403) throw new Error('The store refused the keys.');
  if (res.status === 404) throw new Error('The store has no WooCommerce API at that address.');
  if (!res.ok) throw new Error(`The store answered ${res.status}.`);
  const text = await res.text();
  try { return JSON.parse(text); } catch { throw new Error('The store did not answer with WooCommerce data.'); }
}

/**
 * Sales, orders and items sold per day, from the WooCommerce sales report
 * (the same figures WooCommerce shows under Reports). Asked one calendar month
 * at a time: the report switches to monthly totals on a long range.
 */
export function wooDaily(scope: string, creds: WooCreds, from: string, to: string, trusted: boolean): Promise<DayRow[]> {
  return cached(`${scope}|daily|${from}|${to}`, async () => {
    const months = monthsBetween(from.slice(0, 7), to.slice(0, 7)).slice(-24);
    const out: DayRow[] = [];
    // Three months at a time, so a long range never floods the store.
    for (let i = 0; i < months.length; i += 3) {
      const chunk = await Promise.all(months.slice(i, i + 3).map(async ym => {
        const a = `${ym}-01` < from ? from : `${ym}-01`;
        const b = lastDayOf(ym) > to ? to : lastDayOf(ym);
        const body = await wooGet(creds, 'wc/v3/reports/sales', { date_min: a, date_max: b }, trusted);
        const first = Array.isArray(body) ? body[0] : body;
        return Object.entries<any>(first?.totals || {})
          .filter(([date]) => /^\d{4}-\d{2}-\d{2}$/.test(date))
          .map(([date, v]) => ({
            date,
            gross: round2(parseFloat(v?.sales || '0') || 0),
            orders: Number(v?.orders || 0) || 0,
            units: Number(v?.items || 0) || 0,
          }));
      }));
      out.push(...chunk.flat());
    }
    return out.sort((x, y) => x.date.localeCompare(y.date));
  });
}

/**
 * Best selling products in a date range, from WooCommerce Analytics. Older
 * stores without Analytics throw; the screen then shows totals with no
 * product breakdown.
 */
export function wooTopProducts(scope: string, creds: WooCreds, from: string, to: string, trusted: boolean, limit = 25): Promise<ProductRow[]> {
  return cached(`${scope}|products|${from}|${to}|${limit}`, async () => {
    const body = await wooGet(creds, 'wc-analytics/reports/products', {
      after: `${from}T00:00:00`, before: `${to}T23:59:59`, orderby: 'net_revenue', order: 'desc',
      per_page: String(limit), extended_info: 'true',
    }, trusted);
    if (!Array.isArray(body)) throw new Error('The store has no product report.');
    return body.map((r: any) => ({
      externalId: String(r?.product_id ?? ''),
      name: String(r?.extended_info?.name || `Product ${r?.product_id ?? ''}`).slice(0, 200),
      sku: String(r?.extended_info?.sku || '').slice(0, 80),
      units: Number(r?.items_sold || 0) || 0,
      gross: round2(Number(r?.net_revenue || 0) || 0),
    })).filter(r => r.units > 0 || r.gross !== 0);
  });
}

/** The currency the store sells in, e.g. AUD. '' when the store will not say. */
export async function wooCurrency(creds: WooCreds, trusted: boolean): Promise<string> {
  try {
    const body = await wooGet(creds, 'wc/v3/data/currencies/current', {}, trusted);
    const code = String(body?.code || '').toUpperCase();
    return /^[A-Z]{3}$/.test(code) ? code : '';
  } catch {
    return '';
  }
}

/** A quick read that proves the keys work. Throws with a plain reason when they do not. */
export async function wooCheck(creds: WooCreds, trusted: boolean): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  await wooGet(creds, 'wc/v3/reports/sales', { date_min: today, date_max: today }, trusted);
}

export interface WooProduct { externalId: string; name: string; sku: string; price: number | null; parentExternalId: string }

/** The store's published products, parents only, newest first. Capped so a huge shop cannot stall the page. */
export async function wooProducts(creds: WooCreds, trusted: boolean, cap = 500): Promise<{ products: WooProduct[]; more: boolean }> {
  const products: WooProduct[] = [];
  let more = false;
  for (let page = 1; page <= Math.ceil(cap / 100); page++) {
    const body = await wooGet(creds, 'wc/v3/products', {
      status: 'publish', per_page: '100', page: String(page), orderby: 'date', order: 'desc', _fields: 'id,name,sku,price,parent_id',
    }, trusted);
    if (!Array.isArray(body) || !body.length) break;
    for (const p of body) {
      const price = parseFloat(p?.price);
      products.push({
        externalId: String(p?.id ?? ''), name: String(p?.name || '').slice(0, 200), sku: String(p?.sku || '').slice(0, 80),
        price: Number.isFinite(price) ? price : null, parentExternalId: p?.parent_id ? String(p.parent_id) : '',
      });
    }
    if (body.length < 100) break;
    if (page === Math.ceil(cap / 100)) more = true;
  }
  return { products, more };
}

// ── Gumroad ───────────────────────────────────────────────────────────────────

const GUMROAD = 'https://api.gumroad.com/v2';

async function gumroadGet(token: string, path: string, params: Record<string, string>): Promise<any> {
  const res = await fetch(`${GUMROAD}${path}?${new URLSearchParams(params)}`, {
    cache: 'no-store', signal: AbortSignal.timeout(20000),
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  if (res.status === 401 || res.status === 403) throw new Error('Gumroad refused the access token.');
  if (res.status === 429) throw new Error('Gumroad asked us to slow down. Try again in a minute.');
  if (!res.ok) throw new Error(`Gumroad answered ${res.status}.`);
  const body = await res.json().catch(() => null);
  if (!body || body.success === false) throw new Error(String(body?.message || 'Gumroad did not answer with sales data.').slice(0, 200));
  return body;
}

/** Proves the token works. Reads nothing we keep. */
export async function gumroadCheck(token: string): Promise<void> {
  await gumroadGet(token, '/user', {});
}

export interface GumroadSale { id: string; day: string; product: string; units: number; gross: number; fees: number; refunded: boolean }

/**
 * Sales created from `after` to `before` (YYYY-MM-DD, both optional), newest
 * first, one page at a time. Stops at `maxPages` or the deadline and says
 * whether there was more to read.
 */
export async function gumroadSales(token: string, range: { after?: string; before?: string }, maxPages: number, deadline: number): Promise<{ sales: GumroadSale[]; more: boolean }> {
  const sales: GumroadSale[] = [];
  let pageKey = '';
  for (let page = 0; page < maxPages; page++) {
    if (Date.now() > deadline) return { sales, more: true };
    const params: Record<string, string> = {};
    if (range.after) params.after = range.after;
    if (range.before) params.before = range.before;
    if (pageKey) params.page_key = pageKey;
    const body = await gumroadGet(token, '/sales', params);
    for (const s of Array.isArray(body.sales) ? body.sales : []) {
      const day = String(s?.created_at || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !s?.id) continue;
      sales.push({
        id: String(s.id).slice(0, 120),
        day,
        product: String(s.product_name || '').slice(0, 200),
        units: Math.max(1, Number(s.quantity || 1) || 1),
        gross: round2((Number(s.price || 0) || 0) / 100),
        fees: round2((Number(s.gumroad_fee || 0) || 0) / 100),
        refunded: !!(s.refunded || s.chargedback),
      });
    }
    pageKey = String(body.next_page_key || '');
    if (!pageKey) return { sales, more: false };
  }
  return { sales, more: true };
}
