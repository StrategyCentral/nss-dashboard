/**
 * A small Reddit API client (OAuth2, oauth.reddit.com). No password is ever
 * asked for or stored: the website's owner signs in on reddit.com and the
 * suite keeps the refresh token (oauth_tokens, platform 'reddit').
 *
 * The Reddit app (client id + secret) is typed on Settings → Connections and
 * kept in api_keys as reddit_client_id / reddit_client_secret. A website that
 * has none borrows the first website's app, then the REDDIT_CLIENT_ID /
 * REDDIT_CLIENT_SECRET env vars. One app can sign in many Reddit accounts.
 */
import { getPlatformDb } from '../db';
import { getRedditToken, saveRedditToken } from './store';

export const REDDIT_SCOPES = 'identity read submit history';

// Overridable only so the engine can be tested against a local fake Reddit.
const WWW = (process.env.REDDIT_WWW_BASE || 'https://www.reddit.com').replace(/\/$/, '');
const OAUTH = (process.env.REDDIT_OAUTH_BASE || 'https://oauth.reddit.com').replace(/\/$/, '');

export interface RedditApp { clientId: string; clientSecret: string }

function keyFrom(db: any, service: string): string {
  try {
    const r = db.prepare('SELECT key_value FROM api_keys WHERE service = ?').get(service) as any;
    return (r?.key_value || '').trim();
  } catch {
    return '';
  }
}

export function redditApp(db: any): RedditApp | null {
  const sources: (() => RedditApp)[] = [
    () => ({ clientId: keyFrom(db, 'reddit_client_id'), clientSecret: keyFrom(db, 'reddit_client_secret') }),
    () => { const p = getPlatformDb(); return { clientId: keyFrom(p, 'reddit_client_id'), clientSecret: keyFrom(p, 'reddit_client_secret') }; },
    () => ({ clientId: (process.env.REDDIT_CLIENT_ID || '').trim(), clientSecret: (process.env.REDDIT_CLIENT_SECRET || '').trim() }),
  ];
  for (const s of sources) {
    try {
      const a = s();
      if (a.clientId && a.clientSecret) return a;
    } catch {}
  }
  return null;
}

export function redirectUri(): string {
  return `${(process.env.NEXTAUTH_URL || '').replace(/\/$/, '')}/api/oauth/callback/reddit`;
}

export function userAgent(username?: string): string {
  return `web:ace-marketing-suite:v1.0 (by /u/${username || 'ACEMarketingSuite'})`;
}

export function authorizeUrl(app: RedditApp, state: string): string {
  const q = new URLSearchParams({
    client_id: app.clientId, response_type: 'code', state,
    redirect_uri: redirectUri(), duration: 'permanent', scope: REDDIT_SCOPES,
  });
  return `${WWW}/api/v1/authorize?${q}`;
}

async function tokenRequest(app: RedditApp, form: Record<string, string>) {
  const r = await fetch(`${WWW}/api/v1/access_token`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${app.clientId}:${app.clientSecret}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': userAgent(),
    },
    body: new URLSearchParams(form),
    cache: 'no-store',
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error(`Reddit token ${r.status}: ${d.error || d.message || 'no token'}`);
  return d as { access_token: string; refresh_token?: string; expires_in: number; scope?: string };
}

/** Finish the browser sign-in: swap the code for tokens and learn the username. */
export async function exchangeCode(db: any, code: string): Promise<string> {
  const app = redditApp(db);
  if (!app) throw new Error('No Reddit app saved');
  const t = await tokenRequest(app, { grant_type: 'authorization_code', code, redirect_uri: redirectUri() });
  const me = await fetch(`${OAUTH}/api/v1/me`, {
    headers: { Authorization: `Bearer ${t.access_token}`, 'User-Agent': userAgent() }, cache: 'no-store',
  }).then(r => r.json()).catch(() => ({}));
  saveRedditToken(db, { ...t, username: me?.name || '' });
  return me?.name || '';
}

export class RedditError extends Error {
  constructor(message: string, public status = 0) { super(message); }
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export interface RedditPost {
  id: string; name: string; subreddit: string; title: string; selftext: string; author: string;
  permalink: string; created_utc: number; num_comments: number; score: number;
  locked: boolean; archived: boolean; stickied: boolean; over_18: boolean; removed_by_category?: string | null;
}

/** Signed in as the website's Reddit account. */
export class RedditClient {
  private app: RedditApp;
  readonly username: string;
  private token: string;
  private expires: number;

  constructor(private db: any) {
    const app = redditApp(db);
    const t = getRedditToken(db);
    if (!app) throw new RedditError('No Reddit app saved. Add it under Settings → Connections → Reddit.');
    if (!t?.refresh_token) throw new RedditError('Reddit is not connected for this website.');
    this.app = app;
    this.username = t.username;
    this.token = t.access_token;
    this.expires = t.expires_at ? new Date(t.expires_at).getTime() : 0;
  }

  private async refresh() {
    const t = getRedditToken(this.db);
    if (!t?.refresh_token) throw new RedditError('Reddit is not connected for this website.');
    const fresh = await tokenRequest(this.app, { grant_type: 'refresh_token', refresh_token: t.refresh_token });
    saveRedditToken(this.db, fresh);
    this.token = fresh.access_token;
    this.expires = Date.now() + (fresh.expires_in - 120) * 1000;
  }

  private async call(method: 'GET' | 'POST', path: string, params: Record<string, string | number> = {}, retried = false): Promise<any> {
    if (!this.token || Date.now() >= this.expires) await this.refresh();
    const qs = new URLSearchParams(Object.entries({ raw_json: 1, ...params }).map(([k, v]) => [k, String(v)]));
    const url = `${OAUTH}${path}${method === 'GET' ? `?${qs}` : ''}`;
    const r = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        'User-Agent': userAgent(this.username),
        ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      },
      body: method === 'POST' ? qs : undefined,
      cache: 'no-store',
    });
    if (r.status === 401 && !retried) { await this.refresh(); return this.call(method, path, params, true); }
    if (r.status === 429) throw new RedditError('Reddit says slow down (429). The next run will carry on.', 429);
    const remaining = Number(r.headers.get('x-ratelimit-remaining'));
    const reset = Number(r.headers.get('x-ratelimit-reset'));
    if (Number.isFinite(remaining) && remaining < 3 && Number.isFinite(reset)) await sleep(Math.min(reset, 15) * 1000);
    const text = await r.text();
    let d: any = null;
    try { d = JSON.parse(text); } catch {}
    if (!r.ok) throw new RedditError(`Reddit ${r.status} on ${path}: ${(d?.message || d?.error || text).toString().slice(0, 200)}`, r.status);
    return d;
  }

  me() { return this.call('GET', '/api/v1/me'); }

  async about(sub: string) {
    const d = await this.call('GET', `/r/${encodeURIComponent(sub)}/about`);
    return d?.data || null;
  }

  private posts(d: any): RedditPost[] {
    return (d?.data?.children || []).filter((c: any) => c.kind === 't3').map((c: any) => c.data as RedditPost);
  }

  async newPosts(sub: string, limit = 50) {
    return this.posts(await this.call('GET', `/r/${encodeURIComponent(sub)}/new`, { limit }));
  }

  async search(sub: string, q: string, limit = 25) {
    return this.posts(await this.call('GET', `/r/${encodeURIComponent(sub)}/search`, { q, restrict_sr: 1, sort: 'new', t: 'week', limit }));
  }

  /** Top-level comments of a thread, for context when drafting. */
  async topComments(id36: string, limit = 12): Promise<{ author: string; body: string; score: number }[]> {
    const d = await this.call('GET', `/comments/${encodeURIComponent(id36)}`, { limit, depth: 1, sort: 'top' });
    const list = Array.isArray(d) ? d[1]?.data?.children || [] : [];
    return list.filter((c: any) => c.kind === 't1').map((c: any) => ({ author: c.data.author, body: String(c.data.body || ''), score: c.data.score || 0 }));
  }

  /** Reply to a thread. Returns the comment's link. */
  async comment(parentFullname: string, text: string): Promise<string> {
    const d = await this.call('POST', '/api/comment', { api_type: 'json', thing_id: parentFullname, text });
    const errs = d?.json?.errors || [];
    if (errs.length) throw new RedditError(`Reddit refused the comment: ${errs.map((e: any) => e.join(' ')).join('; ')}`);
    const c = d?.json?.data?.things?.[0]?.data;
    return c?.permalink ? `https://www.reddit.com${c.permalink}` : '';
  }

  /** A text post. Returns its link. */
  async submit(sub: string, title: string, text: string): Promise<string> {
    const d = await this.call('POST', '/api/submit', { api_type: 'json', kind: 'self', sr: sub, title, text, resubmit: 'true' });
    const errs = d?.json?.errors || [];
    if (errs.length) throw new RedditError(`Reddit refused the post: ${errs.map((e: any) => e.join(' ')).join('; ')}`);
    return d?.json?.data?.url || '';
  }
}
