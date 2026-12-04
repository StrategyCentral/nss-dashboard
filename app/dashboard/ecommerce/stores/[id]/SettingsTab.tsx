'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Field, Notice, eyebrow } from '../../_ui';
import type { TabProps } from './types';

const CONNECTED: Record<string, string> = {
  'site-woocommerce': 'WooCommerce, through this website\'s own connection',
  woocommerce: 'WooCommerce',
  gumroad: 'Gumroad',
};

export function SettingsTab({ d, reload, act }: TabProps) {
  const router = useRouter();
  const s = d.store;
  const [f, setF] = useState({
    name: s.name, status: s.status, isMain: s.isMain, storeUrl: s.storeUrl, adminUrl: s.adminUrl, accountRef: s.accountRef,
    currency: s.currency, feePct: s.feePct ? String(s.feePct) : '', notes: s.notes,
  });
  const [conn, setConn] = useState({ url: s.connUrl || s.storeUrl, key: '', secret: '', token: '' });
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ where: string; tone: 'good' | 'bad'; text: string } | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF(v => ({ ...v, [k]: e.target.value }));
  const ro = !d.canEdit;

  async function run(where: string, body: object, good: string) {
    setBusy(where); setMsg(null);
    const out = await act(body);
    setBusy('');
    if (out.error) { setMsg({ where, tone: 'bad', text: out.error }); return false; }
    setMsg({ where, tone: 'good', text: good });
    reload();
    return true;
  }

  const save = (e: React.FormEvent) => { e.preventDefault(); run('store', { action: 'update', ...f }, 'Saved.'); };

  async function connect(body: object) {
    const ok = await run('conn', { action: 'connect', ...body }, 'Connected. Sales are now read from the store.');
    if (ok) setConn(c => ({ ...c, key: '', secret: '', token: '' }));
  }

  async function remove() {
    if (!confirm(`Remove ${s.name} from this website? Its product listings and recorded sales here are deleted too. The store itself on ${s.platformName} is not touched.`)) return;
    setBusy('remove');
    const out = await act({ action: 'remove' });
    if (out.error) { setBusy(''); setMsg({ where: 'remove', tone: 'bad', text: out.error }); return; }
    router.push('/dashboard/ecommerce/stores');
  }

  const siteFree = d.siteStore && (d.siteStore.usedBy === null || d.siteStore.usedBy === s.id);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 16, alignItems: 'start' }}>
      <form onSubmit={save} className="card" style={{ padding: 20 }}>
        <div style={{ ...eyebrow, marginBottom: 14 }}>Store details</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div style={{ gridColumn: '1 / -1' }}><Field label="Store name"><input required disabled={ro} value={f.name} onChange={set('name')} className="form-input" /></Field></div>
          <Field label="Status">
            <select disabled={ro} value={f.status} onChange={set('status')} className="form-input">{d.catalogue.statuses.map(st => <option key={st} value={st}>{st}</option>)}</select>
          </Field>
          <Field label="Currency" hint="The currency this store is paid in.">
            <select disabled={ro} value={f.currency} onChange={set('currency')} className="form-input">
              {Array.from(new Set([f.currency, ...d.catalogue.currencies])).map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13, cursor: ro ? 'default' : 'pointer' }}>
              <input type="checkbox" disabled={ro} checked={f.isMain} onChange={e => setF(v => ({ ...v, isMain: e.target.checked }))} style={{ marginTop: 3 }} />
              <span>This is the main store<span style={{ display: 'block', fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>One store per website. Ticking it here unticks the current one.</span></span>
            </label>
          </div>
          <div style={{ gridColumn: '1 / -1' }}><Field label="Store address" hint="The public page buyers see."><input disabled={ro} value={f.storeUrl} onChange={set('storeUrl')} placeholder="https://" className="form-input" /></Field></div>
          <div style={{ gridColumn: '1 / -1' }}><Field label="Seller login link" hint={`Where you sign in to manage it. Empty = ${s.platformName}'s usual sign in page.`}><input disabled={ro} value={f.adminUrl} onChange={set('adminUrl')} placeholder="https://" className="form-input" /></Field></div>
          <Field label={s.idLabel}><input disabled={ro} value={f.accountRef} onChange={set('accountRef')} className="form-input" /></Field>
          <Field label="Platform fee %" hint="Used when a sale has no fee of its own.">
            <input disabled={ro} inputMode="decimal" value={f.feePct} onChange={set('feePct')} placeholder="0" className="form-input" />
          </Field>
          <div style={{ gridColumn: '1 / -1' }}>
            <Field label="Notes" hint="Who has access, what is waiting, the next step. Never a password: keep those in a password manager.">
              <textarea disabled={ro} value={f.notes} onChange={set('notes')} rows={4} className="form-input" style={{ resize: 'vertical' }} />
            </Field>
          </div>
        </div>
        {msg?.where === 'store' && <div style={{ marginTop: 12 }}><Notice tone={msg.tone}>{msg.text}</Notice></div>}
        {!ro && <button type="submit" disabled={busy === 'store'} className="btn btn-pink" style={{ marginTop: 14, opacity: busy === 'store' ? 0.6 : 1 }}>{busy === 'store' ? 'Saving…' : 'Save'}</button>}
      </form>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="card" style={{ padding: 20 }}>
          <div style={{ ...eyebrow, marginBottom: 10 }}>Live sales connection</div>
          {s.connection ? (
            <>
              <div style={{ fontSize: 13, lineHeight: 1.55 }}>
                <span style={{ color: '#A8CF45', fontWeight: 700 }}>● Connected:</span> {CONNECTED[s.connection] || s.connection}{s.connection === 'woocommerce' && s.connUrl ? ` at ${s.connUrl.replace(/^https?:\/\//, '')}` : ''}.
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                  {s.connection === 'gumroad' ? 'Sales come in when you press Sync on the Sales tab.' : 'Sales are read from the store each time a screen opens. Only totals are read: no customer details.'}
                </div>
              </div>
              {!ro && (
                <button type="button" className="btn btn-ghost" style={{ marginTop: 12, fontSize: 12 }} disabled={busy === 'conn'}
                  onClick={() => { if (confirm('Disconnect? The saved keys are deleted. Sales already synced stay.')) run('conn', { action: 'connect', type: '' }, 'Disconnected.'); }}>
                  Disconnect
                </button>
              )}
            </>
          ) : s.canConnect === 'woocommerce' ? (
            <>
              {siteFree && !ro && (
                <div style={{ marginBottom: 14, paddingBottom: 14, borderBottom: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 13, lineHeight: 1.5, marginBottom: 8 }}>This website already has a WooCommerce store connected: <strong>{d.siteStore!.url.replace(/^https?:\/\//, '')}</strong>.</div>
                  <button type="button" className="btn btn-pink" disabled={busy === 'conn'} onClick={() => connect({ type: 'site-woocommerce' })} style={{ opacity: busy === 'conn' ? 0.6 : 1 }}>Use that connection</button>
                </div>
              )}
              <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.55, marginBottom: 10 }}>
                {siteFree ? 'Or connect a different WooCommerce store.' : 'Connect this WooCommerce store.'} In its WordPress admin: WooCommerce → Settings → Advanced → REST API → Add key, permission <strong>Read</strong>.
              </div>
              {!ro && (
                <form onSubmit={e => { e.preventDefault(); connect({ type: 'woocommerce', url: conn.url, key: conn.key, secret: conn.secret }); }} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <Field label="Store address"><input required value={conn.url} onChange={e => setConn(c => ({ ...c, url: e.target.value }))} placeholder="https://shop.example.com" className="form-input" /></Field>
                  <Field label="Consumer key"><input required type="password" autoComplete="off" value={conn.key} onChange={e => setConn(c => ({ ...c, key: e.target.value }))} placeholder="ck_…" className="form-input" /></Field>
                  <Field label="Consumer secret"><input required type="password" autoComplete="off" value={conn.secret} onChange={e => setConn(c => ({ ...c, secret: e.target.value }))} placeholder="cs_…" className="form-input" /></Field>
                  <button type="submit" disabled={busy === 'conn'} className="btn btn-pink" style={{ alignSelf: 'flex-start', opacity: busy === 'conn' ? 0.6 : 1 }}>{busy === 'conn' ? 'Checking the keys…' : 'Connect'}</button>
                </form>
              )}
            </>
          ) : s.canConnect === 'gumroad' ? (
            <>
              <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.55, marginBottom: 10 }}>
                In Gumroad: Settings → Advanced → Applications → create an application → <strong>Generate access token</strong>. Paste the token here. Only sale totals are kept: no buyer names or emails.
              </div>
              {!ro && (
                <form onSubmit={e => { e.preventDefault(); connect({ type: 'gumroad', token: conn.token }); }} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <Field label="Access token"><input required type="password" autoComplete="off" value={conn.token} onChange={e => setConn(c => ({ ...c, token: e.target.value }))} className="form-input" /></Field>
                  <button type="submit" disabled={busy === 'conn'} className="btn btn-pink" style={{ alignSelf: 'flex-start', opacity: busy === 'conn' ? 0.6 : 1 }}>{busy === 'conn' ? 'Checking the token…' : 'Connect'}</button>
                </form>
              )}
            </>
          ) : (
            <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }}>
              There is no live connection for {s.platformName} yet. Download its sales report and import it on the Sales tab, or type sales in. Imports with an order number can be repeated safely.
            </div>
          )}
          {msg?.where === 'conn' && <div style={{ marginTop: 12 }}><Notice tone={msg.tone}>{msg.text}</Notice></div>}
        </div>

        {!ro && (
          <div className="card" style={{ padding: 20, borderColor: '#5a2a2a' }}>
            <div style={{ ...eyebrow, marginBottom: 8 }}>Remove this store</div>
            <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.55, marginBottom: 12 }}>
              Takes the store off this website&apos;s list, with its listings and recorded sales. To keep the history, set the status to Closed instead.
            </div>
            <button type="button" onClick={remove} disabled={busy === 'remove'} className="btn btn-ghost" style={{ color: '#ff6b6b', borderColor: '#5a2a2a', fontSize: 12 }}>{busy === 'remove' ? 'Removing…' : 'Remove store'}</button>
            {msg?.where === 'remove' && <div style={{ marginTop: 12 }}><Notice tone="bad">{msg.text}</Notice></div>}
          </div>
        )}
      </div>
    </div>
  );
}
