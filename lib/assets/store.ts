/**
 * Storage for project assets. One table, in the website's own database, so
 * the Account switcher switches the assets with everything else.
 *
 *   project_assets
 *     state   active     in the project
 *             suggested  found on the site, waiting for a yes or no
 *             dismissed  someone said no; it is not suggested again
 *     status  pending | scanning | ready | failed   (the last scan; 'ready' with an
 *             error means the scan ran but the page could not be read, and
 *             'failed' means the scan itself broke)
 *     facts_json   what the last scan read (lib/assets/scan.ts Facts)
 *     routed_json  what that scan wrote elsewhere (lib/assets/apply.ts)
 *
 * Where each fact goes from here is decided in routes.ts and done in apply.ts.
 */
import { getDb } from '../db';
import { classifyUrl, isAssetKind, type AssetKind } from './kinds';
import type { Facts } from './scan';

const schemaReady = new WeakSet<object>();

function db() {
  const database = getDb();
  if (!schemaReady.has(database)) {
    database.exec(`
      CREATE TABLE IF NOT EXISTS project_assets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        url TEXT NOT NULL UNIQUE,
        host TEXT NOT NULL DEFAULT '',
        kind TEXT NOT NULL DEFAULT 'other',
        platform TEXT NOT NULL DEFAULT '',
        handle TEXT NOT NULL DEFAULT '',
        label TEXT NOT NULL DEFAULT '',
        state TEXT NOT NULL DEFAULT 'active',
        status TEXT NOT NULL DEFAULT 'pending',
        error TEXT NOT NULL DEFAULT '',
        facts_json TEXT,
        routed_json TEXT,
        found_on INTEGER,
        created_by TEXT NOT NULL DEFAULT '',
        created_at TEXT DEFAULT (datetime('now')),
        scan_started_at TEXT,
        scanned_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_project_assets_state ON project_assets(state, kind, id);
    `);
    schemaReady.add(database);
  }
  return database;
}

export interface Routed {
  /** Route id from routes.ts -> what was written, in plain words. */
  [routeId: string]: string;
}

export interface AssetRow {
  id: number;
  url: string;
  host: string;
  kind: AssetKind;
  platform: string;
  handle: string;
  label: string;
  state: 'active' | 'suggested' | 'dismissed';
  status: 'pending' | 'scanning' | 'ready' | 'failed';
  error: string;
  facts: Facts | null;
  routed: Routed;
  found_on: number | null;
  created_by: string;
  created_at: string;
  scanned_at: string | null;
}

function parse<T>(json: string | null, fallback: T): T {
  if (!json) return fallback;
  try { return JSON.parse(json) as T; } catch { return fallback; }
}

function toRow(raw: any): AssetRow {
  const { facts_json, routed_json, scan_started_at, ...rest } = raw;
  return { ...rest, facts: parse<Facts | null>(facts_json, null), routed: parse<Routed>(routed_json, {}) };
}

export function listAssets(): AssetRow[] {
  return (db().prepare(`SELECT * FROM project_assets WHERE state != 'dismissed' ORDER BY state, kind, id`).all() as any[]).map(toRow);
}

export function getAsset(id: number): AssetRow | null {
  const raw = db().prepare('SELECT * FROM project_assets WHERE id = ?').get(id);
  return raw ? toRow(raw) : null;
}

export const MAX_ASSETS = 300;

export function countAssets(): number {
  return (db().prepare(`SELECT COUNT(*) AS n FROM project_assets WHERE state = 'active'`).get() as any).n;
}

export interface AddResult {
  added: AssetRow[];
  /** Addresses already in the project. */
  existing: string[];
  /** Lines that are not web addresses. */
  invalid: string[];
}

/**
 * Add addresses to the project. An address that was only a suggestion (or
 * was dismissed) becomes a real asset. Nothing is added twice.
 */
export function addAssets(items: { url: string; kind?: unknown; label?: unknown }[], siteDomain: string, createdBy: string): AddResult {
  const database = db();
  const result: AddResult = { added: [], existing: [], invalid: [] };
  const insert = database.prepare(
    'INSERT INTO project_assets (url, host, kind, platform, handle, label, state, status, created_by) VALUES (?,?,?,?,?,?,?,?,?)',
  );
  const promote = database.prepare(`UPDATE project_assets SET state = 'active', status = 'pending', kind = ?, label = CASE WHEN ? != '' THEN ? ELSE label END WHERE id = ?`);
  const find = database.prepare('SELECT id, state FROM project_assets WHERE url = ?');
  let room = MAX_ASSETS - countAssets();

  for (const item of items) {
    const c = classifyUrl(String(item.url || ''), siteDomain);
    if (!c) { if (String(item.url || '').trim()) result.invalid.push(String(item.url).slice(0, 200)); continue; }
    const kind = isAssetKind(item.kind) ? item.kind : c.kind;
    const label = String(item.label || '').trim().slice(0, 120);
    const found = find.get(c.url) as { id: number; state: string } | undefined;
    if (found?.state === 'active') { result.existing.push(c.url); continue; }
    if (room <= 0) { result.invalid.push(`${c.url} (the project is full at ${MAX_ASSETS} assets)`); continue; }
    room--;
    if (found) {
      promote.run(kind, label, label, found.id);
      result.added.push(getAsset(found.id)!);
    } else {
      const info = insert.run(c.url, c.host, kind, c.platform, c.handle, label, 'active', 'pending', createdBy);
      result.added.push(getAsset(Number(info.lastInsertRowid))!);
    }
  }
  return result;
}

/** Record links found on a site as suggestions. Returns how many were new. */
export function addSuggestions(foundOn: number, profiles: { url: string; kind: AssetKind; platform: string; handle: string }[], siteDomain: string): number {
  const database = db();
  const insert = database.prepare(
    `INSERT OR IGNORE INTO project_assets (url, host, kind, platform, handle, state, status, found_on, created_by) VALUES (?,?,?,?,?,'suggested','pending',?,'scan')`,
  );
  // The same profile is often linked with and without a trailing slash or a tracking tag.
  const known = new Set(
    (database.prepare(`SELECT platform, handle FROM project_assets WHERE handle != ''`).all() as any[]).map(r => `${r.platform}|${String(r.handle).toLowerCase()}`),
  );
  let added = 0;
  for (const p of profiles) {
    const c = classifyUrl(p.url, siteDomain);
    if (!c) continue;
    const key = `${c.platform}|${c.handle.toLowerCase()}`;
    if (c.handle && known.has(key)) continue;
    const info = insert.run(c.url, c.host, c.kind, c.platform, c.handle, foundOn);
    if (info.changes) { added++; known.add(key); }
  }
  return added;
}

export function updateAsset(id: number, patch: { kind?: unknown; label?: unknown }) {
  const database = db();
  if (isAssetKind(patch.kind)) database.prepare('UPDATE project_assets SET kind = ? WHERE id = ?').run(patch.kind, id);
  if (typeof patch.label === 'string') database.prepare('UPDATE project_assets SET label = ? WHERE id = ?').run(patch.label.trim().slice(0, 120), id);
}

export function setState(id: number, state: 'active' | 'dismissed') {
  db().prepare(`UPDATE project_assets SET state = ?, status = CASE WHEN ? = 'active' THEN 'pending' ELSE status END WHERE id = ?`).run(state, state, id);
}

export function markScanning(id: number) {
  db().prepare(`UPDATE project_assets SET status = 'scanning', error = '', scan_started_at = datetime('now') WHERE id = ?`).run(id);
}

export function saveScan(id: number, facts: Facts, routed: Routed) {
  db().prepare(`UPDATE project_assets SET status = ?, error = ?, facts_json = ?, routed_json = ?, scanned_at = datetime('now') WHERE id = ?`)
    .run('ready', facts.problem || '', JSON.stringify(facts), JSON.stringify(routed), id);
}

export function failScan(id: number, message: string) {
  db().prepare(`UPDATE project_assets SET status = 'failed', error = ?, scanned_at = datetime('now') WHERE id = ?`).run(message.slice(0, 300), id);
}

/** A scan that was still "scanning" ten minutes later died with its request. */
export function releaseStuckScans() {
  db().prepare(`UPDATE project_assets SET status = 'pending' WHERE status = 'scanning' AND (scan_started_at IS NULL OR scan_started_at < datetime('now', '-10 minutes'))`).run();
}

export function deleteAsset(id: number) {
  const database = db();
  database.prepare('UPDATE project_assets SET found_on = NULL WHERE found_on = ?').run(id);
  database.prepare('DELETE FROM project_assets WHERE id = ?').run(id);
}
