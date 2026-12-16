'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Header, REDDIT_ORANGE, api, useOverview, type Overview } from '../_shared';
import { useSignInLinks } from '@/lib/full-screen';

type Sub = Overview['subreddits'][number];

const FACTS_HINT = `What the business is, who it is for, prices, how refunds and support work, honest limits.
Only what is written here can be said about you. Example:
- Acme Paving lays driveways in Melbourne's south east. Quotes are free.
- Exposed aggregate from $95 per square metre. 7 year workmanship guarantee.
- We do not do commercial car parks.`;

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="form-label">{label}</label>
      {children}
      {hint && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{hint}</div>}
    </div>
  );
}

function SettingsInner() {
  const { data: o, error, reload } = useOverview();
  const params = useSearchParams();
  const [s, setS] = useState<any>(null);
  const [subs, setSubs] = useState<Sub[]>([]);
  const [newSub, setNewSub] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  // Reddit's sign-in page will not load inside the Hub's frame: there, Connect opens a new tab.
  const { framed, signInLink } = useSignInLinks();

  useEffect(() => { if (o) { setS(o.settings); setSubs(o.subreddits); } }, [o]);

  if (error) return <div className="card">{error}</div>;
  if (!o || !s) return <div style={{ color: 'var(--muted)', fontSize: 13 }}>Loading…</div>;
  const can = o.canEdit;
  const set = (k: string, v: any) => setS((p: any) => ({ ...p, [k]: v }));
  const success = params.get('success') === 'reddit';
  const failed = params.get('error');

  async function save() {
    setBusy(true); setSaved('');
    const { ok, d } = await api('/api/reddit', { settings: s, subreddits: subs });
    setBusy(false);
    setSaved(ok ? 'Saved.' : d.error || 'Could not save.');
    if (ok) reload();
  }
  async function disconnect() {
    if (!confirm('Disconnect the Reddit account from this website? Drafts stay; nothing more is posted until you connect again.')) return;
    await api('/api/oauth/disconnect', { platform: 'reddit' });
    reload();
  }
  function addSub() {
    const name = newSub.trim().replace(/^\/?r\//i, '').replace(/[^A-Za-z0-9_]/g, '');
    if (!name || subs.some(x => x.name.toLowerCase() === name.toLowerCase())) { setNewSub(''); return; }
    setSubs([...subs, { id: 0, name, tolerance: 'low', allow_links: 0, active: 1, notes: '' }]);
    setNewSub('');
  }

  return (
    <div style={{ maxWidth: 900 }}>
      <Header title="Reddit settings" sub="One Reddit account per website. The engine never asks for a Reddit password: you sign in on reddit.com and approve access." />
      {success && <div className="card" style={{ borderColor: 'rgba(168,207,69,0.4)', color: 'var(--green)', marginBottom: 16 }}>✓ Reddit connected{o.username ? ` as u/${o.username}` : ''}.</div>}
      {failed && <div className="card" style={{ borderColor: 'rgba(255,107,107,0.4)', color: '#ff6b6b', marginBottom: 16 }}>Reddit connection failed ({failed}). {failed === 'reddit_auth' ? 'Open the suite at its own address (not inside the Hub), sign in as an admin, and try again.' : failed === 'reddit_app' ? 'Save the Reddit app first under Settings → Connections → Reddit.' : 'Check the Reddit app id, secret and redirect URI, then try again.'}</div>}

      {/* Account */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: 1 }}>
            <div className="section-title" style={{ fontSize: 16 }}>Reddit account</div>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
              {o.connected ? <>Connected as <b style={{ color: 'var(--text)' }}>u/{o.username}</b>.</> : !o.appSaved ? <>First save the Reddit app (client id and secret) under <Link href="/admin/connections#reddit" style={{ color: REDDIT_ORANGE }}>Settings → Connections → Reddit</Link>.</> : 'Not connected.'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>Use a real account that says who it is (company name in the name or bio). Redirect URI for the Reddit app: <code style={{ color: 'var(--yellow)' }}>{o.redirectUri}</code></div>
          </div>
          {can && o.appSaved && (o.connected ? (
            <>
              <a {...signInLink('/api/oauth/reddit')} className="btn btn-ghost" style={{ fontSize: 12, textDecoration: 'none' }}>↻ Reconnect{framed ? ' ↗' : ''}</a>
              <button onClick={disconnect} className="btn btn-ghost" style={{ fontSize: 12, color: '#ff6b6b' }}>Disconnect</button>
            </>
          ) : (
            <a {...signInLink('/api/oauth/reddit')} className="btn btn-pink" style={{ fontSize: 12, textDecoration: 'none', background: REDDIT_ORANGE }}>{framed ? 'Connect Reddit ↗' : 'Connect Reddit →'}</a>
          ))}
        </div>
        {framed && can && o.appSaved && (
          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 8 }}>
            Reddit&apos;s sign-in page will not open inside the Hub, so {o.connected ? 'Reconnect' : 'Connect'} opens it in a new tab, in this website. When Reddit says you are connected, close that tab and refresh this page.
          </div>
        )}
        <div style={{ marginTop: 14, display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 13 }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: can ? 'pointer' : 'default' }}>
            <input type="checkbox" disabled={!can} checked={!!s.enabled} onChange={e => set('enabled', e.target.checked)} /> Engine on (posts approved items by itself)
          </label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: can ? 'pointer' : 'default' }}>
            <input type="checkbox" disabled={!can} checked={!!s.auto_scan} onChange={e => set('auto_scan', e.target.checked)} /> Find threads and draft replies once a day
          </label>
        </div>
        {!o.claude.configured && <div style={{ fontSize: 12, color: 'var(--yellow)', marginTop: 10 }}>Claude is not set up on the suite (ANTHROPIC_API_KEY), so drafting will not work yet.</div>}
      </div>

      {/* What may be said */}
      <div className="card" style={{ marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="section-title" style={{ fontSize: 16 }}>What Claude may say</div>
        <Field label="Fact sheet" hint="The only facts Claude may state about the business. Anything not here is never claimed.">
          <textarea className="form-input" rows={12} disabled={!can} value={s.brand_facts} onChange={e => set('brand_facts', e.target.value)} placeholder={FACTS_HINT} />
        </Field>
        <Field label="Disclosure line" hint="Added to the end of every reply that names the business. Required by Reddit's rules and consumer law when you promote your own product.">
          <input className="form-input" disabled={!can} value={s.disclosure} onChange={e => set('disclosure', e.target.value)} placeholder="Disclosure: I work for Acme Paving, so weigh my bias accordingly." />
        </Field>
        <Field label="Voice rules (optional)" hint="Extra rules for tone and words, one per line.">
          <textarea className="form-input" rows={4} disabled={!can} value={s.voice_rules} onChange={e => set('voice_rules', e.target.value)} />
        </Field>
        <div className="grid-2">
          <Field label="Topics to look for" hint="One per line. Threads mentioning these score higher and are searched for.">
            <textarea className="form-input" rows={6} disabled={!can} value={s.topics} onChange={e => set('topics', e.target.value)} />
          </Field>
          <Field label="Your names" hint="Business and product names, one per line. Used to check a reply for a mention before it posts.">
            <textarea className="form-input" rows={6} disabled={!can} value={s.brand_terms} onChange={e => set('brand_terms', e.target.value)} />
          </Field>
        </div>
      </div>

      {/* Subreddits */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="section-title" style={{ fontSize: 16 }}>Subreddits to watch</div>
        <p className="section-sub" style={{ marginBottom: 12 }}>Read each subreddit&apos;s rules first. Low: help only, never name the business. Medium: name it only when someone asks for tools. High: a relevant mention is fine. One reply per subreddit per day at most.</p>
        {subs.length > 0 && (
          <table className="data-table" style={{ marginBottom: 12 }}>
            <thead><tr><th>Subreddit</th><th>Tolerance</th><th>Links</th><th>On</th><th /></tr></thead>
            <tbody>
              {subs.map((x, i) => (
                <tr key={x.name}>
                  <td><a href={`https://www.reddit.com/r/${x.name}/about/rules`} target="_blank" rel="noopener noreferrer" style={{ color: REDDIT_ORANGE }}>r/{x.name}</a></td>
                  <td>
                    <select className="form-input" style={{ padding: '6px 10px', width: 120 }} disabled={!can} value={x.tolerance}
                      onChange={e => setSubs(subs.map((y, j) => (j === i ? { ...y, tolerance: e.target.value as Sub['tolerance'] } : y)))}>
                      <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
                    </select>
                  </td>
                  <td><input type="checkbox" disabled={!can} checked={!!x.allow_links} onChange={e => setSubs(subs.map((y, j) => (j === i ? { ...y, allow_links: e.target.checked ? 1 : 0 } : y)))} aria-label={`Links allowed in r/${x.name}`} /></td>
                  <td><input type="checkbox" disabled={!can} checked={!!x.active} onChange={e => setSubs(subs.map((y, j) => (j === i ? { ...y, active: e.target.checked ? 1 : 0 } : y)))} aria-label={`Watch r/${x.name}`} /></td>
                  <td>{can && <button className="btn btn-ghost" style={{ fontSize: 11, padding: '4px 10px' }} onClick={() => setSubs(subs.filter((_, j) => j !== i))}>Remove</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {can && (
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="form-input" value={newSub} onChange={e => setNewSub(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSub(); } }} placeholder="r/subreddit" style={{ maxWidth: 260 }} />
            <button className="btn btn-ghost" onClick={addSub} style={{ fontSize: 12 }}>Add</button>
          </div>
        )}
      </div>

      {/* Own community + limits */}
      <div className="card" style={{ marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="section-title" style={{ fontSize: 16 }}>Your community and limits</div>
        <div className="grid-2">
          <Field label="Community (owned subreddit)" hint={o.ownedSuggestions.length ? `Found in Project Assets: ${o.ownedSuggestions.map(n => `r/${n}`).join(', ')}` : 'The subreddit the business runs. The connected account must moderate it.'}>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="form-input" disabled={!can} value={s.owned_subreddit} onChange={e => set('owned_subreddit', e.target.value)} placeholder="r/YourCommunity" />
              {can && !s.owned_subreddit && o.ownedSuggestions[0] && <button className="btn btn-ghost" style={{ fontSize: 12 }} onClick={() => set('owned_subreddit', o.ownedSuggestions[0])}>Use r/{o.ownedSuggestions[0]}</button>}
            </div>
          </Field>
          <Field label="Footer on community posts" hint="Added under every post in your community. Say who posts and any commission you earn.">
            <textarea className="form-input" rows={3} disabled={!can} value={s.post_footer} onChange={e => set('post_footer', e.target.value)} />
          </Field>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
          {[
            ['max_comments_per_day', 'Replies per 24h'],
            ['max_posts_per_day', 'Posts per 24h'],
            ['min_gap_minutes', 'Minutes between posts'],
            ['max_thread_age_days', 'Oldest thread (days)'],
            ['drafts_per_run', 'Drafts per run'],
            ['min_fit_score', 'Lowest fit score'],
            ['min_confidence', 'Lowest confidence (0 to 1)'],
          ].map(([k, label]) => (
            <Field key={k} label={label}>
              <input className="form-input" type="number" step="any" disabled={!can} value={s[k]} onChange={e => set(k, e.target.value)} />
            </Field>
          ))}
        </div>
        <div style={{ fontSize: 11, color: 'var(--muted)' }}>A new account should start slow: help only, no mentions, for the first week or two. Reddit scores accounts from day one and bans for patterns, not single posts.</div>
      </div>

      {can && (
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', position: 'sticky', bottom: 12 }}>
          <button className="btn btn-pink" disabled={busy} onClick={save} style={{ background: REDDIT_ORANGE }}>{busy ? 'Saving…' : 'Save settings'}</button>
          {saved && <span style={{ fontSize: 12, color: saved === 'Saved.' ? 'var(--green)' : '#ff6b6b' }}>{saved}</span>}
        </div>
      )}
    </div>
  );
}

export default function RedditSettingsPage() {
  return <Suspense fallback={null}><SettingsInner /></Suspense>;
}
