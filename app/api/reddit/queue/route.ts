// Reddit Engine queue: drafted replies and posts waiting for a person.
//
//   GET  /api/reddit/queue?view=waiting|posted|all
//   POST /api/reddit/queue  { action: 'approve' | 'skip' | 'save' | 'retry' | 'unapprove', id, body?, title?, scheduled_for? }   admin
//
// Approve tries to post straight away. If a rule says "not yet" (daily cap,
// gap between posts, a future date) it stays approved and the timer sends it.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { runPoster } from '@/lib/reddit/post';
import { ensureSchema } from '@/lib/reddit/store';

const VIEWS: Record<string, string> = {
  waiting: "d.status IN ('pending','approved','posting','failed')",
  posted: "d.status = 'posted'",
  closed: "d.status IN ('skipped','expired')",
  all: '1 = 1',
};

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const db = getDb();
  ensureSchema(db);
  const view = new URL(req.url).searchParams.get('view') || 'waiting';
  const where = VIEWS[view] || VIEWS.waiting;
  const rows = db.prepare(`SELECT d.*, t.title AS thread_title, t.permalink, t.author, t.created_utc, t.num_comments, t.score, t.fit_score
    FROM reddit_drafts d LEFT JOIN reddit_threads t ON t.id = d.thread_id
    WHERE ${where}
    ORDER BY CASE d.status WHEN 'failed' THEN 0 WHEN 'pending' THEN 1 WHEN 'approved' THEN 2 ELSE 3 END,
      COALESCE(d.scheduled_for, '0000'), d.id DESC
    LIMIT 300`).all();
  return NextResponse.json({ drafts: rows });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { action, id, body, title, scheduled_for } = await req.json().catch(() => ({}));
  const db = getDb();
  ensureSchema(db);
  const d = db.prepare('SELECT * FROM reddit_drafts WHERE id = ?').get(Number(id)) as any;
  if (!d) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (['posted', 'posting'].includes(d.status) && action !== 'save') return NextResponse.json({ error: 'Already posted' }, { status: 409 });

  // Any edit sent along is saved first, whatever the action.
  if (typeof body === 'string' && body.trim() && d.status !== 'posted') {
    db.prepare(`UPDATE reddit_drafts SET body = ?, updated_at = datetime('now') WHERE id = ?`).run(body.trim().slice(0, 10000), d.id);
  }
  if (typeof title === 'string' && d.kind === 'post' && d.status !== 'posted') {
    db.prepare(`UPDATE reddit_drafts SET title = ?, updated_at = datetime('now') WHERE id = ?`).run(title.trim().slice(0, 300), d.id);
  }
  if (scheduled_for !== undefined && d.kind === 'post' && d.status !== 'posted') {
    const v = /^\d{4}-\d{2}-\d{2}$/.test(String(scheduled_for)) ? String(scheduled_for) : null;
    db.prepare(`UPDATE reddit_drafts SET scheduled_for = ?, updated_at = datetime('now') WHERE id = ?`).run(v, d.id);
  }

  if (action === 'save') return NextResponse.json({ ok: true, message: 'Saved.' });
  if (action === 'skip') {
    db.prepare(`UPDATE reddit_drafts SET status = 'skipped', status_note = 'Skipped by ' || ?, updated_at = datetime('now') WHERE id = ?`).run(session.email, d.id);
    return NextResponse.json({ ok: true, message: 'Skipped.' });
  }
  if (action === 'unapprove') {
    db.prepare(`UPDATE reddit_drafts SET status = 'pending', status_note = '', approved_at = NULL, updated_at = datetime('now') WHERE id = ? AND status = 'approved'`).run(d.id);
    return NextResponse.json({ ok: true, message: 'Back in the queue.' });
  }
  if (action === 'approve' || action === 'retry') {
    db.prepare(`UPDATE reddit_drafts SET status = 'approved', status_note = '', approved_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(d.id);
    const r = await runPoster(db, d.id);
    const after = db.prepare('SELECT status, status_note, posted_url FROM reddit_drafts WHERE id = ?').get(d.id) as any;
    return NextResponse.json({ ok: after.status !== 'failed', status: after.status, message: after.status === 'posted' ? 'Posted.' : after.status_note || r.message, url: after.posted_url });
  }
  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
