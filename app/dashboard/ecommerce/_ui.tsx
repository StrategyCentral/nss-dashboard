'use client';
import { useEffect } from 'react';
import { STORE_STATUS_COLOR } from '@/lib/store-platforms';

/** POST an action to an Ecommerce route. Never throws: a failure comes back as { error }. */
export async function post(url: string, body: object): Promise<any> {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    return r.ok ? d : { error: d.error || 'That did not work. Try again.' };
  } catch {
    return { error: 'Could not reach the server. Try again.' };
  }
}

export function money(n: number | null | undefined, currency = 'USD', cents = false): string {
  if (n == null) return '—';
  try {
    return new Intl.NumberFormat('en-AU', { style: 'currency', currency, currencyDisplay: 'code', minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 })
      .format(n).replace(/\s/g, '\u00a0');
  } catch {
    return `${currency}\u00a0${Math.round(n).toLocaleString()}`;
  }
}

export const count = (n: number | null | undefined) => (n == null ? '—' : Math.round(n).toLocaleString());

export function dayLabel(key: string, bucket: string): string {
  if (bucket === 'month') {
    const [y, m] = key.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-AU', { month: 'short', year: '2-digit', timeZone: 'UTC' });
  }
  const d = new Date(`${key}T00:00:00Z`);
  return d.toLocaleString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export const eyebrow = { fontSize: 11, fontFamily: "'Barlow Condensed',sans-serif", letterSpacing: '0.1em', color: 'var(--muted)', textTransform: 'uppercase' } as const;

export function PageHead({ title, sub, children }: { title: string; sub: string; children?: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', marginBottom: 18 }}>
      <div style={{ minWidth: 0 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>{title}</h1>
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0', maxWidth: 720, lineHeight: 1.5 }}>{sub}</p>
      </div>
      {children && <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{children}</div>}
    </div>
  );
}

export function Tile({ label, value, sub, color }: { label: string; value: React.ReactNode; sub?: React.ReactNode; color?: string }) {
  return (
    <div className="stat-tile">
      <div style={eyebrow}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 800, fontFamily: "'Barlow Condensed',sans-serif", color: color || 'var(--text)', lineHeight: 1.1 }}>{value}</div>
      {sub != null && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{sub}</div>}
    </div>
  );
}

export function StatusPill({ status }: { status: string }) {
  const color = STORE_STATUS_COLOR[status] || '#888';
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700, color, background: `${color}1c`, border: `1px solid ${color}44`, borderRadius: 20, padding: '2px 9px', whiteSpace: 'nowrap' }}>
      <span style={{ width: 6, height: 6, borderRadius: 6, background: color }} />{status}
    </span>
  );
}

const SOURCE: Record<string, { label: string; color: string; title: string }> = {
  live:  { label: 'Live',         color: '#A8CF45', title: 'Read from the store itself' },
  rows:  { label: 'Entered',      color: '#04AAE8', title: 'From sales typed in or imported from a report' },
  none:  { label: 'No sales yet', color: '#888888', title: 'Nothing has been connected, imported or typed in for this store' },
  error: { label: 'Cannot read',  color: '#ff6b6b', title: 'The store could not be read' },
};

export function SourceBadge({ source }: { source: string }) {
  const s = SOURCE[source] || SOURCE.none;
  return <span title={s.title} style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: s.color, whiteSpace: 'nowrap' }}>{s.label}</span>;
}

export function PeriodPicker({ days, onChange }: { days: number; onChange: (d: number) => void }) {
  const options: [number, string][] = [[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '12 months']];
  return (
    <div role="group" aria-label="Period" style={{ display: 'inline-flex', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
      {options.map(([d, label]) => (
        <button key={d} type="button" onClick={() => onChange(d)} aria-pressed={days === d}
          style={{ padding: '7px 12px', fontSize: 12, fontWeight: days === d ? 700 : 400, cursor: 'pointer', border: 'none', borderRight: '1px solid var(--border)', background: days === d ? 'rgba(231,37,141,0.16)' : 'transparent', color: days === d ? 'var(--pink)' : 'var(--muted)' }}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function Modal({ title, onClose, children, width = 720 }: { title: string; onClose: () => void; children: React.ReactNode; width?: number }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 100, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '5vh 16px', overflowY: 'auto' }}>
      <div className="card" style={{ width: '100%', maxWidth: width, padding: 0, background: 'var(--surface)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 20px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{title}</div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 22, lineHeight: 1, cursor: 'pointer' }}>×</button>
        </div>
        <div style={{ padding: 20 }}>{children}</div>
      </div>
    </div>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'good' | 'bad'; children: React.ReactNode }) {
  const color = tone === 'good' ? '#A8CF45' : tone === 'bad' ? '#ff6b6b' : '#04AAE8';
  return <div role={tone === 'bad' ? 'alert' : 'status'} style={{ fontSize: 12, lineHeight: 1.5, color, background: `${color}14`, border: `1px solid ${color}33`, borderRadius: 8, padding: '8px 12px' }}>{children}</div>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'block' }}>
      <span className="form-label">{label}</span>
      {children}
      {hint && <span style={{ display: 'block', fontSize: 11, color: 'var(--muted)', marginTop: 5, lineHeight: 1.45 }}>{hint}</span>}
    </label>
  );
}

export const CHART_COLORS = ['#E7258D', '#04AAE8', '#A8CF45', '#FFCC2A', '#ff8c00', '#b48cff', '#69C9D0', '#ff6b6b'];
