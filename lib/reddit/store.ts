/**
 * Reddit Engine storage. Every function takes the website's database handle,
 * so a background run (lib/reddit/jobs.ts) always writes to the website it was
 * started for, never to whoever happens to be signed in.
 *
 * Tables live in each website's own SQLite file:
 *   reddit_settings    one row: voice, facts, caps, owned community
 *   reddit_subreddits  where to look for threads, and how strict each one is
 *   reddit_threads     threads the scanner found
 *   reddit_drafts      comments and posts waiting for a person (pending → approved → posted)
 *   reddit_activity    what happened, newest first
 * The Reddit login itself is a row in oauth_tokens (platform 'reddit').
 */

export type Tolerance = 'low' | 'medium' | 'high';

export interface RedditSettings {
  enabled: number;
  disclosure: string;
  brand_facts: string;
  voice_rules: string;
  topics: string;
  brand_terms: string;
  owned_subreddit: string;
  post_footer: string;
  max_comments_per_day: number;
  max_posts_per_day: number;
  min_gap_minutes: number;
  max_thread_age_days: number;
  min_fit_score: number;
  min_confidence: number;
  drafts_per_run: number;
  auto_scan: number;
  last_scan_at: string | null;
  updated_at: string | null;
}

export interface Subreddit {
  id: number;
  name: string;
  tolerance: Tolerance;
  allow_links: number;
  active: number;
  notes: string;
}

export interface Draft {
  id: number;
  kind: 'comment' | 'post';
  thread_id: string | null;
  subreddit: string;
  title: string | null;
  body: string;
  mentions_brand: number;
  confidence: number | null;
  fit_reason: string;
  risk_flags: string;
  source: 'scan' | 'calendar' | 'legit';
  scheduled_for: string | null;
  status: 'pending' | 'approved' | 'posting' | 'skipped' | 'posted' | 'failed' | 'expired';
  status_note: string;
  posted_url: string | null;
  posted_at: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

const ready = new WeakSet<object>();

export function ensureSchema(db: any) {
  if (ready.has(db)) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS reddit_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      enabled INTEGER NOT NULL DEFAULT 0,
      disclosure TEXT NOT NULL DEFAULT '',
      brand_facts TEXT NOT NULL DEFAULT '',
      voice_rules TEXT NOT NULL DEFAULT '',
      topics TEXT NOT NULL DEFAULT '',
      brand_terms TEXT NOT NULL DEFAULT '',
      owned_subreddit TEXT NOT NULL DEFAULT '',
      post_footer TEXT NOT NULL DEFAULT '',
      max_comments_per_day INTEGER NOT NULL DEFAULT 5,
      max_posts_per_day INTEGER NOT NULL DEFAULT 1,
      min_gap_minutes INTEGER NOT NULL DEFAULT 25,
      max_thread_age_days INTEGER NOT NULL DEFAULT 5,
      min_fit_score REAL NOT NULL DEFAULT 3,
      min_confidence REAL NOT NULL DEFAULT 0.6,
      drafts_per_run INTEGER NOT NULL DEFAULT 8,
      auto_scan INTEGER NOT NULL DEFAULT 1,
      last_scan_at TEXT,
      updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS reddit_subreddits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      tolerance TEXT NOT NULL DEFAULT 'low',
      allow_links INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS reddit_threads (
      id TEXT PRIMARY KEY,
      subreddit TEXT NOT NULL,
      title TEXT NOT NULL,
      permalink TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT '',
      created_utc INTEGER NOT NULL,
      num_comments INTEGER NOT NULL DEFAULT 0,
      score INTEGER NOT NULL DEFAULT 0,
      selftext TEXT NOT NULL DEFAULT '',
      fit_score REAL NOT NULL DEFAULT 0,
      matched TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT 'candidate',
      state_note TEXT NOT NULL DEFAULT '',
      found_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_reddit_threads_state ON reddit_threads(state, fit_score);
    CREATE TABLE IF NOT EXISTS reddit_drafts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL DEFAULT 'comment',
      thread_id TEXT,
      subreddit TEXT NOT NULL,
      title TEXT,
      body TEXT NOT NULL,
      mentions_brand INTEGER NOT NULL DEFAULT 0,
      confidence REAL,
      fit_reason TEXT NOT NULL DEFAULT '',
      risk_flags TEXT NOT NULL DEFAULT '[]',
      source TEXT NOT NULL DEFAULT 'scan',
      scheduled_for TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      status_note TEXT NOT NULL DEFAULT '',
      posted_url TEXT,
      posted_at TEXT,
      approved_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_reddit_drafts_status ON reddit_drafts(status, kind, id);
    CREATE TABLE IF NOT EXISTS reddit_activity (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT DEFAULT (datetime('now')),
      kind TEXT NOT NULL,
      subreddit TEXT NOT NULL DEFAULT '',
      draft_id INTEGER,
      url TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT ''
    );
  `);
  db.prepare('INSERT OR IGNORE INTO reddit_settings (id) VALUES (1)').run();
  ready.add(db);
}

export function getSettings(db: any): RedditSettings {
  ensureSchema(db);
  return db.prepare('SELECT * FROM reddit_settings WHERE id = 1').get() as RedditSettings;
}

const NUMERIC: Record<string, [number, number]> = {
  max_comments_per_day: [0, 20],
  max_posts_per_day: [0, 5],
  min_gap_minutes: [5, 600],
  max_thread_age_days: [1, 14],
  min_fit_score: [0, 10],
  min_confidence: [0, 1],
  drafts_per_run: [1, 25],
};
const TEXT = ['disclosure', 'brand_facts', 'voice_rules', 'topics', 'brand_terms', 'owned_subreddit', 'post_footer'];
const FLAGS = ['enabled', 'auto_scan'];

export function cleanSubName(s: string): string {
  return String(s || '').trim().replace(/^https?:\/\/(www\.|old\.)?reddit\.com\//i, '').replace(/^\/?r\//i, '').replace(/\/.*$/, '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 21);
}

export function saveSettings(db: any, input: Record<string, any>) {
  ensureSchema(db);
  const sets: string[] = [];
  const vals: any[] = [];
  for (const k of TEXT) {
    if (input[k] === undefined) continue;
    let v = String(input[k] ?? '');
    if (k === 'owned_subreddit') v = cleanSubName(v);
    sets.push(`${k} = ?`); vals.push(v.slice(0, 40000));
  }
  for (const [k, [lo, hi]] of Object.entries(NUMERIC)) {
    if (input[k] === undefined || input[k] === '') continue;
    const n = Number(input[k]);
    if (!Number.isFinite(n)) continue;
    sets.push(`${k} = ?`); vals.push(Math.min(hi, Math.max(lo, n)));
  }
  for (const k of FLAGS) {
    if (input[k] === undefined) continue;
    sets.push(`${k} = ?`); vals.push(input[k] ? 1 : 0);
  }
  if (!sets.length) return;
  sets.push(`updated_at = datetime('now')`);
  db.prepare(`UPDATE reddit_settings SET ${sets.join(', ')} WHERE id = 1`).run(...vals);
}

export function listSubreddits(db: any, activeOnly = false): Subreddit[] {
  ensureSchema(db);
  return db.prepare(`SELECT id, name, tolerance, allow_links, active, notes FROM reddit_subreddits ${activeOnly ? 'WHERE active = 1' : ''} ORDER BY name COLLATE NOCASE`).all() as Subreddit[];
}

/** Replace the whole list with what the settings page sent. */
export function saveSubreddits(db: any, rows: { name: string; tolerance?: string; allow_links?: any; active?: any; notes?: string }[]) {
  ensureSchema(db);
  const clean = new Map<string, { name: string; tolerance: Tolerance; allow_links: number; active: number; notes: string }>();
  for (const r of rows.slice(0, 60)) {
    const name = cleanSubName(r.name);
    if (!name) continue;
    const tol = (['low', 'medium', 'high'].includes(String(r.tolerance)) ? r.tolerance : 'low') as Tolerance;
    clean.set(name.toLowerCase(), { name, tolerance: tol, allow_links: r.allow_links ? 1 : 0, active: r.active === undefined || r.active ? 1 : 0, notes: String(r.notes || '').slice(0, 300) });
  }
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM reddit_subreddits').run();
    const ins = db.prepare('INSERT INTO reddit_subreddits (name, tolerance, allow_links, active, notes) VALUES (?,?,?,?,?)');
    for (const r of clean.values()) ins.run(r.name, r.tolerance, r.allow_links, r.active, r.notes);
  });
  tx();
}

export function subCfg(db: any, name: string): Subreddit {
  const row = db.prepare('SELECT id, name, tolerance, allow_links, active, notes FROM reddit_subreddits WHERE name = ? COLLATE NOCASE').get(name) as Subreddit | undefined;
  return row || { id: 0, name, tolerance: 'low', allow_links: 0, active: 1, notes: '' };
}

export function logActivity(db: any, kind: string, note: string, extra: { subreddit?: string; draft_id?: number; url?: string } = {}) {
  ensureSchema(db);
  db.prepare('INSERT INTO reddit_activity (kind, subreddit, draft_id, url, note) VALUES (?,?,?,?,?)')
    .run(kind, extra.subreddit || '', extra.draft_id ?? null, extra.url || '', String(note).slice(0, 1000));
}

export function lines(text: string): string[] {
  return String(text || '').split(/\r?\n|,/).map(s => s.trim()).filter(Boolean);
}

/** The Reddit login for this website (oauth_tokens row), or null. */
export function getRedditToken(db: any): { access_token: string; refresh_token: string | null; expires_at: string | null; username: string } | null {
  const row = db.prepare("SELECT access_token, refresh_token, expires_at, extra_data FROM oauth_tokens WHERE platform = 'reddit'").get() as any;
  if (!row) return null;
  let extra: any = {};
  try { extra = JSON.parse(row.extra_data || '{}'); } catch {}
  return { access_token: row.access_token, refresh_token: row.refresh_token, expires_at: row.expires_at, username: extra.username || '' };
}

export function saveRedditToken(db: any, t: { access_token: string; refresh_token?: string | null; expires_in?: number; scope?: string; username?: string }) {
  const prev = getRedditToken(db);
  const expiresAt = new Date(Date.now() + Math.max(60, (t.expires_in || 3600) - 120) * 1000).toISOString();
  const extra = JSON.stringify({ username: t.username ?? prev?.username ?? '' });
  db.prepare(`INSERT INTO oauth_tokens (platform, access_token, refresh_token, expires_at, scope, extra_data)
    VALUES ('reddit',?,?,?,?,?)
    ON CONFLICT(platform) DO UPDATE SET access_token = excluded.access_token,
      refresh_token = COALESCE(excluded.refresh_token, oauth_tokens.refresh_token),
      expires_at = excluded.expires_at, scope = COALESCE(excluded.scope, oauth_tokens.scope),
      extra_data = excluded.extra_data, updated_at = datetime('now')`)
    .run(t.access_token, t.refresh_token ?? null, expiresAt, t.scope ?? null, extra);
}

/** Comments and posts made in the last 24 hours (a rolling day, so no time zone is assumed). */
export function postedLastDay(db: any): { comments: number; posts: number; lastAt: string | null } {
  ensureSchema(db);
  const r = db.prepare(`SELECT
      SUM(CASE WHEN kind = 'comment' THEN 1 ELSE 0 END) AS comments,
      SUM(CASE WHEN kind = 'post' THEN 1 ELSE 0 END) AS posts
    FROM reddit_drafts WHERE status = 'posted' AND posted_at >= datetime('now', '-1 day')`).get() as any;
  const last = db.prepare(`SELECT MAX(posted_at) AS at FROM reddit_drafts WHERE status = 'posted'`).get() as any;
  return { comments: r?.comments || 0, posts: r?.posts || 0, lastAt: last?.at || null };
}

export function counts(db: any) {
  ensureSchema(db);
  const rows = db.prepare('SELECT status, COUNT(*) AS c FROM reddit_drafts GROUP BY status').all() as any[];
  const out: Record<string, number> = {};
  for (const r of rows) out[r.status] = r.c;
  const t = db.prepare("SELECT COUNT(*) AS c FROM reddit_threads WHERE found_at >= datetime('now', '-7 days')").get() as any;
  out.threads_week = t?.c || 0;
  return out;
}

/** An r/ community saved under Project Assets, offered as the owned community. */
export function ownedFromAssets(db: any): string[] {
  try {
    const rows = db.prepare("SELECT handle FROM project_assets WHERE platform = 'reddit' AND state = 'active' AND handle LIKE 'r/%'").all() as any[];
    return rows.map(r => cleanSubName(r.handle)).filter(Boolean);
  } catch {
    return [];
  }
}
