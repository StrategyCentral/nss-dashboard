'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

export type Job = { kind: string; startedAt: string; finishedAt: string | null; ok: boolean | null; message: string } | null;

export type Overview = {
  canEdit: boolean;
  connected: boolean;
  username: string;
  appSaved: boolean;
  redirectUri: string;
  claude: { configured: boolean; model: string };
  settings: any;
  subreddits: { id: number; name: string; tolerance: 'low' | 'medium' | 'high'; allow_links: number; active: number; notes: string }[];
  counts: Record<string, number>;
  lastDay: { comments: number; posts: number; lastAt: string | null };
  ownedSuggestions: string[];
  job: Job;
  activity: { id: number; at: string; kind: string; subreddit: string; url: string; note: string }[];
};

export const REDDIT_ORANGE = '#FF4500';

export async function api(path: string, body?: object) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const d = await r.json().catch(() => ({}));
  return { ok: r.ok, d };
}

export function useOverview() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const { ok, d } = await api('/api/reddit');
    if (ok) { setData(d); setError(''); } else setError(d.error || 'Could not load Reddit.');
  }, []);
  useEffect(() => { load(); }, [load]);
  return { data, error, reload: load };
}

/** Watches the website's background run and calls onDone when it finishes. */
export function useJob(initial: Job, onDone?: () => void) {
  const [job, setJob] = useState<Job>(initial);
  const timer = useRef<any>(null);
  useEffect(() => { setJob(initial); }, [initial?.startedAt, initial?.finishedAt]);
  useEffect(() => {
    if (!job || job.finishedAt) return;
    timer.current = setInterval(async () => {
      const { ok, d } = await api('/api/reddit/run');
      if (!ok) return;
      setJob(d.job);
      if (d.job?.finishedAt) { clearInterval(timer.current); onDone?.(); }
    }, 4000);
    return () => clearInterval(timer.current);
  }, [job?.startedAt, job?.finishedAt]);
  return { job, setJob };
}

export function JobBar({ job }: { job: Job }) {
  if (!job) return null;
  const running = !job.finishedAt;
  const color = running ? 'var(--blue)' : job.ok ? 'var(--green)' : '#ff6b6b';
  return (
    <div style={{ border: `1px solid ${color}44`, background: `${color}14`, color, borderRadius: 10, padding: '10px 14px', fontSize: 13, marginBottom: 16, display: 'flex', gap: 10, alignItems: 'center' }}>
      <span style={{ fontWeight: 700 }}>{running ? '⟳' : job.ok ? '✓' : '!'} {job.kind}</span>
      <span style={{ color: 'var(--text)', opacity: 0.85 }}>{running ? 'Working… Claude reads each thread, so this takes a few minutes.' : job.message}</span>
    </div>
  );
}

/** What is missing before the engine can run, as links to fix each part. */
export function Readiness({ o }: { o: Overview }) {
  const steps: { done: boolean; label: string; href: string }[] = [
    { done: o.appSaved, label: 'Save the Reddit app (client id + secret)', href: '/admin/connections#reddit' },
    { done: o.connected, label: 'Connect the Reddit account', href: '/dashboard/reddit/settings' },
    { done: o.claude.configured, label: 'Claude key on the suite (ANTHROPIC_API_KEY)', href: '/dashboard/reddit/settings' },
    { done: !!o.settings?.brand_facts?.trim(), label: 'Write the fact sheet', href: '/dashboard/reddit/settings' },
    { done: o.subreddits.some(s => s.active), label: 'Pick subreddits to watch', href: '/dashboard/reddit/settings' },
  ];
  if (steps.every(s => s.done)) return null;
  return (
    <div className="card" style={{ marginBottom: 20, borderColor: `${REDDIT_ORANGE}44` }}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>Set up Reddit for this website</div>
      <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 12 }}>Nothing is posted without your approval. These are what the engine still needs:</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {steps.map(s => (
          <div key={s.label} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13 }}>
            <span style={{ width: 18, color: s.done ? 'var(--green)' : 'var(--muted)' }}>{s.done ? '✓' : '○'}</span>
            {s.done ? <span style={{ color: 'var(--muted)' }}>{s.label}</span> : <Link href={s.href} style={{ color: 'var(--text)' }}>{s.label} →</Link>}
          </div>
        ))}
      </div>
    </div>
  );
}

export function StatusStrip({ o }: { o: Overview }) {
  const s = o.settings || {};
  const tiles = [
    { label: 'Account', value: o.connected ? `u/${o.username || '?'}` : 'Not connected', sub: s.enabled ? 'Engine on' : 'Engine off (Settings)' },
    { label: 'Waiting for you', value: String(o.counts.pending || 0), sub: `${o.counts.approved || 0} approved, not posted yet` },
    { label: 'Replies, last 24h', value: `${o.lastDay.comments} / ${s.max_comments_per_day ?? 5}`, sub: `${o.lastDay.posts} / ${s.max_posts_per_day ?? 1} posts` },
    { label: 'Threads found, 7 days', value: String(o.counts.threads_week || 0), sub: s.last_scan_at ? `Last look ${s.last_scan_at.slice(0, 16)} UTC` : 'Not looked yet' },
  ];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 20 }}>
      {tiles.map(t => (
        <div key={t.label} className="stat-tile">
          <div className="label">{t.label}</div>
          <div style={{ fontSize: 20, fontWeight: 800, fontFamily: "'Barlow Condensed',sans-serif" }}>{t.value}</div>
          <div className="sub">{t.sub}</div>
        </div>
      ))}
    </div>
  );
}

export function ago(sqlOrUnix: string | number | null | undefined): string {
  if (!sqlOrUnix) return '';
  const t = typeof sqlOrUnix === 'number' ? sqlOrUnix * 1000 : new Date(`${String(sqlOrUnix).replace(' ', 'T')}${String(sqlOrUnix).includes('Z') ? '' : 'Z'}`).getTime();
  const m = Math.max(0, (Date.now() - t) / 60000);
  if (m < 60) return `${Math.round(m)}m ago`;
  if (m < 2880) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}

export function Header({ title, sub }: { title: string; sub: string }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <h1 className="section-title" style={{ fontSize: 26 }}>{title}</h1>
      <p className="section-sub">{sub}</p>
    </div>
  );
}
