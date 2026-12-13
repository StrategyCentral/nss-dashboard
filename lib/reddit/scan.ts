/**
 * Find threads worth a reply: each watched subreddit's newest posts, plus a
 * search for the website's topics. Every thread gets a fit score; the ones at
 * or above the minimum are kept as candidates for drafting.
 */
import { RedditClient, type RedditPost } from './api';
import { ensureSchema, getSettings, lines, listSubreddits, logActivity, type Subreddit } from './store';

export function termHits(text: string, terms: string[]): string[] {
  const t = text.toLowerCase();
  return terms.filter(term => {
    const esc = term.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`, 'i').test(t);
  });
}

const QUESTION = /\?\s*$|^(how|what|which|who|why|where|when|best|any|anyone|should|is|are|can|does|do|help|looking for|recommend)/i;

export function scoreThread(p: RedditPost, sub: Subreddit, topics: string[], nowSec = Date.now() / 1000): { score: number; matched: string[] } {
  let score = 0;
  const ageH = (nowSec - p.created_utc) / 3600;
  if (ageH <= 24) score += 2; else if (ageH <= 72) score += 1;
  if (QUESTION.test(p.title.trim())) score += 1;
  if (p.num_comments === 0) score += 0.5;
  else if (p.num_comments <= 40) score += 1;
  else if (p.num_comments > 150) score -= 1;
  const matched = termHits(`${p.title}\n${p.selftext || ''}`, topics);
  score += Math.min(3, matched.length);
  if (sub.tolerance === 'high') score += 0.5;
  if (sub.tolerance === 'low') score -= 0.5;
  return { score: Math.round(score * 10) / 10, matched };
}

export async function runScan(db: any): Promise<{ looked: number; kept: number; errors: string[] }> {
  ensureSchema(db);
  const s = getSettings(db);
  const reddit = new RedditClient(db);
  const subs = listSubreddits(db, true);
  const topics = lines(s.topics);
  const me = (reddit.username || '').toLowerCase();
  const maxAge = s.max_thread_age_days * 86400;
  const now = Date.now() / 1000;
  const upsert = db.prepare(`INSERT INTO reddit_threads (id, subreddit, title, permalink, author, created_utc, num_comments, score, selftext, fit_score, matched)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET num_comments = excluded.num_comments, score = excluded.score, fit_score = excluded.fit_score, matched = excluded.matched`);
  let looked = 0, kept = 0;
  const errors: string[] = [];

  for (const sub of subs) {
    const seen = new Map<string, RedditPost>();
    try {
      for (const p of await reddit.newPosts(sub.name, 50)) seen.set(p.name, p);
      if (topics.length) {
        const q = topics.slice(0, 12).map(t => (t.includes(' ') ? `"${t}"` : t)).join(' OR ');
        for (const p of await reddit.search(sub.name, q, 25)) seen.set(p.name, p);
      }
    } catch (e: any) {
      errors.push(`r/${sub.name}: ${e.message}`);
      continue;
    }
    for (const p of seen.values()) {
      looked++;
      if (p.locked || p.archived || p.stickied || p.over_18 || p.removed_by_category) continue;
      if (now - p.created_utc > maxAge) continue;
      if (me && p.author?.toLowerCase() === me) continue;
      const { score, matched } = scoreThread(p, sub, topics, now);
      if (score < s.min_fit_score) continue;
      upsert.run(p.name, p.subreddit || sub.name, p.title, p.permalink, p.author || '', Math.round(p.created_utc), p.num_comments || 0, p.score || 0, String(p.selftext || '').slice(0, 6000), score, matched.join(', '));
      kept++;
    }
  }
  // Threads too old to answer drop out of the list.
  db.prepare(`UPDATE reddit_threads SET state = 'expired' WHERE state = 'candidate' AND created_utc < ?`).run(Math.round(now - maxAge));
  db.prepare(`UPDATE reddit_settings SET last_scan_at = datetime('now') WHERE id = 1`).run();
  logActivity(db, 'scan', `Looked at ${looked} threads in ${subs.length} subreddits, kept ${kept}${errors.length ? `; ${errors.length} subreddit(s) failed` : ''}`);
  for (const e of errors) logActivity(db, 'error', e);
  return { looked, kept, errors };
}
