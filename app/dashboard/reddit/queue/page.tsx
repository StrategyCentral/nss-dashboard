'use client';
import { useEffect, useState } from 'react';
import { Header, JobBar, Readiness, REDDIT_ORANGE, StatusStrip, ago, api, useJob, useOverview } from '../_shared';

type Row = any;

const STATUS_STYLE: Record<string, { label: string; color: string }> = {
  pending: { label: 'Waiting for you', color: 'var(--yellow)' },
  approved: { label: 'Approved, waiting for a slot', color: 'var(--blue)' },
  posting: { label: 'Posting…', color: 'var(--blue)' },
  failed: { label: 'Failed', color: '#ff6b6b' },
  posted: { label: 'Posted', color: 'var(--green)' },
  skipped: { label: 'Skipped', color: 'var(--muted)' },
  expired: { label: 'Too old', color: 'var(--muted)' },
};

function DraftCard({ d, canEdit, onChanged }: { d: Row; canEdit: boolean; onChanged: () => void }) {
  const [body, setBody] = useState<string>(d.body);
  const [title, setTitle] = useState<string>(d.title || '');
  const [date, setDate] = useState<string>(d.scheduled_for || '');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const st = STATUS_STYLE[d.status] || STATUS_STYLE.pending;
  const flags: string[] = (() => { try { return JSON.parse(d.risk_flags || '[]'); } catch { return []; } })();
  const isPost = d.kind === 'post';
  const editable = canEdit && ['pending', 'approved', 'failed'].includes(d.status);
  const dirty = body !== d.body || title !== (d.title || '') || date !== (d.scheduled_for || '');
  const words = body.trim().split(/\s+/).filter(Boolean).length;

  async function act(action: string) {
    setBusy(action); setNote('');
    const { d: r } = await api('/api/reddit/queue', { action, id: d.id, body, ...(isPost ? { title, scheduled_for: date || null } : {}) });
    setBusy('');
    setNote(r.message || r.error || '');
    if (r.url) window.open(r.url, '_blank', 'noopener');
    onChanged();
  }

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ color: REDDIT_ORANGE, fontWeight: 700 }}>r/{d.subreddit}</span>
            <span>{isPost ? (d.source === 'legit' ? 'Official open thread' : 'Community post') : 'Reply'}</span>
            {!isPost && d.created_utc && <span>thread {ago(d.created_utc)} · {d.num_comments} comments · score {d.score}</span>}
            {d.confidence != null && <span>confidence {Math.round(d.confidence * 100)}%</span>}
            {d.mentions_brand ? <span style={{ color: 'var(--yellow)' }}>names us</span> : <span>no mention of us</span>}
          </div>
          {!isPost && (
            <a href={`https://www.reddit.com${d.permalink}`} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 700, color: 'var(--text)', fontSize: 14 }}>{d.thread_title} ↗</a>
          )}
          {d.fit_reason && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{isPost ? 'Type: ' : 'Why: '}{d.fit_reason}</div>}
        </div>
        <span className="badge" style={{ background: `${st.color}1f`, color: st.color, border: `1px solid ${st.color}55` }}>{st.label}</span>
      </div>
      <div style={{ padding: '14px 20px' }}>
        {flags.length > 0 && (
          <div style={{ fontSize: 12, color: 'var(--yellow)', marginBottom: 10 }}>
            {flags.map((f, i) => <div key={i}>⚠ {f}</div>)}
          </div>
        )}
        {d.status_note && <div style={{ fontSize: 12, color: d.status === 'failed' ? '#ff6b6b' : 'var(--blue)', marginBottom: 10 }}>{d.status_note}</div>}
        {isPost && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 170px', gap: 10, marginBottom: 10 }}>
            <input className="form-input" value={title} disabled={!editable} onChange={e => setTitle(e.target.value)} placeholder="Title" aria-label="Post title" />
            <input className="form-input" type="date" value={date} disabled={!editable} onChange={e => setDate(e.target.value)} aria-label="Post on" />
          </div>
        )}
        <textarea className="form-input" value={body} disabled={!editable} onChange={e => setBody(e.target.value)} rows={Math.min(18, Math.max(5, Math.ceil(body.length / 90)))}
          style={{ fontFamily: 'inherit', lineHeight: 1.5, resize: 'vertical' }} aria-label="Text to post" />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, color: 'var(--muted)', marginRight: 'auto' }}>{words} words{d.posted_url ? '' : ''}</span>
          {d.posted_url && <a href={d.posted_url} target="_blank" rel="noopener noreferrer" className="btn btn-ghost" style={{ fontSize: 12, padding: '6px 12px' }}>Open on Reddit ↗</a>}
          {editable && dirty && <button className="btn btn-ghost" disabled={!!busy} onClick={() => act('save')} style={{ fontSize: 12, padding: '6px 12px' }}>{busy === 'save' ? 'Saving…' : 'Save edit'}</button>}
          {editable && <button className="btn btn-ghost" disabled={!!busy} onClick={() => act('skip')} style={{ fontSize: 12, padding: '6px 12px' }}>Skip</button>}
          {canEdit && d.status === 'approved' && <button className="btn btn-ghost" disabled={!!busy} onClick={() => act('unapprove')} style={{ fontSize: 12, padding: '6px 12px' }}>Hold</button>}
          {canEdit && ['pending', 'failed'].includes(d.status) && (
            <button className="btn btn-pink" disabled={!!busy} onClick={() => act(d.status === 'failed' ? 'retry' : 'approve')} style={{ fontSize: 12, padding: '6px 14px', background: REDDIT_ORANGE }}>
              {busy ? 'Working…' : d.status === 'failed' ? 'Try again' : 'Approve and post'}
            </button>
          )}
        </div>
        {note && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>{note}</div>}
      </div>
    </div>
  );
}

export default function RedditQueuePage() {
  const { data: o, error, reload } = useOverview();
  const [view, setView] = useState<'waiting' | 'posted' | 'closed'>('waiting');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState('');
  const loadRows = async () => { const { d } = await api(`/api/reddit/queue?view=${view}`); setRows(d.drafts || []); };
  const { job, setJob } = useJob(o?.job ?? null, () => { loadRows(); reload(); });
  useEffect(() => { loadRows(); }, [view]);

  async function find() {
    setMsg('');
    const { ok, d } = await api('/api/reddit/run', { step: 'find' });
    if (ok) setJob(d.job); else setMsg(d.error || 'Could not start.');
  }

  if (error) return <div className="card">{error}</div>;
  if (!o) return <div style={{ color: 'var(--muted)', fontSize: 13 }}>Loading…</div>;
  const running = !!job && !job.finishedAt;

  return (
    <div>
      <Header title="Reddit queue" sub="Replies and posts Claude drafted. Edit anything, then approve: it posts now, or as soon as the daily limit and the gap between posts allow." />
      <Readiness o={o} />
      <StatusStrip o={o} />
      <JobBar job={job} />
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
        {(['waiting', 'posted', 'closed'] as const).map(v => (
          <button key={v} onClick={() => setView(v)} className="btn btn-ghost"
            style={{ fontSize: 12, padding: '6px 14px', ...(view === v ? { borderColor: REDDIT_ORANGE, color: REDDIT_ORANGE } : {}) }}>
            {v === 'waiting' ? 'Waiting' : v === 'posted' ? 'Posted' : 'Skipped and expired'}
          </button>
        ))}
        <span style={{ flex: 1 }} />
        {o.canEdit && o.connected && (
          <button className="btn btn-pink" disabled={running} onClick={find} style={{ fontSize: 12, padding: '8px 14px', background: REDDIT_ORANGE, opacity: running ? 0.6 : 1 }}>
            {running ? 'Working…' : 'Find threads and draft replies now'}
          </button>
        )}
      </div>
      {msg && <div style={{ fontSize: 12, color: '#ff6b6b', marginBottom: 12 }}>{msg}</div>}
      {rows === null ? (
        <div style={{ color: 'var(--muted)', fontSize: 13 }}>Loading…</div>
      ) : rows.length === 0 ? (
        <div className="card" style={{ color: 'var(--muted)', fontSize: 13 }}>
          {view === 'waiting' ? (o.connected ? 'Nothing waiting. The engine looks for threads once a day when it is switched on, or press "Find threads and draft replies now".' : 'Connect Reddit on the Settings tab to start.') : 'Nothing here yet.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {rows.map(d => <DraftCard key={`${d.id}-${d.updated_at}`} d={d} canEdit={o.canEdit} onChanged={() => { loadRows(); reload(); }} />)}
        </div>
      )}
    </div>
  );
}
