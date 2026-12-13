'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Header, JobBar, REDDIT_ORANGE, api, useJob, useOverview } from '../_shared';

export default function RedditCommunityPage() {
  const { data: o, error, reload } = useOverview();
  const [posts, setPosts] = useState<any[] | null>(null);
  const [count, setCount] = useState(10);
  const [start, setStart] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [products, setProducts] = useState('');
  const [msg, setMsg] = useState('');
  const loadPosts = async () => {
    const { d } = await api('/api/reddit/queue?view=all');
    setPosts((d.drafts || []).filter((x: any) => x.kind === 'post'));
  };
  const { job, setJob } = useJob(o?.job ?? null, () => { loadPosts(); reload(); });
  useEffect(() => { loadPosts(); }, []);

  async function go(body: object) {
    setMsg('');
    const { ok, d } = await api('/api/reddit/owned', body);
    if (ok) setJob(d.job); else setMsg(d.error || 'Could not start.');
  }

  if (error) return <div className="card">{error}</div>;
  if (!o) return <div style={{ color: 'var(--muted)', fontSize: 13 }}>Loading…</div>;
  const owned = o.settings?.owned_subreddit;
  const running = !!job && !job.finishedAt;

  return (
    <div>
      <Header title="Your community" sub="A subreddit the business runs openly. Plan posts from your fact sheet, and write one official open thread per product so people searching 'is it legit' find your honest answer. Every post waits in the Queue for approval." />
      {!owned ? (
        <div className="card" style={{ fontSize: 13 }}>
          Set the community name first on <Link href="/dashboard/reddit/settings" style={{ color: REDDIT_ORANGE }}>Reddit → Settings</Link>.
          <div style={{ color: 'var(--muted)', marginTop: 6 }}>The subreddit has to exist on Reddit and the connected account has to be a moderator of it. New accounts cannot create subreddits, so create it from an older account and add the business account as a moderator.</div>
        </div>
      ) : (
        <>
          <JobBar job={job} />
          {msg && <div style={{ fontSize: 12, color: '#ff6b6b', marginBottom: 12 }}>{msg}</div>}
          <div className="grid-2" style={{ marginBottom: 20 }}>
            <div className="card">
              <div className="section-title" style={{ fontSize: 16 }}>Plan posts for r/{owned}</div>
              <p className="section-sub" style={{ marginBottom: 12 }}>Claude drafts a run of posts, one a day at most, from the fact sheet plus any notes you add here.</p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                <div><label className="form-label" htmlFor="cal-count">How many</label><input id="cal-count" className="form-input" type="number" min={1} max={30} value={count} onChange={e => setCount(Number(e.target.value))} /></div>
                <div><label className="form-label" htmlFor="cal-start">Starting</label><input id="cal-start" className="form-input" type="date" value={start} onChange={e => setStart(e.target.value)} /></div>
              </div>
              <label className="form-label" htmlFor="cal-notes">Source notes for this batch (optional)</label>
              <textarea id="cal-notes" className="form-input" rows={5} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Paste facts, data or a changelog Claude may use for these posts." />
              {o.canEdit && <button className="btn btn-pink" disabled={running} onClick={() => go({ action: 'calendar', count, start, notes })} style={{ marginTop: 10, background: REDDIT_ORANGE, opacity: running ? 0.6 : 1 }}>{running ? 'Working…' : 'Plan posts'}</button>}
            </div>
            <div className="card">
              <div className="section-title" style={{ fontSize: 16 }}>Official open threads</div>
              <p className="section-sub" style={{ marginBottom: 12 }}>One thread per product, posted by the business and saying so: weak points first, costs and refunds from the fact sheet, then an open invitation for hard questions.</p>
              <label className="form-label" htmlFor="legit-products">Products, one per line</label>
              <textarea id="legit-products" className="form-input" rows={5} value={products} onChange={e => setProducts(e.target.value)} />
              {o.canEdit && <button className="btn btn-pink" disabled={running || !products.trim()} onClick={() => go({ action: 'legit', products })} style={{ marginTop: 10, background: REDDIT_ORANGE, opacity: running || !products.trim() ? 0.6 : 1 }}>{running ? 'Working…' : 'Draft open threads'}</button>}
            </div>
          </div>
          <div className="section-title" style={{ fontSize: 16, marginBottom: 10 }}>Posts for r/{owned}</div>
          {posts === null ? <div style={{ color: 'var(--muted)', fontSize: 13 }}>Loading…</div> : posts.length === 0 ? (
            <div className="card" style={{ color: 'var(--muted)', fontSize: 13 }}>No posts planned yet.</div>
          ) : (
            <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
              <table className="data-table">
                <thead><tr><th>Date</th><th>Title</th><th>Kind</th><th>Status</th></tr></thead>
                <tbody>
                  {posts.map(p => (
                    <tr key={p.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{p.scheduled_for || 'when approved'}</td>
                      <td>{p.posted_url ? <a href={p.posted_url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text)' }}>{p.title} ↗</a> : p.title}</td>
                      <td style={{ fontSize: 12, color: 'var(--muted)' }}>{p.source === 'legit' ? 'Open thread' : p.fit_reason || 'Post'}</td>
                      <td style={{ fontSize: 12 }}>{p.status}{p.status_note ? ` · ${p.status_note}` : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 10 }}>Edit and approve posts on the <Link href="/dashboard/reddit/queue" style={{ color: REDDIT_ORANGE }}>Queue</Link>. An approved post goes up on its date.</p>
        </>
      )}
    </div>
  );
}
