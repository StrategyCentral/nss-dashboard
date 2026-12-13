// Reddit Engine runs for the website on screen.
//
//   GET  /api/reddit/run                      the current or last job
//   POST /api/reddit/run  { step: 'find' | 'scan' | 'draft' | 'post' }   admin, or a scheduler
//        with x-cron-key: <SEO_CRON_KEY> and x-account-id: <website id>
//
// Finding and drafting run in the background (minutes); posting runs inline.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { currentAccountId, getDb } from '@/lib/db';
import { runDrafts } from '@/lib/reddit/draft';
import { findAndDraft, jobFor, startJob } from '@/lib/reddit/jobs';
import { runPoster } from '@/lib/reddit/post';
import { runScan } from '@/lib/reddit/scan';
import { ensureSchema, getRedditToken } from '@/lib/reddit/store';

function isScheduler(req: NextRequest): boolean {
  const key = process.env.SEO_CRON_KEY;
  return Boolean(key) && req.headers.get('x-cron-key') === key;
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ job: jobFor(currentAccountId()) });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!(session?.role === 'admin' || (!session && isScheduler(req)))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { step } = await req.json().catch(() => ({}));
  const accountId = currentAccountId();
  const db = getDb();
  ensureSchema(db);
  if (!getRedditToken(db)?.refresh_token) return NextResponse.json({ error: 'Connect Reddit for this website first (Reddit → Settings).' }, { status: 400 });

  if (step === 'post') {
    const r = await runPoster(db);
    return NextResponse.json({ ok: true, message: r.posted.length ? `Posted ${r.posted.length}.` : r.message });
  }
  const work: Record<string, [string, (db: any) => Promise<string>]> = {
    find: ['Find and draft', d => findAndDraft(d, accountId)],
    scan: ['Find threads', async d => { const s = await runScan(d); return `Looked at ${s.looked} threads, kept ${s.kept}.`; }],
    draft: ['Draft replies', async d => { const r = await runDrafts(d, accountId); return `Drafted ${r.drafted}, skipped ${r.skipped}${r.failed ? `, ${r.failed} failed` : ''}.`; }],
  };
  const w = work[step];
  if (!w) return NextResponse.json({ error: 'Unknown step' }, { status: 400 });
  if (!startJob(accountId, w[0], w[1])) return NextResponse.json({ error: 'A run is already going for this website.', job: jobFor(accountId) }, { status: 409 });
  return NextResponse.json({ ok: true, job: jobFor(accountId) });
}
