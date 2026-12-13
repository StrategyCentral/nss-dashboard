// Reddit Engine: the website's own community.
//
//   POST /api/reddit/owned  { action: 'calendar', count?, start?, notes? }   admin  plan posts (background)
//   POST /api/reddit/owned  { action: 'legit', products: string[] }         admin  official open threads (background)
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { currentAccountId, getDb } from '@/lib/db';
import { jobFor, startJob } from '@/lib/reddit/jobs';
import { runCalendar, runLegitThreads } from '@/lib/reddit/owned';
import { ensureSchema, getSettings, lines } from '@/lib/reddit/store';

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const accountId = currentAccountId();
  const db = getDb();
  ensureSchema(db);
  if (!getSettings(db).owned_subreddit) return NextResponse.json({ error: 'Set the community name on Reddit → Settings first.' }, { status: 400 });

  let started = false;
  if (body.action === 'calendar') {
    const opts = { count: Number(body.count) || 10, start: String(body.start || ''), notes: String(body.notes || '') };
    started = startJob(accountId, 'Plan community posts', async d => `Planned ${await runCalendar(d, accountId, opts)} posts. They are in the queue.`);
  } else if (body.action === 'legit') {
    const products = Array.isArray(body.products) ? body.products.map(String) : lines(String(body.products || ''));
    if (!products.length) return NextResponse.json({ error: 'Name at least one product.' }, { status: 400 });
    started = startJob(accountId, 'Draft open threads', async d => `Drafted ${await runLegitThreads(d, accountId, products)} open thread(s). They are in the queue.`);
  } else {
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  }
  if (!started) return NextResponse.json({ error: 'A run is already going for this website.', job: jobFor(accountId) }, { status: 409 });
  return NextResponse.json({ ok: true, job: jobFor(accountId) });
}
