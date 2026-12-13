/**
 * Background runs. Drafting a batch with Claude takes minutes, longer than a
 * web request should wait, so a button starts a job and the page checks on it.
 * One job per website at a time. Each job is handed its own website's
 * database up front (getAccountDb), so it never depends on who is signed in.
 *
 * The timer (startRedditScheduler, started from instrumentation.ts) wakes
 * every 10 minutes: for each website with the engine switched on it sends any
 * approved draft that is allowed now, and once a day finds and drafts threads.
 * Set REDDIT_SCHEDULER=off to stop the timer; buttons still work.
 */
import { getAccountDb, listAccountIds } from '../db';
import { runDrafts } from './draft';
import { runPoster } from './post';
import { runScan } from './scan';
import { ensureSchema, getRedditToken, getSettings, logActivity } from './store';

export interface JobState {
  kind: string;
  startedAt: string;
  finishedAt: string | null;
  ok: boolean | null;
  message: string;
}

const g = globalThis as any;
const jobs: Map<number, JobState> = g.__redditJobs || (g.__redditJobs = new Map());

export function jobFor(accountId: number): JobState | null {
  return jobs.get(accountId) || null;
}

export function isRunning(accountId: number): boolean {
  const j = jobs.get(accountId);
  return !!j && !j.finishedAt;
}

/** Start work for one website. Returns false if that website already has a job running. */
export function startJob(accountId: number, kind: string, fn: (db: any) => Promise<string>): boolean {
  if (isRunning(accountId)) return false;
  const state: JobState = { kind, startedAt: new Date().toISOString(), finishedAt: null, ok: null, message: 'Working…' };
  jobs.set(accountId, state);
  const db = getAccountDb(accountId);
  fn(db)
    .then(msg => { state.ok = true; state.message = msg; })
    .catch((e: any) => {
      state.ok = false; state.message = e?.message || 'Failed';
      try { logActivity(db, 'error', `${kind}: ${state.message}`); } catch {}
    })
    .finally(() => { state.finishedAt = new Date().toISOString(); });
  return true;
}

export async function findAndDraft(db: any, accountId: number): Promise<string> {
  const scan = await runScan(db);
  const d = await runDrafts(db, accountId);
  return `Looked at ${scan.looked} threads, kept ${scan.kept}. Drafted ${d.drafted} replies, skipped ${d.skipped}${d.failed ? `, ${d.failed} failed` : ''}.${scan.errors.length ? ` ${scan.errors.length} subreddit(s) could not be read: see Activity.` : ''}`;
}

const SCAN_EVERY_HOURS = 20;

async function tick() {
  for (const id of listAccountIds()) {
    try {
      const db = getAccountDb(id);
      ensureSchema(db);
      const s = getSettings(db);
      if (!s.enabled || !getRedditToken(db)?.refresh_token || isRunning(id)) continue;
      const approved = (db.prepare("SELECT COUNT(*) AS c FROM reddit_drafts WHERE status = 'approved'").get() as any).c;
      if (approved) await runPoster(db);
      const last = s.last_scan_at ? new Date(`${s.last_scan_at.replace(' ', 'T')}Z`).getTime() : 0;
      if (s.auto_scan && Date.now() - last > SCAN_EVERY_HOURS * 3600000) startJob(id, 'Daily find and draft', db2 => findAndDraft(db2, id));
    } catch (e: any) {
      console.error(`[reddit] account ${id}:`, e?.message);
    }
  }
}

export function startRedditScheduler() {
  if (g.__redditTimer || process.env.REDDIT_SCHEDULER === 'off') return;
  g.__redditTimer = setInterval(() => { tick().catch(e => console.error('[reddit] tick', e?.message)); }, 10 * 60 * 1000);
  setTimeout(() => { tick().catch(() => {}); }, 60 * 1000);
  console.log('> Reddit Engine timer on (every 10 minutes)');
}
