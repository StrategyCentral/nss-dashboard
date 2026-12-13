// Reddit Engine: threads the scanner found for the website on screen.
//   GET /api/reddit/threads
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { ensureSchema } from '@/lib/reddit/store';

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const db = getDb();
  ensureSchema(db);
  const threads = db.prepare(`SELECT id, subreddit, title, permalink, author, created_utc, num_comments, score, fit_score, matched, state, state_note, found_at
    FROM reddit_threads ORDER BY found_at DESC, fit_score DESC LIMIT 300`).all();
  return NextResponse.json({ threads });
}
