'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { STORE_STATUS_COLOR } from '@/lib/store-platforms';
import { CHART_COLORS, Notice, PageHead, PeriodPicker, SourceBadge, StatusPill, Tile, count, dayLabel, eyebrow, money, post } from '../_ui';

type StoreLine = {
  id: number; name: string; platformName: string; groupLabel: string; color: string; status: string; isMain: boolean; source: string; error: string;
  gross: number; orders: number; units: number; fees: number; net: number; prevGross: number | null; lastSaleDay: string | null; listingsLive: number; canConnect: string;
};
type Data = {
  days: number; bucket: string; currency: string; compare: boolean;
  currencies: { code: string; stores: number; gross: number }[];
  totals: { gross: number; orders: number; units: number; fees: number; net: number; prevGross: number | null };
  series: Record<string, any>[];
  stores: StoreLine[];
  groups: { id: string; label: string; color: string; gross: number; orders: number; stores: number }[];
  products: { productId: number | null; name: string; sku: string; units: number; gross: number; stores: number }[];
  productNotes: string[];
  reach: { stores: number; open: number; live: number; platforms: number; products: number; liveListings: number; plannedListings: number; unlisted: number; possible: number };
  pipeline: { status: string; stores: number }[];
  next: { kinds: string[]; groups: { id: string; label: string; color: string; hint: string; open: number; total: number; platforms: { key: string; name: string }[] }[] };
  offer: { url: string } | null;
  hasMain: boolean;
  canEdit: boolean;
};

function Change({ now, prev }: { now: number; prev: number | null }) {
  if (prev === null) return null;
  if (!prev) return <span>{now ? 'nothing in the period before' : 'no sales yet'}</span>;
  const pct = Math.round(((now - prev) / prev) * 100);
  return <span className={pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat'}>{pct > 0 ? '▲' : pct < 0 ? '▼' : '■'} {Math.abs(pct)}% on the period before</span>;
}

export default function EcommerceDashboard() {
  const [d, setD] = useState<Data | null>(null);
  const [days, setDays] = useState(30);
  const [currency, setCurrency] = useState('');
  const [failed, setFailed] = useState(false);
  const [added, setAdded] = useState<string[]>([]);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/ecommerce/overview?days=${days}${currency ? `&currency=${currency}` : ''}`);
      if (!r.ok) throw new Error();
      setD(await r.json()); setFailed(false);
    } catch { setFailed(true); }
  }, [days, currency]);
  useEffect(() => { load(); }, [load]);

  async function plan(key: string, name: string) {
    const out = await post('/api/ecommerce/stores', { action: 'add', platforms: [key], status: 'Planned' });
    if (out.error) { setNote(out.error); return; }
    setAdded(a => [...a, key]); setNote(`${name} added to Stores as Planned.`);
  }

  if (failed) return <div className="card" style={{ color: 'var(--muted)', fontSize: 13 }}>The dashboard could not load. Try again in a moment.</div>;
  if (!d) return <div className="card" style={{ color: 'var(--muted)', fontSize: 13 }}>Loading…</div>;

  if (!d.reach.stores) {
    return (
      <div>
        <PageHead title="Ecommerce dashboard" sub="Sales from every store this website sells through, side by side." />
        <div className="card" style={{ padding: 28, maxWidth: 680 }}>
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>No stores yet for this website</div>
          <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6, marginBottom: 16 }}>
            Add the main store, then every marketplace and platform you sell on. This screen then shows what each one sold, which products sell where, and where to list next.
            {d.offer ? ` This website already has a WooCommerce store connected (${d.offer.url.replace(/^https?:\/\//, '')}): it can be the main store in one click.` : ''}
          </div>
          <Link href="/dashboard/ecommerce/stores" className="btn btn-pink" style={{ textDecoration: 'none' }}>Set up stores →</Link>
        </div>
      </div>
    );
  }

  const cur = d.currency;
  const period = days === 365 ? '12 months' : `${days} days`;
  const selling = d.stores.filter(s => s.gross !== 0).sort((a, b) => b.gross - a.gross);
  const charted = selling.slice(0, 7);
  const rest = selling.slice(7);
  const chart = d.series.map(p => {
    const row: Record<string, any> = { label: dayLabel(p.key, d.bucket) };
    for (const s of charted) row[`s${s.id}`] = p[`s${s.id}`] || 0;
    if (rest.length) row.other = Math.round(rest.reduce((a, s) => a + (p[`s${s.id}`] || 0), 0) * 100) / 100;
    return row;
  });
  const ranked = [...d.stores].sort((a, b) => b.gross - a.gross || Number(b.isMain) - Number(a.isMain));
  const attention = d.stores.filter(s => s.error || (s.status === 'Live' && s.source === 'none'));
  const topGroup = Math.max(1, ...d.groups.map(g => g.gross));
  const reachPct = d.reach.possible ? Math.round((d.reach.liveListings / d.reach.possible) * 100) : null;
  const otherCur = d.currencies.filter(c => c.code !== cur);

  return (
    <div>
      <PageHead title="Ecommerce dashboard" sub="What every store sold, which products sell where, and where to list next. Every number is read from a store or from sales you recorded: nothing is estimated.">
        {d.currencies.length > 1 && (
          <select value={cur} onChange={e => setCurrency(e.target.value)} aria-label="Currency" className="form-input" style={{ width: 'auto', padding: '7px 10px', fontSize: 12 }}>
            {d.currencies.map(c => <option key={c.code} value={c.code}>{c.code} · {c.stores} store{c.stores === 1 ? '' : 's'}</option>)}
          </select>
        )}
        <PeriodPicker days={days} onChange={setDays} />
      </PageHead>

      {otherCur.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <Notice>Showing stores paid in {cur}. Stores in {otherCur.map(c => `${c.code} (${money(c.gross, c.code)})`).join(', ')} are counted separately: pick the currency at the top right. Currencies are never added together.</Notice>
        </div>
      )}

      <div className="stats-grid" style={{ marginBottom: 16 }}>
        <Tile label={`Sales · ${period}`} value={money(d.totals.gross, cur)} color="#A8CF45" sub={<Change now={d.totals.gross} prev={d.totals.prevGross} />} />
        <Tile label="Orders" value={count(d.totals.orders)} />
        <Tile label="Units" value={count(d.totals.units)} />
        <Tile label="Fees" value={d.totals.fees ? money(d.totals.fees, cur) : '—'} />
        <Tile label="After fees" value={money(d.totals.net, cur)} />
        <Tile label="Stores live" value={`${d.reach.live} / ${d.reach.stores}`} sub={<Link href="/dashboard/ecommerce/stores" style={{ color: 'var(--muted)' }}>all stores →</Link>} />
      </div>

      {attention.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
          {attention.map(s => (
            <Notice key={s.id} tone={s.error ? 'bad' : 'info'}>
              <Link href={`/dashboard/ecommerce/stores/${s.id}?tab=${s.error || s.canConnect ? 'settings' : 'sales'}`} style={{ color: 'inherit', fontWeight: 700 }}>{s.name}</Link>:{' '}
              {s.error || 'live, but no sales are coming in. Connect it, import its sales report, or type sales in.'}
            </Notice>
          ))}
        </div>
      )}

      <div className="card" style={{ padding: 18, marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 10 }}>
          <div style={eyebrow}>Sales by store, per {d.bucket}</div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 11, color: 'var(--muted)' }}>
            {charted.map((s, i) => <span key={s.id} style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}><span style={{ width: 9, height: 9, borderRadius: 2, background: CHART_COLORS[i % CHART_COLORS.length] }} />{s.name}</span>)}
            {rest.length > 0 && <span style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}><span style={{ width: 9, height: 9, borderRadius: 2, background: '#666' }} />{rest.length} more</span>}
          </div>
        </div>
        {selling.length ? (
          <div style={{ height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#2a2a2a" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#888', fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={24} />
                <YAxis tick={{ fill: '#888', fontSize: 11 }} axisLine={false} tickLine={false} width={56} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))} />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={{ background: '#1a1a1a', border: '1px solid #2a2a2a', borderRadius: 8, fontSize: 12 }} labelStyle={{ color: '#888' }}
                  formatter={(v: any, key: any) => [money(Number(v), cur, true), key === 'other' ? 'Other stores' : charted.find(s => `s${s.id}` === key)?.name || key]} />
                {charted.map((s, i) => <Bar key={s.id} dataKey={`s${s.id}`} stackId="a" fill={CHART_COLORS[i % CHART_COLORS.length]} isAnimationActive={false} />)}
                {rest.length > 0 && <Bar dataKey="other" stackId="a" fill="#666" isAnimationActive={false} />}
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div style={{ fontSize: 13, color: 'var(--muted)', padding: '18px 0' }}>No sales in the last {period} from any store in {cur}.</div>
        )}
      </div>

      <div className="card" style={{ padding: 0, overflowX: 'auto', marginBottom: 16 }}>
        <div style={{ ...eyebrow, padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>By store</div>
        <table className="data-table" style={{ fontSize: 13, minWidth: 820 }}>
          <thead><tr>{['Store', 'Status', 'Sales', 'Share', 'Orders', 'Units', 'After fees', 'Numbers from', 'Last sale'].map(h => (
            <th key={h} style={{ textAlign: ['Sales', 'Orders', 'Units', 'After fees'].includes(h) ? 'right' : 'left', padding: '9px 14px', color: 'var(--muted)', fontWeight: 600, fontSize: 12 }}>{h}</th>
          ))}</tr></thead>
          <tbody>
            {ranked.map(s => {
              const share = d.totals.gross > 0 ? Math.max(0, Math.round((s.gross / d.totals.gross) * 100)) : 0;
              return (
                <tr key={s.id} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={{ padding: '9px 14px' }}>
                    <Link href={`/dashboard/ecommerce/stores/${s.id}`} style={{ color: 'var(--text)', textDecoration: 'none', fontWeight: 600 }}>{s.isMain ? '★ ' : ''}{s.name}</Link>
                    <div style={{ fontSize: 11, color: s.color }}>{s.platformName}</div>
                  </td>
                  <td style={{ padding: '9px 14px' }}><StatusPill status={s.status} /></td>
                  <td style={{ padding: '9px 14px', textAlign: 'right', fontWeight: 700 }}>{s.source === 'none' || s.source === 'error' ? '—' : money(s.gross, cur)}</td>
                  <td style={{ padding: '9px 14px', minWidth: 110 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <div style={{ flex: 1, height: 6, background: '#262626', borderRadius: 3, overflow: 'hidden' }}><div style={{ width: `${share}%`, height: '100%', background: s.color }} /></div>
                      <span style={{ fontSize: 11, color: 'var(--muted)', width: 30, textAlign: 'right' }}>{share}%</span>
                    </div>
                  </td>
                  <td style={{ padding: '9px 14px', textAlign: 'right' }}>{s.source === 'none' || s.source === 'error' ? '—' : count(s.orders)}</td>
                  <td style={{ padding: '9px 14px', textAlign: 'right' }}>{s.source === 'none' || s.source === 'error' ? '—' : count(s.units)}</td>
                  <td style={{ padding: '9px 14px', textAlign: 'right' }}>{s.source === 'none' || s.source === 'error' ? '—' : money(s.net, cur)}</td>
                  <td style={{ padding: '9px 14px' }}><SourceBadge source={s.source} /></td>
                  <td style={{ padding: '9px 14px', color: 'var(--muted)', whiteSpace: 'nowrap', fontSize: 12 }}>{s.lastSaleDay || '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16, marginBottom: 16 }}>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ ...eyebrow, padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>What is selling</div>
          {d.products.length ? (
            <table className="data-table" style={{ fontSize: 13 }}>
              <thead><tr>{['Product', 'Stores', 'Units', 'Sales'].map(h => <th key={h} style={{ textAlign: h === 'Product' ? 'left' : 'right', padding: '9px 14px', color: 'var(--muted)', fontWeight: 600, fontSize: 12 }}>{h}</th>)}</tr></thead>
              <tbody>
                {d.products.slice(0, 12).map((p, i) => (
                  <tr key={i} style={{ borderTop: '1px solid var(--border)' }}>
                    <td style={{ padding: '8px 14px' }}>{p.name}</td>
                    <td style={{ padding: '8px 14px', textAlign: 'right', color: 'var(--muted)' }}>{p.stores}</td>
                    <td style={{ padding: '8px 14px', textAlign: 'right' }}>{count(p.units)}</td>
                    <td style={{ padding: '8px 14px', textAlign: 'right', fontWeight: 700 }}>{money(p.gross, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <div style={{ padding: 18, fontSize: 13, color: 'var(--muted)' }}>No product sales in this period.</div>}
          {d.productNotes.map(n => <div key={n} style={{ padding: '8px 14px', fontSize: 11, color: 'var(--muted)', borderTop: '1px solid var(--border)' }}>{n}</div>)}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card" style={{ padding: 18 }}>
            <div style={{ ...eyebrow, marginBottom: 12 }}>By type of store</div>
            {d.groups.length ? d.groups.map(g => (
              <div key={g.id} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                  <span>{g.label} <span style={{ color: 'var(--muted)' }}>· {g.stores} store{g.stores === 1 ? '' : 's'}</span></span>
                  <span style={{ fontWeight: 700 }}>{money(g.gross, cur)}</span>
                </div>
                <div style={{ height: 6, background: '#262626', borderRadius: 3, overflow: 'hidden' }}><div style={{ width: `${Math.max(0, (g.gross / topGroup) * 100)}%`, height: '100%', background: g.color }} /></div>
              </div>
            )) : <div style={{ fontSize: 13, color: 'var(--muted)' }}>No stores in {cur}.</div>}
          </div>

          <div className="card" style={{ padding: 18 }}>
            <div style={{ ...eyebrow, marginBottom: 10 }}>Reach</div>
            {d.reach.products ? (
              <>
                <div style={{ fontSize: 13, lineHeight: 1.6 }}>
                  <strong>{d.reach.liveListings}</strong> live listing{d.reach.liveListings === 1 ? '' : 's'}{reachPct !== null ? <> of <strong>{d.reach.possible}</strong> possible ({d.reach.products} products × {d.reach.live} live stores): <strong>{reachPct}%</strong></> : null}.
                  {' '}{d.reach.plannedListings} planned. {d.reach.unlisted ? <span style={{ color: '#FFCC2A' }}>{d.reach.unlisted} product{d.reach.unlisted === 1 ? ' is' : 's are'} not live anywhere.</span> : 'Every product is live somewhere.'}
                </div>
                {reachPct !== null && <div style={{ height: 6, background: '#262626', borderRadius: 3, overflow: 'hidden', marginTop: 10 }}><div style={{ width: `${reachPct}%`, height: '100%', background: '#A8CF45' }} /></div>}
              </>
            ) : <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }}>Add this website&apos;s products to see how many are on sale, where, and what is missing.</div>}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
              {d.pipeline.map(p => <span key={p.status} style={{ fontSize: 11, color: STORE_STATUS_COLOR[p.status], border: `1px solid ${STORE_STATUS_COLOR[p.status]}55`, borderRadius: 14, padding: '2px 9px' }}>{p.stores} {p.status.toLowerCase()}</span>)}
            </div>
            <Link href="/dashboard/ecommerce/products" style={{ display: 'inline-block', marginTop: 12, fontSize: 12, color: 'var(--pink)', textDecoration: 'none' }}>Open the product grid →</Link>
          </div>
        </div>
      </div>

      <div className="card" style={{ padding: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 6 }}>
          <div style={eyebrow}>Where to sell next</div>
          <div style={{ fontSize: 11, color: 'var(--muted)' }}>{d.reach.platforms} places in the list · this website is on {d.reach.stores}</div>
        </div>
        {d.next.groups.length ? (
          <>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 12, lineHeight: 1.5 }}>
              Places that take what this website sells ({d.next.kinds.join(', ').toLowerCase()}) and are not on its list yet.{d.canEdit ? ' Click one to add it to Stores as Planned.' : ''}
            </div>
            {note && <div style={{ marginBottom: 12 }}><Notice tone="good">{note}</Notice></div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
              {d.next.groups.map(g => (
                <div key={g.id}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: g.color, marginBottom: 6 }}>{g.label} <span style={{ color: 'var(--muted)', fontWeight: 400 }}>· {g.open} of {g.total} open</span></div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {g.platforms.map(p => added.includes(p.key) ? (
                      <span key={p.key} style={{ fontSize: 12, padding: '5px 10px', borderRadius: 16, border: '1px solid #04AAE855', color: '#04AAE8' }}>✓ {p.name}</span>
                    ) : (
                      <button key={p.key} type="button" disabled={!d.canEdit} onClick={() => plan(p.key, p.name)}
                        style={{ fontSize: 12, padding: '5px 10px', borderRadius: 16, border: '1px solid var(--border)', background: 'rgba(255,255,255,0.03)', color: 'var(--text)', cursor: d.canEdit ? 'pointer' : 'default' }}>
                        + {p.name}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }}>
            Add products on the <Link href="/dashboard/ecommerce/products" style={{ color: 'var(--pink)' }}>Products</Link> tab and say what kind each one is. This box then lists the places that take them and are not on the list yet.
          </div>
        )}
      </div>
    </div>
  );
}
