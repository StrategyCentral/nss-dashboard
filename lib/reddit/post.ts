/**
 * Posting, with the guard rails. Only drafts a person approved are ever sent.
 * A draft that breaks a rule goes back to the queue with the reason; one that
 * only has to wait (daily cap, gap between posts, a future date) stays approved
 * and the next run sends it.
 */
import { RedditClient } from './api';
import { mentionsUs } from './draft';
import { ensureSchema, getSettings, logActivity, postedLastDay, subCfg, type Draft, type RedditSettings } from './store';

export type CheckResult = { ok: true } | { wait: string } | { block: string } | { expire: string };

const LINK = /(https?:\/\/|www\.)\S+/i;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function checkDraft(db: any, s: RedditSettings, d: Draft): CheckResult {
  const owned = !!s.owned_subreddit && d.subreddit.toLowerCase() === s.owned_subreddit.toLowerCase();
  const sub = subCfg(db, d.subreddit);

  if (d.kind === 'comment') {
    const t = d.thread_id ? db.prepare('SELECT created_utc FROM reddit_threads WHERE id = ?').get(d.thread_id) as any : null;
    if (!t) return { block: 'The thread for this reply is no longer on file.' };
    if (Date.now() / 1000 - t.created_utc > s.max_thread_age_days * 86400) return { expire: `The thread is older than ${s.max_thread_age_days} days.` };
  }
  if (d.kind === 'post' && !d.title?.trim()) return { block: 'A post needs a title.' };

  // Rules that need a person to edit the text.
  if (!owned && !sub.allow_links && LINK.test(`${d.title || ''} ${d.body}`)) return { block: `Has a link, and r/${d.subreddit} is set to no links. Take the link out and approve again.` };
  const named = mentionsUs(`${d.title || ''}\n${d.body}`, s, !!d.mentions_brand);
  if (named && !owned && sub.tolerance === 'low') return { block: `Names us, and r/${d.subreddit} is set to low tolerance. Take the mention out and approve again.` };
  if (named && !owned && s.disclosure && !d.body.includes(s.disclosure)) return { block: 'Names us without the disclosure line. Put the line back and approve again.' };

  // Rules that only mean "not yet".
  if (d.scheduled_for && d.scheduled_for > today()) return { wait: `Booked for ${d.scheduled_for}.` };
  const day = postedLastDay(db);
  if (d.kind === 'comment' && day.comments >= s.max_comments_per_day) return { wait: `Daily limit reached (${s.max_comments_per_day} replies in 24 hours).` };
  if (d.kind === 'post' && day.posts >= s.max_posts_per_day) return { wait: `Daily limit reached (${s.max_posts_per_day} posts in 24 hours).` };
  if (day.lastAt) {
    const next = new Date(`${day.lastAt.replace(' ', 'T')}Z`).getTime() + s.min_gap_minutes * 60000;
    if (Date.now() < next) return { wait: `Waiting ${s.min_gap_minutes} minutes between posts; next slot about ${new Date(next).toISOString().slice(11, 16)} UTC.` };
  }
  if (d.kind === 'comment' && !owned) {
    const r = db.prepare(`SELECT COUNT(*) AS c FROM reddit_drafts WHERE status = 'posted' AND kind = 'comment' AND subreddit = ? COLLATE NOCASE AND posted_at >= datetime('now', '-1 day')`).get(d.subreddit) as any;
    if (r?.c) return { wait: `Already replied in r/${d.subreddit} in the last 24 hours.` };
  }
  return { ok: true };
}

function setStatus(db: any, id: number, status: Draft['status'], note: string, extra: Record<string, any> = {}) {
  const cols = Object.keys(extra);
  db.prepare(`UPDATE reddit_drafts SET status = ?, status_note = ?, updated_at = datetime('now')${cols.map(c => `, ${c} = ?`).join('')} WHERE id = ?`)
    .run(status, note.slice(0, 400), ...cols.map(c => extra[c]), id);
}

/**
 * Send the approved drafts that are allowed now. At most one per run when a
 * gap is set, because the gap blocks the next one anyway.
 */
export async function runPoster(db: any, onlyId?: number): Promise<{ posted: string[]; waiting: number; blocked: number; message: string }> {
  ensureSchema(db);
  const s = getSettings(db);
  const approved = db.prepare(`SELECT * FROM reddit_drafts WHERE status = 'approved' ${onlyId ? 'AND id = ?' : ''} ORDER BY approved_at, id`).all(...(onlyId ? [onlyId] : [])) as Draft[];
  const posted: string[] = [];
  let waiting = 0, blocked = 0;
  let message = approved.length ? '' : 'Nothing approved to post.';
  let reddit: RedditClient | null = null;

  for (const d of approved) {
    const c = checkDraft(db, s, d);
    if ('expire' in c) { setStatus(db, d.id, 'expired', c.expire); message = c.expire; continue; }
    if ('block' in c) { setStatus(db, d.id, 'pending', c.block); blocked++; message = c.block; continue; }
    if ('wait' in c) { if (d.status_note !== c.wait) setStatus(db, d.id, 'approved', c.wait); waiting++; message = c.wait; continue; }

    // Claim it first so two runs can never send the same draft.
    const claimed = db.prepare(`UPDATE reddit_drafts SET status = 'posting', updated_at = datetime('now') WHERE id = ? AND status = 'approved'`).run(d.id);
    if (!claimed.changes) continue;
    try {
      reddit = reddit || new RedditClient(db);
      let url = '';
      if (d.kind === 'comment') {
        url = await reddit.comment(d.thread_id!, d.body);
      } else {
        const owned = !!s.owned_subreddit && d.subreddit.toLowerCase() === s.owned_subreddit.toLowerCase();
        const body = owned && s.post_footer.trim() && !d.body.includes(s.post_footer.trim()) ? `${d.body}\n\n---\n${s.post_footer.trim()}` : d.body;
        url = await reddit.submit(d.subreddit, d.title!, body);
      }
      setStatus(db, d.id, 'posted', '', { posted_url: url, posted_at: new Date().toISOString().replace('T', ' ').slice(0, 19) });
      logActivity(db, d.kind, `Posted ${d.kind === 'comment' ? 'a reply' : `"${d.title}"`} in r/${d.subreddit}`, { subreddit: d.subreddit, draft_id: d.id, url });
      posted.push(url);
      message = 'Posted.';
      if (s.min_gap_minutes > 0) break;
    } catch (e: any) {
      setStatus(db, d.id, 'failed', e.message || 'Posting failed');
      logActivity(db, 'error', `Posting failed in r/${d.subreddit}: ${e.message}`, { subreddit: d.subreddit, draft_id: d.id });
      message = e.message || 'Posting failed';
      if (/not connected|No Reddit app|401|403/i.test(e.message)) break;
    }
  }
  return { posted, waiting, blocked, message };
}
