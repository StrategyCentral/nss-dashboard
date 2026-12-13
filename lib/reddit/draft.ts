/**
 * Draft one reply per candidate thread with Claude. Every draft waits for a
 * person (status 'pending'); nothing here posts.
 */
import { getPlatformDb } from '../db';
import { RedditClient } from './api';
import { ClaudeRefused, claudeJson } from './llm';
import { termHits } from './scan';
import { ensureSchema, getSettings, lines, logActivity, subCfg, type RedditSettings, type Subreddit } from './store';

export const DRAFT_SCHEMA = {
  type: 'object',
  properties: {
    fit: { type: 'boolean', description: 'true only if a genuinely useful reply from us belongs in this thread' },
    fit_reason: { type: 'string', description: 'one sentence: why it fits or why not' },
    comment: { type: 'string', description: 'the reply, ready to post; empty when fit is false' },
    mentions_brand: { type: 'boolean', description: 'true if the reply names anything of ours' },
    confidence: { type: 'number', description: '0 to 1: how sure you are this reply helps and breaks no rule' },
    risk_flags: { type: 'array', items: { type: 'string' }, description: 'anything a reviewer should check before approving' },
  },
  required: ['fit', 'fit_reason', 'comment', 'mentions_brand', 'confidence', 'risk_flags'],
  additionalProperties: false,
};

export function accountInfo(accountId: number): { name: string; domain: string } {
  try {
    const r = getPlatformDb().prepare('SELECT name, domain FROM accounts WHERE id = ?').get(accountId) as any;
    return { name: r?.name || 'this business', domain: r?.domain || '' };
  } catch {
    return { name: 'this business', domain: '' };
  }
}

export function draftSystemPrompt(s: RedditSettings, acct: { name: string; domain: string }, username: string): string {
  return `You write Reddit replies for ${acct.name}${acct.domain ? ` (${acct.domain})` : ''}, posted openly from the account u/${username || 'the business account'}. A person reads every draft before anything is posted.

Decide whether this thread is one where a genuinely useful reply from us belongs. If it is, write the reply.

Hard rules:
1. Help first. Answer what the poster actually asked, with specifics they can use today. The reply must be worth reading with our name taken out.
2. Most good replies mention nothing of ours. Name something of ours only when it truly answers the question, at most once, never in the first sentence, and only where the subreddit's tolerance allows it (given with the thread).
3. If the reply names anything of ours, end with this exact line on its own: "${s.disclosure || 'Disclosure: I work for ' + acct.name + '.'}"
4. No links unless the thread says links are allowed.
5. State only facts about us that appear in the fact sheet below. If the fact sheet does not cover it, do not say it. Never invent numbers, results, reviews, ratings, customer counts or win rates.
6. Never pretend to be a customer or a neutral stranger, never write a testimonial, never attack a competitor with claims you cannot back.
7. Sound like a person who knows the subject: plain words, no marketing language, no hashtags, no emoji, no headings, no em dashes. Use a list only if the question asks for one.
8. 60 to 220 words.
9. Set fit to false for rants, memes, threads already answered well, crises, anything off topic for us, and threads where the only thing to add would be a plug.

Subreddit tolerance, given with each thread:
- low: no mention of anything of ours at all; pure help.
- medium: a mention only if the poster asks for tools, products or recommendations.
- high: a relevant mention is fine.
${s.voice_rules.trim() ? `\nVoice rules from the owner:\n${s.voice_rules.trim()}\n` : ''}
Fact sheet (the only facts about us you may use):
${s.brand_facts.trim() || '(empty: mention nothing of ours)'}`;
}

function ago(createdUtc: number): string {
  const h = Math.max(0, (Date.now() / 1000 - createdUtc) / 3600);
  return h < 1 ? 'under an hour' : h < 48 ? `${Math.round(h)} hours` : `${Math.round(h / 24)} days`;
}

export function threadPrompt(t: any, sub: Subreddit, owned: boolean, replies: { author: string; body: string; score: number }[]): string {
  const links = owned || sub.allow_links ? 'links allowed' : 'no links';
  const top = replies.slice(0, 10).map(r => `- (score ${r.score}) ${r.body.replace(/\s+/g, ' ').slice(0, 400)}`).join('\n');
  return `Subreddit: r/${t.subreddit} (tolerance: ${owned ? 'high (our own community)' : sub.tolerance}; ${links})
Title: ${t.title}
Posted ${ago(t.created_utc)} ago by u/${t.author} · ${t.num_comments} comments · score ${t.score}

Body:
${(t.selftext || '(no body text)').slice(0, 3500)}

Top replies so far:
${top || '(none yet)'}`;
}

/** Does this text name anything of ours? Uses the brand terms when set, else Claude's own flag. */
export function mentionsUs(text: string, s: RedditSettings, fallback: boolean): boolean {
  const terms = lines(s.brand_terms);
  return terms.length ? termHits(text, terms).length > 0 : fallback;
}

export async function runDrafts(db: any, accountId: number, limit?: number): Promise<{ drafted: number; skipped: number; failed: number }> {
  ensureSchema(db);
  const s = getSettings(db);
  const reddit = new RedditClient(db);
  const acct = accountInfo(accountId);
  const system = draftSystemPrompt(s, acct, reddit.username);
  const owned = s.owned_subreddit.toLowerCase();
  const rows = db.prepare(`SELECT * FROM reddit_threads WHERE state = 'candidate'
      AND id NOT IN (SELECT thread_id FROM reddit_drafts WHERE thread_id IS NOT NULL)
    ORDER BY fit_score DESC, created_utc DESC LIMIT ?`).all(limit ?? s.drafts_per_run) as any[];
  const setState = db.prepare('UPDATE reddit_threads SET state = ?, state_note = ? WHERE id = ?');
  const insert = db.prepare(`INSERT INTO reddit_drafts (kind, thread_id, subreddit, body, mentions_brand, confidence, fit_reason, risk_flags, source)
    VALUES ('comment',?,?,?,?,?,?,?,'scan')`);
  let drafted = 0, skipped = 0, failed = 0;

  for (const t of rows) {
    const sub = subCfg(db, t.subreddit);
    const isOwned = owned && t.subreddit.toLowerCase() === owned;
    try {
      const replies = await reddit.topComments(t.id.replace(/^t3_/, '')).catch(() => []);
      const out = await claudeJson<any>({ system, user: threadPrompt(t, sub, !!isOwned, replies), schema: DRAFT_SCHEMA, effort: 'medium' });
      const conf = Math.max(0, Math.min(1, Number(out.confidence) || 0));
      if (!out.fit || !String(out.comment || '').trim() || conf < s.min_confidence) {
        setState.run('skipped', String(out.fit_reason || (conf < s.min_confidence ? 'Low confidence' : 'Not a fit')).slice(0, 300), t.id);
        skipped++;
        continue;
      }
      let body = String(out.comment).trim();
      const flags: string[] = Array.isArray(out.risk_flags) ? out.risk_flags.map(String).slice(0, 8) : [];
      const named = mentionsUs(body, s, !!out.mentions_brand);
      if (named && !isOwned && s.disclosure && !body.includes(s.disclosure)) body = `${body}\n\n${s.disclosure}`;
      if (named && !isOwned && sub.tolerance === 'low') flags.unshift(`Names us in r/${sub.name}, which is set to low tolerance: take the mention out or skip`);
      insert.run(t.id, t.subreddit, body, named ? 1 : 0, conf, String(out.fit_reason || '').slice(0, 300), JSON.stringify(flags));
      setState.run('drafted', '', t.id);
      drafted++;
    } catch (e: any) {
      if (e instanceof ClaudeRefused) { setState.run('skipped', 'Claude declined to draft this thread', t.id); skipped++; continue; }
      failed++;
      logActivity(db, 'error', `Draft failed for "${t.title.slice(0, 80)}": ${e.message}`, { subreddit: t.subreddit });
      if (/ANTHROPIC_API_KEY|authentication|401/i.test(e.message)) break;
    }
  }
  logActivity(db, 'draft', `Drafted ${drafted} replies, skipped ${skipped}${failed ? `, ${failed} failed` : ''}`);
  return { drafted, skipped, failed };
}
