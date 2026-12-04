'use client';
import { useRef, useState } from 'react';
import { Field, Notice, SourceBadge, count, eyebrow, money } from '../../_ui';
import type { TabProps } from './types';

const SOURCE_LABEL: Record<string, string> = { typed: 'Typed in', import: 'Imported', gumroad: 'Gumroad sync' };

export function SalesTab({ d, reload, act }: TabProps) {
  const s = d.store;
  const todayStr = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({ day: todayStr, productName: '', units: '1', gross: '', fees: '', orderRef: '' });
  const [csv, setCsv] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ tone: 'good' | 'bad' | 'info'; text: React.ReactNode } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const liveWoo = s.connection === 'site-woocommerce' || s.connection === 'woocommerce';

  async function run(name: string, body: object, done: (out: any) => React.ReactNode) {
    setBusy(name); setMsg(null);
    const out = await act(body);
    setBusy('');
    if (out.error) { setMsg({ tone: 'bad', text: out.error }); return false; }
    setMsg({ tone: 'good', text: done(out) });
    reload();
    return true;
  }

  async function addSale(e: React.FormEvent) {
    e.preventDefault();
    const ok = await run('add', { action: 'addSale', ...form }, () => 'Sale added.');
    if (ok) setForm(f => ({ ...f, productName: '', gross: '', fees: '', orderRef: '', units: '1' }));
  }

  async function importCsv() {
    const ok = await run('import', { action: 'importSales', csv }, out => (
      <>
        {out.added} sale{out.added === 1 ? '' : 's'} imported{out.duplicates ? `, ${out.duplicates} already there` : ''}.
        {out.noOrderColumn ? ' The report has no order number column, so importing the same rows twice would count them twice.' : ''}
        {out.skipped?.length ? <><br />{out.skipped.join(' · ')}</> : null}
      </>
    ));
    if (ok) { setCsv(''); if (file.current) file.current.value = ''; }
  }

  function readFile(f: File | undefined) {
    if (!f) return;
    if (f.size > 4_000_000) { setMsg({ tone: 'bad', text: 'That file is bigger than 4 MB. Split it and import it in parts.' }); return; }
    f.text().then(setCsv);
  }

  if (liveWoo) {
    return (
      <Notice tone="good">
        Sales for this store are read live from WooCommerce, so there is nothing to type or import. The numbers are on the Overview tab and the Ecommerce dashboard.
      </Notice>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      {s.connection === 'gumroad' && (
        <div className="card" style={{ padding: 18, display: 'flex', justifyContent: 'space-between', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ fontSize: 13, lineHeight: 1.5 }}>
            <strong>Gumroad is connected.</strong>{' '}
            <span style={{ color: 'var(--muted)' }}>
              {s.lastSync ? `Last sync ${new Date(s.lastSync).toLocaleString('en-AU')}.` : 'Not synced yet. The first sync reads up to two years of sales.'} {s.lastSyncNote}
            </span>
          </div>
          {d.canEdit && (
            <button type="button" className="btn btn-pink" disabled={busy === 'sync'} style={{ opacity: busy === 'sync' ? 0.6 : 1 }}
              onClick={() => run('sync', { action: 'sync' }, out => `${out.added} new sale${out.added === 1 ? '' : 's'}, ${out.updated} checked again.${out.more ? ' There are older sales still to read: press Sync again.' : ''}`)}>
              {busy === 'sync' ? 'Syncing…' : 'Sync now'}
            </button>
          )}
        </div>
      )}

      {d.canEdit && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
          <form onSubmit={addSale} className="card" style={{ padding: 18 }}>
            <div style={{ ...eyebrow, marginBottom: 12 }}>Type in a sale</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Field label="Date"><input type="date" required max={todayStr} value={form.day} onChange={e => setForm(f => ({ ...f, day: e.target.value }))} className="form-input" /></Field>
              <Field label={`Amount (${s.currency})`}><input required inputMode="decimal" value={form.gross} onChange={e => setForm(f => ({ ...f, gross: e.target.value }))} placeholder="0.00" className="form-input" /></Field>
              <div style={{ gridColumn: '1 / -1' }}>
                <Field label="Product" hint="Leave empty for a day or month total across all products.">
                  <input list="store-products" value={form.productName} onChange={e => setForm(f => ({ ...f, productName: e.target.value }))} placeholder="Pick or type" className="form-input" />
                  <datalist id="store-products">{d.products.map(p => <option key={p.id} value={p.name} />)}</datalist>
                </Field>
              </div>
              <Field label="Units"><input inputMode="numeric" value={form.units} onChange={e => setForm(f => ({ ...f, units: e.target.value }))} className="form-input" /></Field>
              <Field label="Fees" hint={s.feePct > 0 ? `Empty = ${s.feePct}% (this store's rate).` : 'Optional.'}><input inputMode="decimal" value={form.fees} onChange={e => setForm(f => ({ ...f, fees: e.target.value }))} placeholder="0.00" className="form-input" /></Field>
              <div style={{ gridColumn: '1 / -1' }}>
                <Field label="Order number (optional)"><input value={form.orderRef} onChange={e => setForm(f => ({ ...f, orderRef: e.target.value }))} className="form-input" /></Field>
              </div>
            </div>
            <button type="submit" disabled={busy === 'add'} className="btn btn-pink" style={{ marginTop: 14, opacity: busy === 'add' ? 0.6 : 1 }}>{busy === 'add' ? 'Adding…' : 'Add sale'}</button>
          </form>

          <div className="card" style={{ padding: 18 }}>
            <div style={{ ...eyebrow, marginBottom: 8 }}>Import a sales report</div>
            <p style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.55, margin: '0 0 10px' }}>
              Download the sales or orders report from {s.platformName} as a CSV, then choose the file or paste it here. It needs a date column and an amount column. Product, quantity, fees and order number are used when they are there.
            </p>
            <input ref={file} type="file" accept=".csv,.tsv,.txt,text/csv" aria-label="Sales report file" onChange={e => readFile(e.target.files?.[0])} style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }} />
            <textarea value={csv} onChange={e => setCsv(e.target.value)} rows={6} aria-label="Sales report rows" placeholder={'date,product,quantity,total,fees,order id\n2026-12-01,Blue widget,2,58.00,5.80,A-1001'} className="form-input" style={{ fontFamily: 'monospace', fontSize: 11, resize: 'vertical' }} />
            <button type="button" onClick={importCsv} disabled={busy === 'import' || !csv.trim()} className="btn btn-pink" style={{ marginTop: 10, opacity: busy === 'import' || !csv.trim() ? 0.5 : 1 }}>{busy === 'import' ? 'Importing…' : 'Import'}</button>
          </div>
        </div>
      )}

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
          <div style={eyebrow}>Recorded sales{d.store.salesRows > d.sales.length ? ` · newest ${d.sales.length} of ${d.store.salesRows.toLocaleString()}` : d.sales.length ? ` · ${d.sales.length}` : ''}</div>
          {d.canEdit && (
            <div style={{ display: 'flex', gap: 12 }}>
              {Object.entries(d.salesBySource).filter(([src]) => src === 'import' || src === 'typed').map(([src, n]) => (
                <button key={src} type="button" style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 11, cursor: 'pointer', textDecoration: 'underline' }}
                  onClick={() => { if (confirm(`Remove all ${n} ${src === 'import' ? 'imported' : 'typed'} sales from ${s.name}? This cannot be undone.`)) run('clear', { action: 'clearSales', source: src }, out => `${out.removed} sales removed.`); }}>
                  Remove all {n.toLocaleString()} {src === 'import' ? 'imported' : 'typed'}
                </button>
              ))}
            </div>
          )}
        </div>
        {d.sales.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ fontSize: 12 }}>
              <thead><tr>{['Date', 'Product', 'Units', 'Amount', 'Fees', 'Order', 'From', ''].map(h => <th key={h} style={{ textAlign: h === 'Units' || h === 'Amount' || h === 'Fees' ? 'right' : 'left', padding: '9px 14px', color: 'var(--muted)', fontWeight: 600 }}>{h}</th>)}</tr></thead>
              <tbody>
                {d.sales.map(r => (
                  <tr key={r.id} style={{ borderTop: '1px solid var(--border)', opacity: r.refunded ? 0.5 : 1 }}>
                    <td style={{ padding: '8px 14px', whiteSpace: 'nowrap' }}>{r.day}</td>
                    <td style={{ padding: '8px 14px' }}>{r.product_name || <span style={{ color: 'var(--muted)' }}>All products</span>}{r.refunded ? ' (refunded, not counted)' : ''}</td>
                    <td style={{ padding: '8px 14px', textAlign: 'right' }}>{count(r.units)}</td>
                    <td style={{ padding: '8px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>{money(r.gross, s.currency, true)}</td>
                    <td style={{ padding: '8px 14px', textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--muted)' }}>{r.fees ? money(r.fees, s.currency, true) : '—'}</td>
                    <td style={{ padding: '8px 14px', color: 'var(--muted)', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.order_ref || '—'}</td>
                    <td style={{ padding: '8px 14px', color: 'var(--muted)', whiteSpace: 'nowrap' }}>{SOURCE_LABEL[r.source] || r.source}</td>
                    <td style={{ padding: '8px 14px', textAlign: 'right' }}>
                      {d.canEdit && r.source !== 'gumroad' && (
                        <button type="button" aria-label={`Remove sale of ${r.day}`} title="Remove" onClick={() => run('rm', { action: 'removeSale', saleId: r.id }, () => 'Sale removed.')}
                          style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 15, lineHeight: 1 }}>×</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ padding: 18, fontSize: 13, color: 'var(--muted)', display: 'flex', gap: 10, alignItems: 'center' }}>
            <SourceBadge source="none" /> Nothing recorded for this store yet.
          </div>
        )}
      </div>
    </div>
  );
}
