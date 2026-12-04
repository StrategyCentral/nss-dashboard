'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { AssetDraftBox, EMPTY_DRAFTS, readDrafts, type AssetDrafts } from './AssetDraftBox';

const CONDENSED = "'Barlow Condensed',sans-serif";

export type NavAccount = { id: number; name: string; domain: string };
export type NavMe = {
  email: string;
  role: string;
  platform: boolean;
  account: NavAccount;
  accounts?: NavAccount[];
};

/** Open/close state for a menu that shuts on an outside click or Escape. */
function useMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  return { open, setOpen, ref };
}

const panelStyle = (side: 'left' | 'right', width: number | string) => ({
  position: 'absolute', top: 'calc(100% + 6px)', [side]: 0, width, zIndex: 80,
  background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10,
  boxShadow: '0 12px 32px rgba(0,0,0,0.5)', padding: 6,
} as React.CSSProperties);

const rowStyle = {
  display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '8px 10px', borderRadius: 6,
  background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', color: 'var(--text)',
  fontSize: 13, textDecoration: 'none',
} as React.CSSProperties;

/**
 * Settings: every admin page (Connections, Users, …) behind one button, so the
 * main menu only holds the tools people work in.
 */
export function SettingsMenu({ items, pathname }: { items: { href: string; icon: string; label: string }[]; pathname: string }) {
  const { open, setOpen, ref } = useMenu();
  if (items.length === 0) return null;
  const onSettings = items.some(i => pathname.startsWith(i.href));
  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)} className="nav-item"
        style={{ padding: '7px 10px', gap: 6, border: 'none', background: onSettings ? 'rgba(231,37,141,0.12)' : 'none', color: onSettings ? 'var(--pink)' : undefined, whiteSpace: 'nowrap' }}>
        <span style={{ fontSize: 12, fontFamily: 'monospace' }}>⚙</span>
        <span>Settings</span>
        <span style={{ fontSize: 9, opacity: 0.7 }}>▾</span>
      </button>
      {open && (
        <div role="menu" style={panelStyle('right', 220)}>
          {items.map(item => {
            const active = pathname.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href} role="menuitem" onClick={() => setOpen(false)} className="nav-item"
                style={{ padding: '8px 10px', ...(active ? { background: 'rgba(231,37,141,0.12)', color: 'var(--pink)' } : {}) }}>
                <span style={{ width: 16, textAlign: 'center', fontSize: 12, fontFamily: 'monospace' }}>{item.icon}</span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Which website is on screen. ACE staff can switch between every website and
 * add a new one; a customer just sees their own name.
 */
export function AccountSwitcher({ me, side = 'left', width = '100%' }: { me: NavMe; side?: 'left' | 'right'; width?: number | string }) {
  const { open, setOpen, ref } = useMenu();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', domain: '' });
  const [drafts, setDrafts] = useState<AssetDrafts>(EMPTY_DRAFTS);
  const [backlinks, setBacklinks] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Escape closes the Add website window (unless it is mid-save).
  useEffect(() => {
    if (!adding) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) setAdding(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [adding, busy]);

  if (!me.platform) {
    return <div style={{ fontSize: 12, fontWeight: 600, lineHeight: 1.3 }}>{me.account.name}</div>;
  }

  const accounts = me.accounts?.length ? me.accounts : [me.account];
  const canAdd = me.role === 'admin';

  async function post(body: object) {
    const r = await fetch('/api/accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: r.ok, d: await r.json().catch(() => ({})) };
  }

  async function switchTo(id: number) {
    if (id === me.account.id) { setOpen(false); return; }
    setBusy(true);
    const { ok } = await post({ action: 'switch', id });
    if (ok) window.location.reload(); else setBusy(false);
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setBusy(true);
    const created = await post({ action: 'create', name: form.name, domain: form.domain });
    if (!created.ok) { setError(created.d.error || 'Could not add the website.'); setBusy(false); return; }
    // Open the new website straight away, so everything below is saved into it.
    const switched = await post({ action: 'switch', id: created.d.account.id });
    if (!switched.ok) { window.location.reload(); return; }
    // The website itself is the first asset; the rest follow in the order typed.
    const domain: string = created.d.account.domain || '';
    const items = [
      ...(domain ? [{ url: domain, kind: 'website' }] : []),
      ...readDrafts(drafts, domain).items.map(i => ({ url: i.url, kind: i.kind })),
    ];
    if (items.length) {
      await fetch('/api/assets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'add', items }) }).catch(() => null);
    }
    // Project Assets scans what was just added and shows where each piece of data went.
    window.location.href = `/admin/assets?scan=1${backlinks ? '&backlinks=1' : ''}`;
  }

  function startAdding() {
    setForm({ name: '', domain: '' }); setDrafts(EMPTY_DRAFTS); setError(''); setOpen(false); setAdding(true);
  }

  return (
    <div ref={ref} style={{ position: 'relative', width }}>
      <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label="Switch website" onClick={() => setOpen(o => !o)}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, width: '100%', padding: '6px 10px', borderRadius: 6, cursor: 'pointer',
          background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: 12, fontWeight: 600, textAlign: 'left' }}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{me.account.name}</span>
        <span style={{ fontSize: 9, opacity: 0.7, flexShrink: 0 }}>▾</span>
      </button>

      {open && (
        <div style={panelStyle(side, 280)}>
          <div style={{ fontSize: 10, fontFamily: CONDENSED, letterSpacing: '0.1em', color: 'var(--muted)', textTransform: 'uppercase', padding: '6px 10px 4px' }}>Websites</div>
          <div role="listbox" aria-label="Websites" style={{ maxHeight: 280, overflowY: 'auto' }}>
            {accounts.map(a => {
              const current = a.id === me.account.id;
              return (
                <button key={a.id} type="button" role="option" aria-selected={current} disabled={busy} onClick={() => switchTo(a.id)} className="nav-item"
                  style={{ ...rowStyle, ...(current ? { background: 'rgba(231,37,141,0.12)' } : {}) }}>
                  <span style={{ width: 14, color: 'var(--pink)', fontSize: 12, flexShrink: 0 }}>{current ? '✓' : ''}</span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
                    {a.domain && <span style={{ display: 'block', fontSize: 11, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.domain}</span>}
                  </span>
                </button>
              );
            })}
          </div>

          {canAdd && (
            <div style={{ borderTop: '1px solid var(--border)', marginTop: 6, paddingTop: 6 }}>
              <button type="button" onClick={startAdding} className="nav-item" style={{ ...rowStyle, color: 'var(--pink)', fontWeight: 600 }}>
                <span style={{ width: 14, flexShrink: 0 }}>+</span><span>Add website</span>
              </button>
              <Link href="/admin/assets" onClick={() => setOpen(false)} className="nav-item" style={{ ...rowStyle, color: 'var(--muted)' }}>
                <span style={{ width: 14, flexShrink: 0 }}>◫</span><span>This website&apos;s assets</span>
              </Link>
              <Link href="/admin/customers" onClick={() => setOpen(false)} className="nav-item" style={{ ...rowStyle, color: 'var(--muted)' }}>
                <span style={{ width: 14, flexShrink: 0 }}>▣</span><span>Manage websites</span>
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Add website: its own window, because a website now comes with everything else the business has online. */}
      {adding && typeof document !== 'undefined' && createPortal(
        <div role="dialog" aria-modal="true" aria-label="Add website"
          onMouseDown={e => { if (e.target === e.currentTarget && !busy) setAdding(false); }}
          style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '6vh 16px 16px', overflowY: 'auto' }}>
          <form onSubmit={add} className="card" style={{ width: '100%', maxWidth: 620, display: 'flex', flexDirection: 'column', gap: 16, boxShadow: '0 24px 64px rgba(0,0,0,0.6)' }}>
            <div>
              <div className="section-title">Add website</div>
              <p className="section-sub">Add the site and everything else the business has online. Each address is read once it is saved, and what it says is put where it belongs in the suite.</p>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
              <div>
                <label className="form-label" htmlFor="add-site-name">Name</label>
                <input id="add-site-name" className="form-input" autoFocus required placeholder="e.g. Cam Wells Paving" value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              </div>
              <div>
                <label className="form-label" htmlFor="add-site-domain">Website</label>
                <input id="add-site-domain" className="form-input" placeholder="e.g. camwellspaving.com.au" value={form.domain}
                  onChange={e => setForm(f => ({ ...f, domain: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="form-label">Everything else: social, Google Business, review sites, blog, shop, parasite pages, other</label>
              <AssetDraftBox drafts={drafts} onChange={setDrafts} siteDomain={form.domain} rows={6} />
              <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 8 }}>
                Leave this empty if you only have the website for now. More can be added any time under Settings → Project Assets.
              </p>
            </div>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12, color: 'var(--muted)', cursor: 'pointer' }}>
              <input type="checkbox" checked={backlinks} onChange={e => setBacklinks(e.target.checked)} style={{ marginTop: 2 }} />
              <span>Pull the backlink profile for the website (DataForSEO, about US$0.10 per domain; skipped if it is not connected).</span>
            </label>
            {error && <div style={{ fontSize: 12, color: '#ff6b6b' }}>{error}</div>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" disabled={busy} onClick={() => setAdding(false)} className="btn btn-ghost">Cancel</button>
              <button type="submit" disabled={busy} className="btn btn-pink" style={{ opacity: busy ? 0.7 : 1 }}>{busy ? 'Adding…' : 'Add and scan'}</button>
            </div>
          </form>
        </div>,
        document.body,
      )}
    </div>
  );
}
