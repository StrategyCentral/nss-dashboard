/**
 * The website's own community (r/<owned_subreddit>): a planned run of posts,
 * and one open "is it legit?" thread per product. Everything is drafted into
 * the queue as 'pending'; a person approves each post.
 */
import { accountInfo } from './draft';
import { claudeJson, claudeJsonLong } from './llm';
import { ensureSchema, getSettings, logActivity, type RedditSettings } from './store';

const CAL_SCHEMA = {
  type: 'object',
  properties: {
    posts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          day_offset: { type: 'integer', description: '0 = the start date, 1 = the day after, and so on' },
          type: { type: 'string', description: 'question, guide, comparison, myth-check, weekly thread, update or similar' },
          title: { type: 'string' },
          body: { type: 'string', description: 'Reddit markdown, without the footer' },
        },
        required: ['day_offset', 'type', 'title', 'body'],
        additionalProperties: false,
      },
    },
  },
  required: ['posts'],
  additionalProperties: false,
};

const THREAD_SCHEMA = {
  type: 'object',
  properties: { title: { type: 'string' }, body: { type: 'string', description: 'Reddit markdown, without the footer' } },
  required: ['title', 'body'],
  additionalProperties: false,
};

function ownedSystem(s: RedditSettings, acct: { name: string; domain: string }): string {
  return `You write posts for r/${s.owned_subreddit}, a Reddit community run openly by ${acct.name}${acct.domain ? ` (${acct.domain})` : ''}. A person approves every post before it goes up.

Non-negotiables:
1. Facts about us come only from the fact sheet and the source notes below. Do not invent numbers, results, reviews, ratings or customer counts.
2. Anything simulated, estimated or modelled is called that, every time it appears.
3. Claims about other companies are stated as what they publish, and allegations stay allegations, with no new claims of our own.
4. Comparisons are fair: they name where we are weaker, not only where we win.
5. Each post is useful on its own to someone who never buys anything from us.
6. Plain words, no hype, no clickbait, no capitals for shouting, no em dashes, no emoji.
7. Do not add a footer or sign-off: the suite adds the community footer itself.
${s.voice_rules.trim() ? `\nVoice rules from the owner:\n${s.voice_rules.trim()}\n` : ''}
Fact sheet:
${s.brand_facts.trim() || '(empty)'}`;
}

function addDays(start: string, n: number): string {
  const d = new Date(`${start}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export async function runCalendar(db: any, accountId: number, opts: { count: number; start?: string; notes?: string }): Promise<number> {
  ensureSchema(db);
  const s = getSettings(db);
  if (!s.owned_subreddit) throw new Error('Set the community name (owned subreddit) on Reddit → Settings first.');
  const count = Math.max(1, Math.min(30, Math.round(opts.count || 10)));
  const start = /^\d{4}-\d{2}-\d{2}$/.test(opts.start || '') ? opts.start! : new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const acct = accountInfo(accountId);
  const user = `Plan ${count} posts for r/${s.owned_subreddit}, one a day at most, starting ${start}. Mix the types so the community has questions to answer, guides to keep and comparisons to argue about. Spread day_offset values from 0 to ${Math.max(count - 1, 0)} or more.
${opts.notes?.trim() ? `\nSource notes for this batch (facts you may use):\n${opts.notes.trim().slice(0, 20000)}` : ''}`;
  const out = await claudeJsonLong<{ posts: any[] }>({ system: ownedSystem(s, acct), user, schema: CAL_SCHEMA, effort: 'high' });
  const ins = db.prepare(`INSERT INTO reddit_drafts (kind, subreddit, title, body, source, scheduled_for, fit_reason) VALUES ('post',?,?,?,'calendar',?,?)`);
  let n = 0;
  for (const p of (out.posts || []).slice(0, count)) {
    if (!String(p.title || '').trim() || !String(p.body || '').trim()) continue;
    ins.run(s.owned_subreddit, String(p.title).slice(0, 300), String(p.body), addDays(start, Math.max(0, Math.round(Number(p.day_offset) || 0))), String(p.type || '').slice(0, 60));
    n++;
  }
  logActivity(db, 'draft', `Planned ${n} posts for r/${s.owned_subreddit} from ${start}`, { subreddit: s.owned_subreddit });
  return n;
}

export async function runLegitThreads(db: any, accountId: number, products: string[]): Promise<number> {
  ensureSchema(db);
  const s = getSettings(db);
  if (!s.owned_subreddit) throw new Error('Set the community name (owned subreddit) on Reddit → Settings first.');
  const acct = accountInfo(accountId);
  const ins = db.prepare(`INSERT INTO reddit_drafts (kind, subreddit, title, body, source, fit_reason) VALUES ('post',?,?,?,'legit',?)`);
  let n = 0;
  for (const product of products.map(p => p.trim()).filter(Boolean).slice(0, 10)) {
    const user = `Write the official open thread for "${product}", the one people find when they search "is ${product} legit". It is posted by the company itself and says so in the first line.
Open with who we are and what ${product} is, then its weak points and limits before anything good, then what it costs and how refunds and support work (only what the fact sheet says), then invite the hardest questions. Promise that critical replies will not be deleted. End with an invitation like "Your turn: ask anything."
The title is a plain question or statement such as "Is ${product} legit? Ask the team anything, critical questions included".`;
    const out = await claudeJson<{ title: string; body: string }>({ system: ownedSystem(s, acct), user, schema: THREAD_SCHEMA, effort: 'high' });
    if (!out.title?.trim() || !out.body?.trim()) continue;
    ins.run(s.owned_subreddit, out.title.slice(0, 300), out.body, `Official open thread: ${product}`.slice(0, 300));
    n++;
  }
  logActivity(db, 'draft', `Drafted ${n} official open thread(s) for r/${s.owned_subreddit}`, { subreddit: s.owned_subreddit });
  return n;
}
