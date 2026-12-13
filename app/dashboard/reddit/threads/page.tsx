'use client';
import { useEffect, useState } from 'react';
import { Header, REDDIT_ORANGE, ago, api } from '../_shared';

const STATE: Record<string, string> = { candidate: 'Waiting to draft', drafted: 'Drafted', skipped: 'Skipped', expired: 'Too old' };

export default function RedditThreadsPage() {
  const [rows, setRows] = useState<any[] | null>(null);
  useEffect(() => { api('/api/reddit/threads').then(({ d }) => setRows(d.threads || [])); }, []);

  return (
    <div>
      <Header title="Threads found" sub="What the scanner kept from the watched subreddits: newest posts plus a search for your topics. Fit score counts freshness, question-shaped titles, reply count and topic matches." />
      {rows === null ? <div style={{ color: 'var(--muted)', fontSize: 13 }}>Loading…</div> : rows.length === 0 ? (
        <div className="card" style={{ color: 'var(--muted)', fontSize: 13 }}>No threads yet. Connect Reddit, pick subreddits and topics on Settings, then press "Find threads" on the Queue tab.</div>
      ) : (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="data-table">
            <thead><tr><th>Fit</th><th>Thread</th><th>Subreddit</th><th>Posted</th><th>Replies</th><th>Matched</th><th>State</th></tr></thead>
            <tbody>
              {rows.map(t => (
                <tr key={t.id}>
                  <td style={{ fontWeight: 700 }}>{t.fit_score}</td>
                  <td style={{ maxWidth: 420 }}><a href={`https://www.reddit.com${t.permalink}`} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text)' }}>{t.title}</a></td>
                  <td style={{ color: REDDIT_ORANGE }}>r/{t.subreddit}</td>
                  <td>{ago(t.created_utc)}</td>
                  <td>{t.num_comments}</td>
                  <td style={{ fontSize: 12, color: 'var(--muted)' }}>{t.matched || '—'}</td>
                  <td style={{ fontSize: 12 }} title={t.state_note || ''}>{STATE[t.state] || t.state}{t.state_note ? ` · ${t.state_note.slice(0, 60)}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
