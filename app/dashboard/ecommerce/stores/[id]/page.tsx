'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Modal, Notice, PeriodPicker, SourceBadge, Tile, count, dayLabel, eyebrow, money, post } from '../../_ui';
import { STORE_STATUS_COLOR } from '@/lib/store-platforms';
import { SalesTab } from './SalesTab';
import { SettingsTab } from './SettingsTab';
import type { Detail, TabProps } from './types';

const TABS = [['overview', 'Overview'], ['products', 'Products'], ['sales', 'Sales'], ['settings', 'Settings']] as const;
type TabKey = (typeof TABS)[number][0];

function OverviewTab({ d, days, setDays, go }: { d: Detail; days: number; setDays: (n: number) => void; go: (t: TabKey) => void }) {
  const s = d.store; const n = d.numbers; const cur = s.currency;
  const nothing = n.source === 'none' || (n.source !== 'error' && !s.connection && !s.salesRows);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', gap: 8, alignItems: 'center' }}>
          <SourceBadge source={n.source} />
          {n.source === 'live' && (s.connection === 'gumroad' ? 'Synced from Gumroad.' : 'Read from the store just now.')}
          {n.source === 'rows' && 'From sales typed in or imported.'}
        </div>
        <PeriodPicker days={days} onChange={setDays} />
      </div>

      {n.error && <Notice tone="bad">{n.error} Check the connection under Settings.</Notice>}

      {nothing ? (
        <div className="card" style={{ padding: 24, maxWidth: 680 }}>
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>No sales recorded for this store yet</div>
          <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6, marginBottom: 14 }}>
            {s.canConnect
              ? `${s.platformName} can be connected so its sales come in by themselves. Or import its sales report, or type sales in.`
              : `Download the sales report from ${s.platformName} and import it, or type sales in. Nothing is shown until a real number is in.`}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {s.canConnect && <button type="button" className="btn btn-pink" onClick={() => go('settings')}>Connect {s.platformName}</button>}
            <button type="button" className={s.canConnect ? 'btn btn-ghost' : 'btn btn-pink'} onClick={() => go('sales')}>Import or type sales</button>
          </div>
        </div>
      ) : (
        <>
          <div className="stats-grid">
            <Tile label="Sales" value={money(n.gross, cur)} color="#A8CF45" sub={`last ${days === 365 ? '12 months' : `${days} days`}`} />
            <Tile label="Orders" value={count(n.orders)} />
            <Tile label="Units" value={count(n.units)} />
            <Tile label="Fees" value={n.fees ? money(n.fees, cur) : '—'} sub={n.fees ? undefined : s.feePct ? undefined : 'no fee rate set'} />
            <Tile label="After fees" value={money(n.net, cur)} />
          </div>

          <div className="card" style={{ padding: 18 }}>
            <div style={{ ...eyebrow, marginBottom: 10 }}>Sales by {d.bucket}</div>
            <div style={{ height: 240 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={n.series.map(p => ({ ...p, label: dayLabel(p.key, d.bucket) }))} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#2a2a2a" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: '#888', fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={24} />
                  <YAxis tick={{ fill: '#888', fontSize: 11 }} axisLine={false} tickLine={false} width={56} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))} />
                  <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={{ background: '#1a1a1a', border: '1px solid #2a2a2a', borderRadius: 8, fontSize: 12 }}
                    formatter={(v: any) => [money(Number(v), cur, true), 'Sales']} labelStyle={{ color: '#888' }} />
                  <Bar dataKey="gross" fill={s.color} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ ...eyebrow, padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>What sold here</div>
            {n.products.length ? (
              <table className="data-table" style={{ fontSize: 13 }}>
                <thead><tr>{['Product', 'Units', 'Sales'].map(h => <th key={h} style={{ textAlign: h === 'Product' ? 'left' : 'right', padding: '9px 18px', color: 'var(--muted)', fontWeight: 600, fontSize: 12 }}>{h}</th>)}</tr></thead>
                <tbody>
                  {n.products.map((p, i) => (
                    <tr key={i} style={{ borderTop: '1px solid var(--border)' }}>
                      <td style={{ padding: '9px 18px' }}>{p.name}{p.sku ? <span style={{ color: 'var(--muted)', fontSize: 11 }}> · {p.sku}</span> : null}</td>
                      <td style={{ padding: '9px 18px', textAlign: 'right' }}>{count(p.units)}</td>
                      <td style={{ padding: '9px 18px', textAlign: 'right' }}>{money(p.gross, cur)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <div style={{ padding: 18, fontSize: 13, color: 'var(--muted)' }}>{n.productsNote || 'No sales in this period.'}</div>}
          </div>
        </>
      )}
    </div>
  );
}

function ProductsTab({ d, reload, act }: TabProps) {
  const s = d.store;
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const listed = useMemo(() => new Set(d.listings.map(l => l.productId)), [d.listings]);
  const open = d.products.filter(p => !listed.has(p.id) && (!q.trim() || `${p.name} ${p.sku}`.toLowerCase().includes(q.trim().toLowerCase())));
  const liveWoo = s.connection === 'site-woocommerce' || s.connection === 'woocommerce';

  async function run(name: string, body: object, good: (o: any) => string) {
    setBusy(name); setMsg(null);
    const out = await act(body);
    setBusy('');
    if (out.error) { setMsg({ tone: 'bad', text: out.error }); return; }
    setMsg({ tone: 'good', text: good(out) });
    reload();
  }
  const patch = (productId: number, body: object) => act({ action: 'setListing', productId, ...body }).then(reload);

  async function addPicked() {
    setBusy('add');
    for (const productId of picked) await act({ action: 'setListing', productId, status: s.status === 'Live' ? 'live' : 'planned' });
    setBusy(''); setPicked([]); setAdding(false); reload();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 13, color: 'var(--muted)' }}>
          {d.listings.length
            ? <>{s.listingsLive} live, {s.listingsPlanned} planned, of {d.productCount} product{d.productCount === 1 ? '' : 's'} in the list.</>
            : 'No products on this store yet.'}
        </div>
        {d.canEdit && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {liveWoo && (
              <button type="button" className="btn btn-ghost" disabled={busy === 'pull'} style={{ fontSize: 12 }}
                onClick={() => run('pull', { action: 'pullProducts' }, o => `${o.added} product${o.added === 1 ? '' : 's'} added from the store, ${o.updated} updated.${o.more ? ' The store has more than 500: only the newest 500 were read.' : ''}`)}>
                {busy === 'pull' ? 'Reading the store…' : 'Pull products from this store'}
              </button>
            )}
            {d.productCount > d.listings.length && (
              <button type="button" className="btn btn-ghost" disabled={busy === 'plan'} style={{ fontSize: 12 }}
                onClick={() => run('plan', { action: 'planAll' }, o => `${o.added} product${o.added === 1 ? '' : 's'} planned for this store.`)}>
                Plan every product
              </button>
            )}
            {d.productCount > 0 && <button type="button" className="btn btn-pink" onClick={() => setAdding(true)} style={{ fontSize: 12 }}>+ Add products</button>}
          </div>
        )}
      </div>

      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      {d.productCount === 0 && (
        <div className="card" style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }}>
          The product list for this website is empty. Add products on the <Link href="/dashboard/ecommerce/products" style={{ color: 'var(--pink)' }}>Products</Link> tab{liveWoo ? ', or pull them from this store with the button above' : ''}. Then choose which ones are sold here.
        </div>
      )}

      {d.listings.length > 0 && (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="data-table" style={{ fontSize: 13, minWidth: 720 }}>
            <thead><tr>{['Product', 'On this store', `Price here (${s.currency})`, 'Link to the listing', ''].map(h => <th key={h} style={{ textAlign: 'left', padding: '10px 14px', color: 'var(--muted)', fontWeight: 600, fontSize: 12 }}>{h}</th>)}</tr></thead>
            <tbody>
              {d.listings.map(l => (
                <tr key={l.productId} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={{ padding: '8px 14px' }}>{l.parentId ? <span style={{ color: 'var(--muted)' }}>↳ </span> : null}{l.name}{l.sku ? <span style={{ color: 'var(--muted)', fontSize: 11 }}> · {l.sku}</span> : null}</td>
                  <td style={{ padding: '8px 14px' }}>
                    <select disabled={!d.canEdit} value={l.status} onChange={e => patch(l.productId, { status: e.target.value })} aria-label={`Status of ${l.name}`} className="form-input"
                      style={{ width: 'auto', padding: '5px 8px', fontSize: 12, color: l.status === 'live' ? '#A8CF45' : l.status === 'planned' ? '#04AAE8' : 'var(--muted)' }}>
                      <option value="planned">Planned</option><option value="live">Live</option><option value="paused">Paused</option>
                    </select>
                  </td>
                  <td style={{ padding: '8px 14px' }}>
                    <input disabled={!d.canEdit} defaultValue={l.price ?? ''} placeholder={l.listPrice != null ? String(l.listPrice) : '—'} inputMode="decimal" aria-label={`Price of ${l.name}`} className="form-input"
                      onBlur={e => { if (e.target.value !== String(l.price ?? '')) patch(l.productId, { price: e.target.value }); }} style={{ width: 110, padding: '5px 8px', fontSize: 12 }} />
                  </td>
                  <td style={{ padding: '8px 14px' }}>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <input disabled={!d.canEdit} defaultValue={l.url} placeholder="https://" aria-label={`Link to ${l.name}`} className="form-input"
                        onBlur={e => { if (e.target.value !== l.url) patch(l.productId, { url: e.target.value }); }} style={{ minWidth: 200, padding: '5px 8px', fontSize: 12 }} />
                      {l.url && <a href={l.url} target="_blank" rel="noopener noreferrer" aria-label={`Open the listing of ${l.name}`} style={{ color: 'var(--muted)', textDecoration: 'none' }}>↗</a>}
                    </div>
                  </td>
                  <td style={{ padding: '8px 14px', textAlign: 'right' }}>
                    {d.canEdit && <button type="button" aria-label={`Take ${l.name} off this store`} title="Take off this store" onClick={() => patch(l.productId, { status: null })} style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 16, lineHeight: 1 }}>×</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {adding && (
        <Modal title={`Add products to ${s.name}`} onClose={() => setAdding(false)} width={620}>
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Find a product" aria-label="Find a product" className="form-input" style={{ marginBottom: 10 }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>
            <span>{open.length} not on this store yet</span>
            <button type="button" onClick={() => setPicked(open.map(p => p.id))} style={{ background: 'none', border: 'none', color: 'var(--muted)', textDecoration: 'underline', cursor: 'pointer', fontSize: 12 }}>tick all shown</button>
          </div>
          <div style={{ maxHeight: '44vh', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
            {open.slice(0, 400).map(p => (
              <label key={p.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 12px', borderBottom: '1px solid var(--border)', fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={picked.includes(p.id)} onChange={e => setPicked(v => e.target.checked ? [...v, p.id] : v.filter(x => x !== p.id))} />
                <span>{p.parentId ? <span style={{ color: 'var(--muted)' }}>↳ </span> : null}{p.name}{p.sku ? <span style={{ color: 'var(--muted)', fontSize: 11 }}> · {p.sku}</span> : null}</span>
              </label>
            ))}
            {!open.length && <div style={{ padding: 14, fontSize: 13, color: 'var(--muted)' }}>Every product in the list is already on this store.</div>}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
            <button type="button" className="btn btn-ghost" onClick={() => setAdding(false)}>Cancel</button>
            <button type="button" className="btn btn-pink" disabled={!picked.length || busy === 'add'} onClick={addPicked} style={{ opacity: !picked.length || busy === 'add' ? 0.5 : 1 }}>
              {busy === 'add' ? 'Adding…' : `Add ${picked.length || ''} as ${s.status === 'Live' ? 'live' : 'planned'}`}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default function StorePage({ params }: { params: { id: string } }) {
  const [d, setD] = useState<Detail | null>(null);
  const [missing, setMissing] = useState(false);
  const [days, setDays] = useState(30);
  const [tab, setTabState] = useState<TabKey>('overview');

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (TABS.some(([k]) => k === t)) setTabState(t as TabKey);
  }, []);
  const setTab = (t: TabKey) => {
    setTabState(t);
    const u = new URL(window.location.href); u.searchParams.set('tab', t);
    window.history.replaceState(null, '', u);
  };

  const load = useCallback(async () => {
    const r = await fetch(`/api/ecommerce/stores/${params.id}?days=${days}`);
    if (r.status === 404) { setMissing(true); return; }
    if (r.ok) setD(await r.json());
  }, [params.id, days]);
  useEffect(() => { load(); }, [load]);

  const act = useCallback((body: object) => post(`/api/ecommerce/stores/${params.id}`, body), [params.id]);

  if (missing) return (
    <div className="card" style={{ fontSize: 13 }}>That store is not on this website. <Link href="/dashboard/ecommerce/stores" style={{ color: 'var(--pink)' }}>Back to Stores</Link></div>
  );
  if (!d) return <div className="card" style={{ color: 'var(--muted)', fontSize: 13 }}>Loading…</div>;
  const s = d.store;

  return (
    <div>
      <Link href="/dashboard/ecommerce/stores" style={{ fontSize: 12, color: 'var(--muted)', textDecoration: 'none' }}>← All stores</Link>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', margin: '10px 0 18px', paddingLeft: 14, borderLeft: `4px solid ${s.color}` }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ ...eyebrow, color: s.color }}>{s.platformName} · {s.groupLabel}{s.isMain ? ' · main store' : ''}</div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: '2px 0 0' }}>{s.name}</h1>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <select disabled={!d.canEdit} value={s.status} aria-label="Status" className="form-input"
            onChange={e => act({ action: 'update', status: e.target.value }).then(load)}
            style={{ width: 'auto', padding: '7px 10px', fontSize: 12, fontWeight: 700, color: STORE_STATUS_COLOR[s.status] || 'var(--text)' }}>
            {d.catalogue.statuses.map(st => <option key={st} value={st}>{st}</option>)}
          </select>
          {s.storeUrl && <a href={s.storeUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost" style={{ fontSize: 12, textDecoration: 'none' }}>Open store ↗</a>}
          {s.sellerUrl && <a href={s.sellerUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost" style={{ fontSize: 12, textDecoration: 'none' }}>Seller login ↗</a>}
        </div>
      </div>

      <div role="tablist" aria-label="Store sections" className="tab-bar" style={{ marginBottom: 18 }}>
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className="tab-btn"
            style={tab === k ? { background: `${s.color}22`, borderColor: s.color, color: 'var(--text)' } : undefined}>
            {label}{k === 'products' && s.listingsTotal ? ` · ${s.listingsTotal}` : ''}
          </button>
        ))}
      </div>

      {tab === 'overview' && <OverviewTab d={d} days={days} setDays={setDays} go={setTab} />}
      {tab === 'products' && <ProductsTab d={d} reload={load} act={act} />}
      {tab === 'sales' && <SalesTab d={d} reload={load} act={act} />}
      {tab === 'settings' && <SettingsTab key={`${s.id}:${s.connection}`} d={d} reload={load} act={act} />}
    </div>
  );
}
