/**
 * Ecommerce → Stores: every place a website sells, the products it sells
 * there, and what each place sold.
 *
 *   stores            one row per store. One of them is the main store.
 *   catalog_products  the website's products and sub products (parent_id).
 *   store_listings    which product is on which store (planned, live, paused).
 *   store_sales       sales typed in, imported from a report, or synced.
 *
 * Everything lives in the website's own database, so the website switcher
 * switches it. A store's secret keys go in api_keys and are never sent to a
 * page.
 *
 * Nothing here is sample data and nothing is estimated: a store with no sales
 * source shows no sales.
 */
import { getDb, currentAccountId } from './db';
import { cleanLink } from './ecommerce';
import { siteUrl, storeCreds } from './account';
import { storeConnected } from './store-sales';
import { assertPublicHttpsUrl, UnsafeUrlError } from './safe-fetch';
import {
  CURRENCIES, CUSTOM_PLATFORM, LISTING_STATUSES, PRODUCT_KINDS, STORE_GROUPS, STORE_PLATFORMS, STORE_STATUSES,
  isProductKind, isStorePlatform, storeGroupOf, storePlatformOf, type ProductKind,
} from './store-platforms';
import {
  forgetStore, gumroadCheck, gumroadSales, wooCheck, wooCurrency, wooDaily, wooProducts, wooTopProducts,
  type DayRow, type ProductRow, type WooCreds,
} from './stores-live';

// ── Schema ────────────────────────────────────────────────────────────────────

const ready = new WeakSet<object>();

function db(): any {
  const d = getDb();
  if (ready.has(d)) return d;
  d.exec(`
    CREATE TABLE IF NOT EXISTS stores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      platform TEXT NOT NULL,
      custom_name TEXT NOT NULL DEFAULT '',
      custom_group TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL DEFAULT '',
      is_main INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Planned',
      store_url TEXT NOT NULL DEFAULT '',
      admin_url TEXT NOT NULL DEFAULT '',
      account_ref TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL DEFAULT 'USD',
      fee_pct REAL NOT NULL DEFAULT 0,
      connection TEXT NOT NULL DEFAULT '',
      conn_url TEXT NOT NULL DEFAULT '',
      last_sync TEXT,
      last_sync_note TEXT NOT NULL DEFAULT '',
      backfill_before TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS catalog_products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parent_id INTEGER,
      name TEXT NOT NULL,
      sku TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'physical',
      price REAL,
      source TEXT NOT NULL DEFAULT 'typed',
      external_id TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS store_listings (
      store_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'planned',
      url TEXT NOT NULL DEFAULT '',
      price REAL,
      updated_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (store_id, product_id)
    );
    CREATE TABLE IF NOT EXISTS store_sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      store_id INTEGER NOT NULL,
      day TEXT NOT NULL,
      product_id INTEGER,
      product_name TEXT NOT NULL DEFAULT '',
      order_ref TEXT NOT NULL DEFAULT '',
      units INTEGER NOT NULL DEFAULT 1,
      gross REAL NOT NULL DEFAULT 0,
      fees REAL NOT NULL DEFAULT 0,
      refunded INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'typed',
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS store_sales_ref ON store_sales (store_id, order_ref, product_name) WHERE order_ref <> '';
    CREATE INDEX IF NOT EXISTS store_sales_day ON store_sales (store_id, day);
  `);
  ready.add(d);
  return d;
}

// ── Small helpers ─────────────────────────────────────────────────────────────

const round2 = (n: number) => Math.round(n * 100) / 100;
const clip = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v));
export const today = () => new Date().toISOString().slice(0, 10);
export const daysAgo = (n: number, from = today()) => new Date(Date.parse(`${from}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10);

function amount(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v ?? '').trim();
  if (!s) return null;
  const negative = /^\(.*\)$/.test(s) || /^-/.test(s) || /-$/.test(s);
  s = s.replace(/[^0-9.,]/g, '');
  if (!s) return null;
  // 1.234,56 (European) vs 1,234.56
  if (/,\d{1,2}$/.test(s) && !/\.\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = parseFloat(s);
  return Number.isFinite(n) ? (negative ? -n : n) : null;
}

function keyGet(service: string): string {
  return (db().prepare('SELECT key_value FROM api_keys WHERE service = ?').get(service) as any)?.key_value || '';
}
function keySet(service: string, value: string) {
  db().prepare("INSERT INTO api_keys (service, key_name, key_value) VALUES (?, ?, ?) ON CONFLICT(service) DO UPDATE SET key_value = excluded.key_value, updated_at = datetime('now')")
    .run(service, service, value);
}
function keyDrop(storeId: number) {
  db().prepare("DELETE FROM api_keys WHERE service LIKE ? ESCAPE '\\'").run(`store\\_${storeId}\\_%`);
}
// Names end in key / secret / token on purpose: Admin → Connections masks those.
const K = {
  wcKey: (id: number) => `store_${id}_wc_key`,
  wcSecret: (id: number) => `store_${id}_wc_secret`,
  gumroad: (id: number) => `store_${id}_gumroad_token`,
};

const scopeOf = (storeId: number) => `${currentAccountId()}:${storeId}`;

export interface StoreRow {
  id: number; platform: string; custom_name: string; custom_group: string; name: string; is_main: number; status: string;
  store_url: string; admin_url: string; account_ref: string; currency: string; fee_pct: number; connection: string; conn_url: string;
  last_sync: string | null; last_sync_note: string; backfill_before: string; notes: string; created_at: string;
}

function getStore(id: number): StoreRow | null {
  return (db().prepare('SELECT * FROM stores WHERE id = ?').get(id) as StoreRow) || null;
}

/** What a page is allowed to know about a store. No keys. */
function publicStore(s: StoreRow) {
  const p = storePlatformOf(s.platform, s.custom_name, s.custom_group);
  const g = storeGroupOf(p.group);
  const listings = db().prepare("SELECT SUM(status = 'live') AS live, SUM(status = 'planned') AS planned, COUNT(*) AS total FROM store_listings WHERE store_id = ?").get(s.id) as any;
  const rows = db().prepare('SELECT COUNT(*) AS n, MAX(day) AS last FROM store_sales WHERE store_id = ?').get(s.id) as any;
  return {
    id: s.id, platform: s.platform, platformName: p.name, group: g.id, groupLabel: g.label, color: g.color,
    name: s.name || p.name, isMain: !!s.is_main, status: s.status,
    storeUrl: s.store_url, adminUrl: s.admin_url, sellerUrl: s.admin_url || p.url, accountRef: s.account_ref, idLabel: p.idLabel,
    currency: s.currency, feePct: s.fee_pct, notes: s.notes,
    connection: s.connection, connUrl: s.conn_url, canConnect: p.connect || '',
    lastSync: s.last_sync, lastSyncNote: s.last_sync_note,
    source: s.connection ? 'live' : rows.n ? 'rows' : 'none',
    salesRows: rows.n || 0, lastSaleDay: rows.last || null,
    listingsLive: listings.live || 0, listingsPlanned: listings.planned || 0, listingsTotal: listings.total || 0,
    custom: s.platform === CUSTOM_PLATFORM,
  };
}
export type PublicStore = ReturnType<typeof publicStore>;

// ── Stores ────────────────────────────────────────────────────────────────────

export function listStores(): PublicStore[] {
  return (db().prepare('SELECT * FROM stores ORDER BY is_main DESC, id').all() as StoreRow[]).map(publicStore);
}

export function storeCatalogue() {
  return {
    groups: STORE_GROUPS,
    platforms: STORE_PLATFORMS.map(p => ({ key: p.key, name: p.name, group: p.group, connect: p.connect || '' })),
    statuses: STORE_STATUSES,
    currencies: CURRENCIES,
    kinds: Object.entries(PRODUCT_KINDS).map(([key, v]) => ({ key, label: v.label, short: v.short })),
  };
}

function defaultCurrency(): string {
  const main = db().prepare('SELECT currency FROM stores WHERE is_main = 1').get() as any;
  return main?.currency || 'USD';
}

/** Can the website's own connected WooCommerce store become the main store in one click? */
export function connectedStoreOffer(): { url: string } | null {
  if (!storeConnected()) return null;
  if (db().prepare("SELECT 1 FROM stores WHERE connection = 'site-woocommerce'").get()) return null;
  return { url: siteUrl() };
}

export async function useConnectedStore(): Promise<{ id?: number; error?: string }> {
  if (!storeConnected()) return { error: 'This website has no WooCommerce store connected. Add it under Settings → Connections first.' };
  const d = db();
  const existing = d.prepare("SELECT id FROM stores WHERE connection = 'site-woocommerce'").get() as any;
  if (existing) return { id: existing.id };
  const currency = (await wooCurrency(storeCreds(), true)) || defaultCurrency();
  const hasMain = !!d.prepare('SELECT 1 FROM stores WHERE is_main = 1').get();
  const host = siteUrl().replace(/^https?:\/\//, '');
  const info = d.prepare(`INSERT INTO stores (platform, name, is_main, status, store_url, admin_url, currency, connection)
    VALUES ('woocommerce', ?, ?, 'Live', ?, ?, ?, 'site-woocommerce')`)
    .run(host, hasMain ? 0 : 1, siteUrl(), `${siteUrl()}/wp-admin/admin.php?page=wc-admin`, currency);
  return { id: Number(info.lastInsertRowid) };
}

/** Add one store per platform picked, plus an optional custom one. New stores start as Planned. */
export function addStores(body: any): { ids?: number[]; error?: string } {
  const d = db();
  const keys: string[] = Array.isArray(body.platforms) ? body.platforms.filter((k: unknown) => isStorePlatform(k) && k !== CUSTOM_PLATFORM).slice(0, 60) : [];
  const customName = clip(body.customName, 80);
  if (!keys.length && !customName) return { error: 'Pick at least one place to sell.' };
  if (d.prepare('SELECT COUNT(*) AS n FROM stores').get().n + keys.length > 400) return { error: 'That is more stores than one website can hold (400).' };
  const currency = defaultCurrency();
  const status = (STORE_STATUSES as readonly string[]).includes(body.status) ? body.status : 'Planned';
  let makeMain = !!body.main && !d.prepare('SELECT 1 FROM stores WHERE is_main = 1').get();
  const ids: number[] = [];
  const insert = d.prepare('INSERT INTO stores (platform, custom_name, custom_group, name, is_main, status, currency) VALUES (?,?,?,?,?,?,?)');
  d.transaction(() => {
    for (const key of keys) {
      const p = storePlatformOf(key);
      const n = d.prepare('SELECT COUNT(*) AS n FROM stores WHERE platform = ?').get(key).n as number;
      ids.push(Number(insert.run(key, '', '', n ? `${p.name} ${n + 1}` : p.name, makeMain ? 1 : 0, status, currency).lastInsertRowid));
      makeMain = false;
    }
    if (customName) {
      const group = STORE_GROUPS.some(g => g.id === body.customGroup) ? body.customGroup : 'own';
      ids.push(Number(insert.run(CUSTOM_PLATFORM, customName, group, customName, makeMain ? 1 : 0, status, currency).lastInsertRowid));
    }
  })();
  return { ids };
}

export function updateStore(id: number, b: any): { ok?: true; error?: string } {
  const d = db();
  const s = getStore(id);
  if (!s) return { error: 'No such store.' };
  const sets: string[] = []; const vals: any[] = [];
  const set = (col: string, v: any) => { sets.push(`${col} = ?`); vals.push(v); };
  if (b.name !== undefined) { const v = clip(b.name, 120); if (!v) return { error: 'Give the store a name.' }; set('name', v); }
  if (b.status !== undefined) { if (!(STORE_STATUSES as readonly string[]).includes(b.status)) return { error: 'Unknown status.' }; set('status', b.status); }
  if (b.storeUrl !== undefined) set('store_url', cleanLink(b.storeUrl));
  if (b.adminUrl !== undefined) set('admin_url', cleanLink(b.adminUrl));
  if (b.accountRef !== undefined) set('account_ref', clip(b.accountRef, 120));
  if (b.notes !== undefined) set('notes', clip(b.notes, 4000));
  if (b.currency !== undefined) { const c = clip(b.currency, 3).toUpperCase(); if (!/^[A-Z]{3}$/.test(c)) return { error: 'Currency is three letters, like USD.' }; set('currency', c); }
  if (b.feePct !== undefined) { const f = amount(b.feePct) ?? 0; if (f < 0 || f > 90) return { error: 'The fee is a percentage between 0 and 90.' }; set('fee_pct', f); }
  if (b.customName !== undefined && s.platform === CUSTOM_PLATFORM) { const v = clip(b.customName, 80); if (v) set('custom_name', v); }
  if (b.customGroup !== undefined && s.platform === CUSTOM_PLATFORM && STORE_GROUPS.some(g => g.id === b.customGroup)) set('custom_group', b.customGroup);
  d.transaction(() => {
    if (b.isMain === true) { d.prepare('UPDATE stores SET is_main = 0').run(); set('is_main', 1); }
    if (b.isMain === false) set('is_main', 0);
    if (sets.length) d.prepare(`UPDATE stores SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
  })();
  return { ok: true };
}

export function removeStore(id: number): boolean {
  const d = db();
  if (!getStore(id)) return false;
  d.transaction(() => {
    d.prepare('DELETE FROM store_listings WHERE store_id = ?').run(id);
    d.prepare('DELETE FROM store_sales WHERE store_id = ?').run(id);
    keyDrop(id);
    d.prepare('DELETE FROM stores WHERE id = ?').run(id);
  })();
  forgetStore(scopeOf(id));
  return true;
}

// ── Connections ───────────────────────────────────────────────────────────────

function wooCredsFor(s: StoreRow): { creds: WooCreds; trusted: boolean } | null {
  if (s.connection === 'site-woocommerce') {
    const creds = storeCreds();
    return storeConnected(creds) ? { creds, trusted: true } : null;
  }
  if (s.connection === 'woocommerce') {
    const creds = { url: s.conn_url, key: keyGet(K.wcKey(s.id)), secret: keyGet(K.wcSecret(s.id)) };
    return creds.url && creds.key && creds.secret ? { creds, trusted: false } : null;
  }
  return null;
}

/**
 * Connect a store so its sales are read live.
 *   site-woocommerce  the WooCommerce store saved under Settings → Connections
 *   woocommerce       another WooCommerce store: address + read-only keys
 *   gumroad           a Gumroad access token
 *   ''                disconnect (keys are deleted; synced sales stay)
 * The keys are tried before they are saved.
 */
export async function saveConnection(id: number, b: any): Promise<{ ok?: true; error?: string; currency?: string }> {
  const d = db();
  const s = getStore(id);
  if (!s) return { error: 'No such store.' };
  const type = String(b.type || '');
  const finish = (connection: string, connUrl: string, extra = '') => {
    d.prepare(`UPDATE stores SET connection = ?, conn_url = ?, last_sync = NULL, last_sync_note = '', backfill_before = ''${extra} WHERE id = ?`).run(connection, connUrl, id);
    forgetStore(scopeOf(id));
  };

  if (type === '') {
    keyDrop(id);
    finish('', '');
    return { ok: true };
  }
  if (type === 'site-woocommerce') {
    if (!storeConnected()) return { error: 'This website has no WooCommerce store connected under Settings → Connections.' };
    const other = d.prepare("SELECT id FROM stores WHERE connection = 'site-woocommerce' AND id <> ?").get(id) as any;
    if (other) return { error: 'Another store here already uses the website\'s WooCommerce connection.' };
    keyDrop(id);
    finish('site-woocommerce', '');
    const currency = await wooCurrency(storeCreds(), true);
    if (currency) d.prepare('UPDATE stores SET currency = ? WHERE id = ?').run(currency, id);
    return { ok: true, currency };
  }
  if (type === 'woocommerce') {
    const url = cleanLink(b.url).replace(/\/+$/, '');
    const key = clip(b.key, 200) || keyGet(K.wcKey(id));
    const secret = clip(b.secret, 200) || keyGet(K.wcSecret(id));
    if (!url) return { error: 'Enter the store address.' };
    if (!/^ck_/.test(key) || !/^cs_/.test(secret)) return { error: 'Enter the consumer key (starts ck_) and the consumer secret (starts cs_).' };
    try {
      await assertPublicHttpsUrl(url);
      await wooCheck({ url, key, secret }, false);
    } catch (e: any) {
      return { error: e instanceof UnsafeUrlError ? `That address cannot be used: ${e.message}.` : e?.message || 'The store could not be read.' };
    }
    keySet(K.wcKey(id), key); keySet(K.wcSecret(id), secret);
    finish('woocommerce', url);
    const currency = await wooCurrency({ url, key, secret }, false);
    if (currency) d.prepare('UPDATE stores SET currency = ? WHERE id = ?').run(currency, id);
    return { ok: true, currency };
  }
  if (type === 'gumroad') {
    const token = clip(b.token, 300);
    if (token.length < 20) return { error: 'Paste the Gumroad access token.' };
    try { await gumroadCheck(token); } catch (e: any) { return { error: e?.message || 'Gumroad could not be read.' }; }
    keySet(K.gumroad(id), token);
    finish('gumroad', '');
    return { ok: true };
  }
  return { error: 'Unknown connection.' };
}

const syncing = new Set<string>();

/** Pull new Gumroad sales into store_sales. Safe to press twice: a sale is kept once. */
export async function syncStore(id: number): Promise<{ added?: number; updated?: number; more?: boolean; error?: string }> {
  const d = db();
  const s = getStore(id);
  if (!s) return { error: 'No such store.' };
  if (s.connection !== 'gumroad') return { error: 'This store has nothing to sync. WooCommerce stores are read live.' };
  const token = keyGet(K.gumroad(id));
  if (!token) return { error: 'The Gumroad access token is missing. Add it under Settings.' };
  const lock = scopeOf(id);
  if (syncing.has(lock)) return { error: 'A sync is already running for this store.' };
  syncing.add(lock);
  try {
    const deadline = Date.now() + 45000;
    const newest = (d.prepare("SELECT MAX(day) AS day FROM store_sales WHERE store_id = ? AND source = 'gumroad'").get(id) as any)?.day as string | null;
    const start = daysAgo(730);
    const upsert = d.prepare(`INSERT INTO store_sales (store_id, day, product_id, product_name, order_ref, units, gross, fees, refunded, source)
      VALUES (?,?,?,?,?,?,?,?,?, 'gumroad')
      ON CONFLICT(store_id, order_ref, product_name) WHERE order_ref <> '' DO UPDATE SET refunded = excluded.refunded, gross = excluded.gross, fees = excluded.fees`);
    const known = d.prepare('SELECT 1 FROM store_sales WHERE store_id = ? AND order_ref = ? AND product_name = ?');
    let added = 0, updated = 0;
    // Gumroad answers newest first. A pass that stops early leaves everything older than its oldest sale unread.
    const run = async (range: { after: string; before?: string }) => {
      const got = await gumroadSales(token, range, 120, deadline);
      d.transaction(() => {
        for (const sale of got.sales) {
          const had = !!known.get(id, sale.id, sale.product);
          upsert.run(id, sale.day, matchProduct(sale.product, ''), sale.product, sale.id, sale.units, sale.gross, sale.fees, sale.refunded ? 1 : 0);
          if (had) updated++; else added++;
        }
      })();
      const oldest = got.sales.length ? got.sales[got.sales.length - 1].day : '';
      return { more: got.more, unreadBefore: got.more && oldest ? daysAgo(-1, oldest) : '' };
    };
    let backfill = s.backfill_before;
    const first = await run({ after: newest ? daysAgo(3, newest) : start });
    let more = first.more;
    if (first.unreadBefore) backfill = first.unreadBefore;
    else if (!first.more && backfill) {
      const second = await run({ after: start, before: backfill });
      backfill = second.unreadBefore || (second.more ? backfill : '');
      more = second.more;
    }
    const note = more ? 'There are older sales still to read. Press Sync again.' : '';
    d.prepare('UPDATE stores SET last_sync = ?, last_sync_note = ?, backfill_before = ? WHERE id = ?').run(new Date().toISOString(), note, more ? backfill : '', id);
    return { added, updated, more };
  } catch (e: any) {
    const note = String(e?.message || 'The sync failed.').slice(0, 200);
    d.prepare('UPDATE stores SET last_sync = ?, last_sync_note = ? WHERE id = ?').run(new Date().toISOString(), note, id);
    return { error: note };
  } finally {
    syncing.delete(lock);
  }
}

// ── Products ──────────────────────────────────────────────────────────────────

export interface ProductRec { id: number; parent_id: number | null; name: string; sku: string; kind: string; price: number | null; source: string; external_id: string; notes: string }

export function listProducts(): ProductRec[] {
  const rows = db().prepare('SELECT id, parent_id, name, sku, kind, price, source, external_id, notes FROM catalog_products ORDER BY name COLLATE NOCASE').all() as ProductRec[];
  // Parents first, each followed by its sub products.
  const kids = new Map<number, ProductRec[]>();
  const ids = new Set(rows.map(r => r.id));
  for (const r of rows) if (r.parent_id && ids.has(r.parent_id)) kids.set(r.parent_id, [...(kids.get(r.parent_id) || []), r]);
  const out: ProductRec[] = [];
  for (const r of rows) {
    if (r.parent_id && ids.has(r.parent_id)) continue;
    out.push(r, ...(kids.get(r.id) || []));
  }
  return out;
}

function matchProduct(name: string, sku: string): number | null {
  const d = db();
  if (sku) {
    const bySku = d.prepare("SELECT id FROM catalog_products WHERE sku <> '' AND lower(sku) = lower(?) LIMIT 1").get(sku) as any;
    if (bySku) return bySku.id;
  }
  if (!name) return null;
  const byName = d.prepare('SELECT id FROM catalog_products WHERE lower(name) = lower(?) LIMIT 1').get(name) as any;
  return byName?.id ?? null;
}

const MAX_PRODUCTS = 5000;

/**
 * Add products. Either one (`name`, `sku`, `price`, `kind`, `parentId`) or
 * many pasted as lines: "Name, SKU, Price". A line that starts with a dash or
 * a tab is a sub product of the line above it.
 */
export function addProducts(b: any): { added?: number; skipped?: number; error?: string } {
  const d = db();
  const kind: ProductKind = isProductKind(b.kind) ? b.kind : 'physical';
  const count = () => d.prepare('SELECT COUNT(*) AS n FROM catalog_products').get().n as number;
  const exists = d.prepare('SELECT id FROM catalog_products WHERE lower(name) = lower(?) AND COALESCE(parent_id, 0) = ?');
  const insert = d.prepare("INSERT INTO catalog_products (parent_id, name, sku, kind, price, source) VALUES (?,?,?,?,?, 'typed')");

  if (typeof b.lines === 'string') {
    const lines = b.lines.split(/\r?\n/).slice(0, 2000);
    let added = 0, skipped = 0, parent: number | null = null;
    if (count() + lines.length > MAX_PRODUCTS) return { error: `A website can hold ${MAX_PRODUCTS} products.` };
    d.transaction(() => {
      for (const raw of lines) {
        if (!raw.trim()) continue;
        const sub = /^(\s*[-–•*]\s+|\t|\s{2,})/.test(raw) && parent !== null;
        const cells = raw.replace(/^\s*[-–•*]\s+/, '').split(/\t|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c: string) => c.trim().replace(/^"|"$/g, ''));
        const name = clip(cells[0], 200);
        if (!name) continue;
        const parentId = sub ? parent : null;
        const had = exists.get(name, parentId || 0) as any;
        if (had) { skipped++; if (!sub) parent = had.id; continue; }
        const id = Number(insert.run(parentId, name, clip(cells[1], 80), kind, amount(cells[2])).lastInsertRowid);
        if (!sub) parent = id;
        added++;
      }
    })();
    if (!added && !skipped) return { error: 'Type at least one product name.' };
    return { added, skipped };
  }

  const name = clip(b.name, 200);
  if (!name) return { error: 'Give the product a name.' };
  if (count() >= MAX_PRODUCTS) return { error: `A website can hold ${MAX_PRODUCTS} products.` };
  let parentId: number | null = null;
  if (b.parentId) {
    const parent = d.prepare('SELECT id, parent_id FROM catalog_products WHERE id = ?').get(Number(b.parentId)) as any;
    if (!parent) return { error: 'No such product to put it under.' };
    parentId = parent.parent_id || parent.id; // one level deep
  }
  if (exists.get(name, parentId || 0)) return { error: 'That product is already in the list.' };
  insert.run(parentId, name, clip(b.sku, 80), kind, amount(b.price));
  return { added: 1 };
}

export function updateProduct(id: number, b: any): { ok?: true; error?: string } {
  const d = db();
  if (!d.prepare('SELECT 1 FROM catalog_products WHERE id = ?').get(id)) return { error: 'No such product.' };
  const sets: string[] = []; const vals: any[] = [];
  if (b.name !== undefined) { const v = clip(b.name, 200); if (!v) return { error: 'Give the product a name.' }; sets.push('name = ?'); vals.push(v); }
  if (b.sku !== undefined) { sets.push('sku = ?'); vals.push(clip(b.sku, 80)); }
  if (b.kind !== undefined) { if (!isProductKind(b.kind)) return { error: 'Unknown kind.' }; sets.push('kind = ?'); vals.push(b.kind); }
  if (b.price !== undefined) { sets.push('price = ?'); vals.push(amount(b.price)); }
  if (b.notes !== undefined) { sets.push('notes = ?'); vals.push(clip(b.notes, 2000)); }
  if (sets.length) d.prepare(`UPDATE catalog_products SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
  // A parent's kind is its sub products' kind too.
  if (b.kind !== undefined) d.prepare('UPDATE catalog_products SET kind = ? WHERE parent_id = ?').run(b.kind, id);
  return { ok: true };
}

/** Removes a product, its sub products and their listings. Sales keep the product's name. */
export function removeProduct(id: number): boolean {
  const d = db();
  const ids = [id, ...(d.prepare('SELECT id FROM catalog_products WHERE parent_id = ?').all(id) as any[]).map(r => r.id)];
  const marks = ids.map(() => '?').join(',');
  let changed = 0;
  d.transaction(() => {
    d.prepare(`DELETE FROM store_listings WHERE product_id IN (${marks})`).run(...ids);
    d.prepare(`UPDATE store_sales SET product_id = NULL WHERE product_id IN (${marks})`).run(...ids);
    changed = d.prepare(`DELETE FROM catalog_products WHERE id IN (${marks})`).run(...ids).changes;
  })();
  return changed > 0;
}

/** Copy the main WooCommerce store's published products into the product list, and mark them live on that store. */
export async function pullProducts(storeId: number): Promise<{ added?: number; updated?: number; more?: boolean; error?: string }> {
  const d = db();
  const s = getStore(storeId);
  if (!s) return { error: 'No such store.' };
  const woo = wooCredsFor(s);
  if (!woo) return { error: 'Products can be pulled from a connected WooCommerce store only.' };
  let got;
  try { got = await wooProducts(woo.creds, woo.trusted, 500); } catch (e: any) { return { error: e?.message || 'The store could not be read.' }; }
  const kind: ProductKind = 'physical';
  const byExt = d.prepare("SELECT id FROM catalog_products WHERE source = ? AND external_id = ?");
  const src = `woo:${storeId}`;
  const insert = d.prepare('INSERT INTO catalog_products (parent_id, name, sku, kind, price, source, external_id) VALUES (NULL,?,?,?,?,?,?)');
  const update = d.prepare('UPDATE catalog_products SET name = ?, sku = ?, price = ? WHERE id = ?');
  const list = d.prepare("INSERT INTO store_listings (store_id, product_id, status, price) VALUES (?,?, 'live', ?) ON CONFLICT(store_id, product_id) DO NOTHING");
  let added = 0, updated = 0;
  const room = MAX_PRODUCTS - (d.prepare('SELECT COUNT(*) AS n FROM catalog_products').get().n as number);
  d.transaction(() => {
    for (const p of got.products) {
      if (!p.name || !p.externalId) continue;
      const had = byExt.get(src, p.externalId) as any;
      let id: number;
      if (had) { update.run(p.name, p.sku, p.price, had.id); id = had.id; updated++; }
      else {
        const same = matchProduct(p.name, p.sku);
        if (same) { id = same; updated++; }
        else { if (added >= room) continue; id = Number(insert.run(p.name, p.sku, kind, p.price, src, p.externalId).lastInsertRowid); added++; }
      }
      list.run(storeId, id, p.price);
    }
  })();
  return { added, updated, more: got.more };
}

// ── Listings ──────────────────────────────────────────────────────────────────

export function listListings(): { store_id: number; product_id: number; status: string; url: string; price: number | null }[] {
  return db().prepare('SELECT store_id, product_id, status, url, price FROM store_listings').all() as any[];
}

/** Put a product on a store, change how it is listed, or take it off (status null). */
export function setListing(b: any): { ok?: true; error?: string } {
  const d = db();
  const storeId = Number(b.storeId), productId = Number(b.productId);
  if (!getStore(storeId)) return { error: 'No such store.' };
  if (!d.prepare('SELECT 1 FROM catalog_products WHERE id = ?').get(productId)) return { error: 'No such product.' };
  if (b.status === null || b.status === '') {
    d.prepare('DELETE FROM store_listings WHERE store_id = ? AND product_id = ?').run(storeId, productId);
    return { ok: true };
  }
  const current = d.prepare('SELECT status, url, price FROM store_listings WHERE store_id = ? AND product_id = ?').get(storeId, productId) as any;
  const status = b.status === undefined ? current?.status || 'planned' : b.status;
  if (!(LISTING_STATUSES as readonly string[]).includes(status)) return { error: 'Unknown listing status.' };
  const url = b.url === undefined ? current?.url || '' : cleanLink(b.url);
  const price = b.price === undefined ? current?.price ?? null : amount(b.price);
  d.prepare(`INSERT INTO store_listings (store_id, product_id, status, url, price) VALUES (?,?,?,?,?)
    ON CONFLICT(store_id, product_id) DO UPDATE SET status = excluded.status, url = excluded.url, price = excluded.price, updated_at = datetime('now')`)
    .run(storeId, productId, status, url, price);
  return { ok: true };
}

/** Plan every gap in one go: one product on every store, or every product on one store. Never touches a listing that exists. */
export function planListings(b: any): { added?: number; error?: string } {
  const d = db();
  const insert = d.prepare("INSERT INTO store_listings (store_id, product_id, status) VALUES (?,?, 'planned') ON CONFLICT(store_id, product_id) DO NOTHING");
  let added = 0;
  if (b.productId) {
    if (!d.prepare('SELECT 1 FROM catalog_products WHERE id = ?').get(Number(b.productId))) return { error: 'No such product.' };
    const stores = d.prepare("SELECT id FROM stores WHERE status NOT IN ('Closed', 'Suspended')").all() as any[];
    d.transaction(() => { for (const s of stores) added += insert.run(s.id, Number(b.productId)).changes; })();
    return { added };
  }
  if (b.storeId) {
    if (!getStore(Number(b.storeId))) return { error: 'No such store.' };
    const products = d.prepare('SELECT id FROM catalog_products').all() as any[];
    d.transaction(() => { for (const p of products) added += insert.run(Number(b.storeId), p.id).changes; })();
    return { added };
  }
  return { error: 'Pick a product or a store.' };
}

// ── Sales rows ────────────────────────────────────────────────────────────────

function feeFor(s: StoreRow, gross: number, given: number | null): number {
  if (given !== null) return round2(Math.abs(given));
  return s.fee_pct > 0 ? round2(gross * s.fee_pct / 100) : 0;
}

export function addSale(storeId: number, b: any): { id?: number; error?: string } {
  const d = db();
  const s = getStore(storeId);
  if (!s) return { error: 'No such store.' };
  if (wooCredsFor(s)) return { error: 'This store is read live from WooCommerce, so sales are not typed in.' };
  const day = isDay(b.day) ? b.day : today();
  if (day > daysAgo(-1)) return { error: 'That date is in the future.' };
  const gross = amount(b.gross);
  if (gross === null) return { error: 'Enter the sale amount.' };
  const units = gross < 0 ? 0 : Math.max(1, Math.min(100000, Math.round(amount(b.units) ?? 1)));
  let productId: number | null = null;
  let productName = clip(b.productName, 200);
  if (b.productId) {
    const p = d.prepare('SELECT id, name FROM catalog_products WHERE id = ?').get(Number(b.productId)) as any;
    if (p) { productId = p.id; productName = p.name; }
  } else if (productName) productId = matchProduct(productName, '');
  const orderRef = clip(b.orderRef, 120);
  try {
    const info = d.prepare("INSERT INTO store_sales (store_id, day, product_id, product_name, order_ref, units, gross, fees, source) VALUES (?,?,?,?,?,?,?,?, 'typed')")
      .run(storeId, day, productId, productName, orderRef, units, round2(gross), feeFor(s, gross, amount(b.fees)));
    return { id: Number(info.lastInsertRowid) };
  } catch (e: any) {
    if (String(e?.message).includes('UNIQUE')) return { error: 'That order number is already recorded for this product.' };
    throw e;
  }
}

export function removeSale(storeId: number, saleId: number): boolean {
  return db().prepare('DELETE FROM store_sales WHERE id = ? AND store_id = ?').run(saleId, storeId).changes > 0;
}

/** Remove every imported or typed row for a store, to start an import again. Synced rows come back on the next sync. */
export function clearSales(storeId: number, source: string): number {
  if (!['typed', 'import', 'gumroad'].includes(source)) return 0;
  const d = db();
  const n = d.prepare('DELETE FROM store_sales WHERE store_id = ? AND source = ?').run(storeId, source).changes;
  if (source === 'gumroad') d.prepare("UPDATE stores SET backfill_before = '', last_sync = NULL, last_sync_note = '' WHERE id = ?").run(storeId);
  return n;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === '\t' || ch === ';') { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim()); cell = '';
      if (row.some(c => c !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some(c => c !== '')) rows.push(row);
  return rows;
}

function toDay(v: string): string {
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})(?:\D.*)?$/);
  if (m) {
    // Day first (Australian), unless the first number cannot be a month's day.
    let dd = Number(m[1]), mo = Number(m[2]);
    if (mo > 12 && dd <= 12) [dd, mo] = [mo, dd];
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    if (mo >= 1 && mo <= 12 && dd >= 1 && dd <= 31) return `${y}-${String(mo).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : '';
}

// Column names seen in sales reports, most exact first.
const HEADERS: Record<string, string[]> = {
  day: ['order date', 'sale date', 'purchase date', 'date paid', 'paid at', 'payment date', 'transaction date', 'created at', 'date', 'day', 'created', 'time'],
  product: ['lineitem name', 'product name', 'item name', 'item title', 'product title', 'product', 'item', 'title', 'listing', 'description', 'name'],
  sku: ['lineitem sku', 'item sku', 'variant sku', 'custom label', 'sku'],
  units: ['lineitem quantity', 'quantity purchased', 'quantity', 'qty', 'units', 'items'],
  gross: ['gross sales', 'order total', 'item total', 'total price', 'sale price', 'order value', 'gross', 'total', 'amount', 'revenue', 'sales', 'subtotal', 'price', 'item price'],
  fees: ['total fees', 'platform fee', 'marketplace fee', 'selling fees', 'gumroad fee', 'transaction fee', 'fees', 'fee', 'commission'],
  order: ['order id', 'order number', 'order no', 'sales record number', 'transaction id', 'sale id', 'purchase id', 'order ref', 'order', 'id'],
};

/**
 * Paste a sales report (CSV or copied from a spreadsheet). The first row names
 * the columns. Needs a date and an amount; product, quantity, fees and order
 * number are used when they are there. An order number makes a second import
 * of the same file safe.
 */
export function importSales(storeId: number, b: any): { added?: number; duplicates?: number; skipped?: string[]; noOrderColumn?: boolean; error?: string } {
  const d = db();
  const s = getStore(storeId);
  if (!s) return { error: 'No such store.' };
  if (wooCredsFor(s)) return { error: 'This store is read live from WooCommerce, so nothing needs importing.' };
  const rows = parseCsv(String(b.csv || '').slice(0, 4_000_000));
  if (rows.length < 2) return { error: 'Paste the header row and at least one sale.' };
  const head = rows[0].map(h => h.toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim());
  const col: Record<string, number> = {};
  for (const [field, names] of Object.entries(HEADERS)) {
    col[field] = -1;
    for (const n of names) { const i = head.indexOf(n); if (i >= 0) { col[field] = i; break; } }
  }
  // Shopify's order export: "Name" is the order number and "Lineitem name" the product.
  if (head.includes('lineitem name') && col.order < 0 && head.includes('name')) col.order = head.indexOf('name');
  if (col.order === col.product) col.order = -1;
  if (col.day < 0) return { error: 'No date column found. Name one column "date".' };
  if (col.gross < 0) return { error: 'No amount column found. Name one column "total" or "amount".' };

  const insert = d.prepare("INSERT OR IGNORE INTO store_sales (store_id, day, product_id, product_name, order_ref, units, gross, fees, source) VALUES (?,?,?,?,?,?,?,?, 'import')");
  const skipped: string[] = [];
  let added = 0, duplicates = 0;
  const limit = daysAgo(-1);
  d.transaction(() => {
    rows.slice(1, 20001).forEach((r, i) => {
      const get = (f: string) => (col[f] >= 0 ? r[col[f]] || '' : '');
      const note = (why: string) => { if (skipped.length < 20) skipped.push(`Row ${i + 2}: ${why}`); };
      const day = toDay(get('day'));
      if (!day) return note('no date');
      if (day > limit) return note('date is in the future');
      const gross = amount(get('gross'));
      if (gross === null) return note('no amount');
      const name = clip(get('product'), 200);
      // A refund line (negative amount) takes money back but is not a unit sold.
      const units = gross < 0 ? 0 : Math.max(1, Math.min(100000, Math.round(Math.abs(amount(get('units')) ?? 1))));
      const info = insert.run(storeId, day, matchProduct(name, clip(get('sku'), 80)), name, clip(get('order'), 120), units, round2(gross), feeFor(s, gross, col.fees >= 0 ? amount(get('fees')) : null));
      if (info.changes) added++; else duplicates++;
    });
  })();
  if (rows.length > 20001) skipped.push('Only the first 20,000 rows were read. Import the rest in a second paste.');
  return { added, duplicates, skipped, noOrderColumn: col.order < 0 };
}

export function listSales(storeId: number, limit = 200) {
  return db().prepare('SELECT id, day, product_id, product_name, order_ref, units, gross, fees, refunded, source FROM store_sales WHERE store_id = ? ORDER BY day DESC, id DESC LIMIT ?')
    .all(storeId, Math.min(1000, Math.max(1, limit))) as any[];
}

// ── Numbers ───────────────────────────────────────────────────────────────────

interface StoreDays {
  /** 'live' read from the store now, 'rows' from typed/imported/synced sales, 'none' nothing to read. */
  source: 'live' | 'rows' | 'none';
  error: string;
  days: DayRow[];
}

/** What a store sold per day. Live stores are read now; the rest comes from their sales rows. */
async function daysFor(s: StoreRow, from: string, to: string): Promise<StoreDays> {
  const d = db();
  const woo = wooCredsFor(s);
  if (woo) {
    try {
      return { source: 'live', error: '', days: await wooDaily(scopeOf(s.id), woo.creds, from, to, woo.trusted) };
    } catch (e: any) {
      return { source: 'live', error: e?.message || 'The store could not be read.', days: [] };
    }
  }
  if (s.connection && s.connection !== 'gumroad') {
    return { source: 'live', error: 'The connection is missing its keys. Open the store\'s Settings and connect it again.', days: [] };
  }
  const rows = d.prepare(`
    SELECT day AS date, SUM(gross) AS gross, SUM(units) AS units,
      COUNT(DISTINCT CASE WHEN order_ref <> '' THEN order_ref END) + SUM(CASE WHEN order_ref = '' THEN 1 ELSE 0 END) AS orders
    FROM store_sales WHERE store_id = ? AND refunded = 0 AND day BETWEEN ? AND ? GROUP BY day ORDER BY day
  `).all(s.id, from, to) as any[];
  const any = rows.length || d.prepare('SELECT 1 FROM store_sales WHERE store_id = ? LIMIT 1').get(s.id);
  return {
    source: s.connection ? 'live' : any ? 'rows' : 'none', error: '',
    days: rows.map(r => ({ date: r.date, gross: round2(r.gross), orders: r.orders, units: r.units })),
  };
}

/** Fees for a period: each sale's own fee, or the store's rate when the sales are read live. */
function feesFor(s: StoreRow, from: string, to: string, gross: number): number {
  if (wooCredsFor(s)) return s.fee_pct > 0 ? round2(gross * s.fee_pct / 100) : 0;
  return round2((db().prepare('SELECT COALESCE(SUM(fees), 0) AS f FROM store_sales WHERE store_id = ? AND refunded = 0 AND day BETWEEN ? AND ?').get(s.id, from, to) as any).f);
}

type SoldProduct = ProductRow & { productId: number | null };

/** What sold, by product. `note` says why there is no breakdown, when there is none. */
async function productsFor(s: StoreRow, from: string, to: string): Promise<{ products: SoldProduct[]; note: string }> {
  const d = db();
  const woo = wooCredsFor(s);
  if (woo) {
    try {
      const top = await wooTopProducts(scopeOf(s.id), woo.creds, from, to, woo.trusted);
      const byExt = d.prepare('SELECT id FROM catalog_products WHERE source = ? AND external_id = ?');
      return { products: top.map(p => ({ ...p, productId: ((byExt.get(`woo:${s.id}`, p.externalId) as any)?.id ?? matchProduct(p.name, p.sku)) as number | null })), note: '' };
    } catch (e: any) {
      return { products: [], note: `No product breakdown: ${String(e?.message || 'the store has no product report').replace(/\.$/, '')}.` };
    }
  }
  const rows = d.prepare(`
    SELECT ss.product_id AS productId, COALESCE(NULLIF(p.name, ''), NULLIF(ss.product_name, ''), 'Not named') AS name, COALESCE(p.sku, '') AS sku,
      SUM(ss.units) AS units, SUM(ss.gross) AS gross
    FROM store_sales ss LEFT JOIN catalog_products p ON p.id = ss.product_id
    WHERE ss.store_id = ? AND ss.refunded = 0 AND ss.day BETWEEN ? AND ?
    GROUP BY COALESCE(CAST(ss.product_id AS TEXT), 'n:' || lower(ss.product_name)) ORDER BY gross DESC LIMIT 50
  `).all(s.id, from, to) as any[];
  return { products: rows.map(p => ({ externalId: '', name: p.name, sku: p.sku, units: p.units, gross: round2(p.gross), productId: p.productId })), note: '' };
}

const sum = (rows: DayRow[], from: string, to: string) => rows.reduce((a, r) => {
  if (r.date < from || r.date > to) return a;
  a.gross += r.gross; a.orders += r.orders; a.units += r.units;
  return a;
}, { gross: 0, orders: 0, units: 0 });

function bucketOf(date: string, size: 'day' | 'week' | 'month'): string {
  if (size === 'day') return date;
  if (size === 'month') return date.slice(0, 7);
  const t = Date.parse(`${date}T00:00:00Z`);
  const dow = (new Date(t).getUTCDay() + 6) % 7; // Monday = 0
  return new Date(t - dow * 86400000).toISOString().slice(0, 10);
}

function bucketKeys(from: string, to: string, size: 'day' | 'week' | 'month'): string[] {
  const keys: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86400000) {
    const k = bucketOf(new Date(t).toISOString().slice(0, 10), size);
    if (keys[keys.length - 1] !== k) keys.push(k);
  }
  return keys;
}

export const PERIODS = [7, 30, 90, 365] as const;

export function cleanDays(v: unknown): number {
  const n = Number(v);
  return (PERIODS as readonly number[]).includes(n) ? n : 30;
}

/**
 * Everything the Ecommerce dashboard shows for the last `days` days, in one
 * currency. Stores in other currencies are counted separately and never
 * added together: no exchange rate is guessed.
 */
export async function overview(days: number, wantCurrency = '') {
  const d = db();
  const to = today();
  const from = daysAgo(days - 1);
  const compare = days <= 90;
  const prevFrom = daysAgo(days * 2 - 1);
  const prevTo = daysAgo(days);
  const all = d.prepare('SELECT * FROM stores ORDER BY is_main DESC, id').all() as StoreRow[];

  const numbers = await Promise.all(all.map(async s => ({ s, n: await daysFor(s, compare ? prevFrom : from, to) })));

  // Currencies: which have stores, and which have sales in the period.
  const curMap = new Map<string, { code: string; stores: number; gross: number }>();
  for (const { s, n } of numbers) {
    const c = curMap.get(s.currency) || { code: s.currency, stores: 0, gross: 0 };
    c.stores++; c.gross += sum(n.days, from, to).gross;
    curMap.set(s.currency, c);
  }
  const currencies = Array.from(curMap.values()).map(c => ({ ...c, gross: round2(c.gross) })).sort((a, b) => b.gross - a.gross || b.stores - a.stores);
  const currency = curMap.has(wantCurrency) ? wantCurrency : currencies[0]?.code || 'USD';

  const inCur = numbers.filter(x => x.s.currency === currency);
  const size: 'day' | 'week' | 'month' = days <= 31 ? 'day' : days <= 120 ? 'week' : 'month';
  const keys = bucketKeys(from, to, size);
  const series = keys.map(k => ({ key: k } as Record<string, any>));
  const at = new Map(keys.map((k, i) => [k, i]));

  const stores = inCur.map(({ s, n }) => {
    const pub = publicStore(s);
    const now = sum(n.days, from, to);
    const prev = compare ? sum(n.days, prevFrom, prevTo) : null;
    const feeRows = feesFor(s, from, to, now.gross);
    for (const r of n.days) {
      if (r.date < from || r.date > to) continue;
      const i = at.get(bucketOf(r.date, size));
      if (i !== undefined) series[i][`s${s.id}`] = round2((series[i][`s${s.id}`] || 0) + r.gross);
    }
    const lastDay = [...n.days].reverse().find(r => r.gross !== 0 || r.orders > 0)?.date || null;
    return {
      ...pub, error: n.error, source: n.error ? 'error' : n.source === 'none' ? 'none' : n.source,
      gross: round2(now.gross), orders: now.orders, units: now.units, fees: round2(feeRows), net: round2(now.gross - feeRows),
      prevGross: prev ? round2(prev.gross) : null, lastSaleDay: lastDay || pub.lastSaleDay,
    };
  });

  const totals = stores.reduce((a, s) => {
    a.gross += s.gross; a.orders += s.orders; a.units += s.units; a.fees += s.fees;
    if (s.prevGross !== null) a.prevGross += s.prevGross;
    return a;
  }, { gross: 0, orders: 0, units: 0, fees: 0, prevGross: 0 });

  const groupMap = new Map<string, { id: string; label: string; color: string; gross: number; orders: number; stores: number }>();
  for (const s of stores) {
    const g = groupMap.get(s.group) || { id: s.group, label: s.groupLabel, color: s.color, gross: 0, orders: 0, stores: 0 };
    g.gross += s.gross; g.orders += s.orders; g.stores++;
    groupMap.set(s.group, g);
  }

  // Products across stores. Live stores are asked for their best sellers only when they sold something.
  const prodMap = new Map<string, { productId: number | null; name: string; sku: string; units: number; gross: number; stores: Set<number> }>();
  const productNotes: string[] = [];
  await Promise.all(inCur.map(async ({ s, n }) => {
    if (n.error || !sum(n.days, from, to).gross) return;
    const sold = await productsFor(s, from, to);
    if (sold.note) productNotes.push(`${s.name || storePlatformOf(s.platform, s.custom_name).name}: ${sold.note}`);
    for (const p of sold.products) {
      const k = p.productId ? `p${p.productId}` : `n:${p.name.toLowerCase()}`;
      const row = prodMap.get(k) || { productId: p.productId, name: p.name, sku: p.sku, units: 0, gross: 0, stores: new Set<number>() };
      row.units += p.units; row.gross += p.gross; row.stores.add(s.id);
      prodMap.set(k, row);
    }
  }));
  const names = new Map((d.prepare('SELECT id, name FROM catalog_products').all() as any[]).map(p => [p.id, p.name]));
  const products = Array.from(prodMap.values())
    .map(p => ({ productId: p.productId, name: (p.productId && names.get(p.productId)) || p.name, sku: p.sku, units: p.units, gross: round2(p.gross), stores: p.stores.size }))
    .sort((a, b) => b.gross - a.gross).slice(0, 25);

  // Reach: how much of the product list is on sale, and where.
  const productCount = d.prepare('SELECT COUNT(*) AS n FROM catalog_products').get().n as number;
  const open = all.filter(s => !['Closed', 'Suspended'].includes(s.status));
  const live = all.filter(s => s.status === 'Live');
  const liveListings = d.prepare("SELECT COUNT(*) AS n FROM store_listings l JOIN stores s ON s.id = l.store_id WHERE l.status = 'live' AND s.status = 'Live'").get().n as number;
  const plannedListings = d.prepare("SELECT COUNT(*) AS n FROM store_listings WHERE status = 'planned'").get().n as number;
  const unlisted = d.prepare("SELECT COUNT(*) AS n FROM catalog_products p WHERE NOT EXISTS (SELECT 1 FROM store_listings l WHERE l.product_id = p.id AND l.status = 'live')").get().n as number;
  const pipeline = STORE_STATUSES.map(st => ({ status: st, stores: all.filter(s => s.status === st).length })).filter(p => p.stores);

  return {
    days, from, to, bucket: size, currency, currencies, compare,
    totals: { gross: round2(totals.gross), orders: totals.orders, units: totals.units, fees: round2(totals.fees), net: round2(totals.gross - totals.fees), prevGross: compare ? round2(totals.prevGross) : null },
    series, stores,
    groups: Array.from(groupMap.values()).map(g => ({ ...g, gross: round2(g.gross) })).sort((a, b) => b.gross - a.gross),
    products, productNotes,
    reach: {
      stores: all.length, open: open.length, live: live.length, platforms: STORE_PLATFORMS.length,
      products: productCount, liveListings, plannedListings, unlisted,
      possible: productCount * live.length,
    },
    pipeline,
    next: suggestNext(all),
    offer: connectedStoreOffer(),
    hasMain: all.some(s => s.is_main),
  };
}

/** Places not added yet that take the kinds of product this website sells. A few per group, most relevant group first. */
function suggestNext(all: StoreRow[]) {
  const d = db();
  const kinds = (d.prepare('SELECT kind, COUNT(*) AS n FROM catalog_products GROUP BY kind ORDER BY n DESC').all() as any[]).map(r => r.kind as ProductKind);
  if (!kinds.length) return { kinds: [] as string[], groups: [] as any[] };
  const have = new Set(all.map(s => s.platform));
  const groups = STORE_GROUPS
    // Best match first: the website's most common kind of product, then how central that kind is to the group.
    .map(g => ({ g, rank: Math.min(...kinds.map((k, i) => (g.takes.includes(k) ? i * 10 + g.takes.indexOf(k) : 999))) }))
    .filter(x => x.rank < 999 && x.g.id !== 'own')
    .sort((a, b) => a.rank - b.rank)
    .map(({ g }) => {
      const open = STORE_PLATFORMS.filter(p => p.group === g.id && !have.has(p.key));
      return { id: g.id, label: g.label, color: g.color, hint: g.hint, open: open.length, total: STORE_PLATFORMS.filter(p => p.group === g.id).length, platforms: open.slice(0, 8).map(p => ({ key: p.key, name: p.name })) };
    })
    .filter(g => g.open > 0)
    .slice(0, 6);
  return { kinds: kinds.map(k => PRODUCT_KINDS[k]?.short || k), groups };
}

/** One store's page: its settings, numbers, listings and latest sales rows. */
export async function storeDetail(id: number, days: number) {
  const d = db();
  const s = getStore(id);
  if (!s) return null;
  const to = today();
  const from = daysAgo(days - 1);
  const n = await daysFor(s, from, to);
  const now = sum(n.days, from, to);
  const sold = n.error ? { products: [], note: '' } : await productsFor(s, from, to);
  const fees = feesFor(s, from, to, now.gross);
  const size: 'day' | 'week' | 'month' = days <= 31 ? 'day' : days <= 120 ? 'week' : 'month';
  const keys = bucketKeys(from, to, size);
  const at = new Map(keys.map((k, i) => [k, i]));
  const series = keys.map(k => ({ key: k, gross: 0, orders: 0 }));
  for (const r of n.days) {
    const i = at.get(bucketOf(r.date, size));
    if (i !== undefined) { series[i].gross = round2(series[i].gross + r.gross); series[i].orders += r.orders; }
  }
  const listings = d.prepare(`
    SELECT l.product_id AS productId, l.status, l.url, l.price, p.name, p.sku, p.parent_id AS parentId, p.price AS listPrice
    FROM store_listings l JOIN catalog_products p ON p.id = l.product_id WHERE l.store_id = ? ORDER BY p.name COLLATE NOCASE
  `).all(id) as any[];
  const bySource = d.prepare('SELECT source, COUNT(*) AS n FROM store_sales WHERE store_id = ? GROUP BY source').all(id) as any[];
  return {
    store: publicStore(s),
    hasKeys: { wooKey: !!keyGet(K.wcKey(id)), gumroad: !!keyGet(K.gumroad(id)) },
    siteStore: storeConnected() ? { url: siteUrl(), usedBy: (d.prepare("SELECT id FROM stores WHERE connection = 'site-woocommerce'").get() as any)?.id ?? null } : null,
    days, from, to, bucket: size,
    numbers: {
      source: n.error ? 'error' : n.source, error: n.error,
      gross: round2(now.gross), orders: now.orders, units: now.units, fees, net: round2(now.gross - fees),
      series, products: sold.products.slice(0, 25), productsNote: sold.note,
    },
    listings,
    sales: wooCredsFor(s) ? [] : listSales(id, 200),
    salesBySource: Object.fromEntries(bySource.map(r => [r.source, r.n])),
    productCount: d.prepare('SELECT COUNT(*) AS n FROM catalog_products').get().n as number,
  };
}

/** A shop address found by Project Assets becomes a store, once. Used by lib/assets/apply.ts. */
export function addStoreFromAsset(platformKey: string, url: string, label: string): 'added' | 'exists' | 'skipped' {
  if (!isStorePlatform(platformKey) || platformKey === CUSTOM_PLATFORM) return 'skipped';
  const d = db();
  const link = cleanLink(url);
  if (!link) return 'skipped';
  const host = (u: string) => { try { return new URL(u).host.replace(/^www\./, '') + new URL(u).pathname.replace(/\/+$/, ''); } catch { return u; } };
  const rows = d.prepare('SELECT id, store_url FROM stores WHERE platform = ?').all(platformKey) as any[];
  if (rows.some(r => r.store_url && host(r.store_url) === host(link))) return 'exists';
  const blank = rows.find(r => !r.store_url);
  if (blank) { d.prepare('UPDATE stores SET store_url = ? WHERE id = ?').run(link, blank.id); return 'exists'; }
  const p = storePlatformOf(platformKey);
  d.prepare("INSERT INTO stores (platform, name, status, store_url, currency) VALUES (?,?, 'Live', ?, ?)").run(platformKey, clip(label, 120) || p.name, link, defaultCurrency());
  return 'added';
}
