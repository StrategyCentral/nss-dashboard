'use client';
import { Header, REDDIT_ORANGE, useOverview } from '../_shared';

const KIND: Record<string, { label: string; color: string }> = {
  comment: { label: 'Reply posted', color: 'var(--green)' },
  post: { label: 'Post published', color: 'var(--green)' },
  scan: { label: 'Looked for threads', color: 'var(--blue)' },
  draft: { label: 'Drafted', color: 'var(--yellow)' },
  connect: { label: 'Connected', color: 'var(--green)' },
  error: { label: 'Problem', color: '#ff6b6b' },
};

export default function RedditActivityPage() {
  const { data: o, error } = useOverview();
  if (error) return <div className="card">{error}</div>;
  if (!o) return <div style={{ color: 'var(--muted)', fontSize: 13 }}>Loading…</div>;
  return (
    <div>
      <Header title="Reddit activity" sub="Everything the engine did for this website, newest first. Times are UTC." />
      {o.activity.length === 0 ? <div className="card" style={{ color: 'var(--muted)', fontSize: 13 }}>Nothing yet.</div> : (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="data-table">
            <thead><tr><th>When</th><th>What</th><th>Where</th><th>Detail</th></tr></thead>
            <tbody>
              {o.activity.map(a => {
                const k = KIND[a.kind] || { label: a.kind, color: 'var(--muted)' };
                return (
                  <tr key={a.id}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{a.at?.slice(0, 16)}</td>
                    <td style={{ color: k.color, whiteSpace: 'nowrap' }}>{k.label}</td>
                    <td style={{ color: REDDIT_ORANGE }}>{a.subreddit ? `r/${a.subreddit}` : ''}</td>
                    <td style={{ fontSize: 12 }}>{a.note} {a.url && <a href={a.url} target="_blank" rel="noopener noreferrer">open ↗</a>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
