// Reddit Engine: overview and settings for the website on screen.
//
//   GET  /api/reddit          connection, settings, subreddits, counts, today's caps, recent activity
//   POST /api/reddit          { settings?: {...}, subreddits?: [...] }   admin
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { currentAccountId, getDb } from '@/lib/db';
import { redditApp, redirectUri } from '@/lib/reddit/api';
import { jobFor } from '@/lib/reddit/jobs';
import { isClaudeConfigured, REDDIT_MODEL } from '@/lib/reddit/llm';
import {
  counts, ensureSchema, getRedditToken, getSettings, listSubreddits, ownedFromAssets, postedLastDay, saveSettings, saveSubreddits,
} from '@/lib/reddit/store';

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const db = getDb();
  ensureSchema(db);
  const token = getRedditToken(db);
  const accountId = currentAccountId();
  return NextResponse.json({
    canEdit: session.role === 'admin',
    connected: !!token?.refresh_token,
    username: token?.username || '',
    appSaved: !!redditApp(db),
    redirectUri: redirectUri(),
    claude: { configured: isClaudeConfigured(), model: REDDIT_MODEL },
    settings: getSettings(db),
    subreddits: listSubreddits(db),
    counts: counts(db),
    lastDay: postedLastDay(db),
    ownedSuggestions: ownedFromAssets(db),
    job: jobFor(accountId),
    activity: db.prepare('SELECT id, at, kind, subreddit, url, note FROM reddit_activity ORDER BY id DESC LIMIT 100').all(),
  });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const db = getDb();
  ensureSchema(db);
  if (body.settings && typeof body.settings === 'object') saveSettings(db, body.settings);
  if (Array.isArray(body.subreddits)) saveSubreddits(db, body.subreddits);
  return NextResponse.json({ ok: true, settings: getSettings(db), subreddits: listSubreddits(db) });
}
