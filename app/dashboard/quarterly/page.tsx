'use client';
import { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import NoDataYet from '../_components/NoDataYet';

const money = (n: number | null | undefined) => (n == null ? '—' : '$' + Math.round(n).toLocaleString());

export default function QuarterlyPage() {
  const [data, setData] = useState<any>(null);
  const [source, setSource] = useState('');

  useEffect(() => {
    fetch('/api/data/quarterly').then(r => r.json()).then(d => { setData(d.data); setSource(d.source); }).catch(() => setSource('error'));
  }, []);

  if (source === 'empty') return (
    <NoDataYet title="Quarterly Revenue" sub="Revenue vs ad spend by quarter"
      what="This screen compares revenue with ad spend quarter by quarter. Connect the store and the ad accounts for this website and it fills in."
      steps={[{ label: 'Connections', href: '/admin/connections' }]} />
  );
  if (source === 'error') return <div style={{ color: 'var(--muted)', padding: 40 }}>This screen could not load. Try again in a moment.</div>;
  if (!data) return <div style={{ color: 'var(--muted)', padding: 40 }}>Loading…</div>;

  const quarters: any[] = data.quarters;
  const closed = quarters.filter(q => !q.to_date);
  const latest = closed[closed.length - 1];
  const prev = closed[closed.length - 2];
  const current = quarters[quarters.length - 1];
  const revChange = latest?.revenue != null && prev?.revenue ? (((latest.revenue - prev.revenue) / prev.revenue) * 100).toFixed(1) : null;
  const hasRevenue = quarters.some(q => q.revenue != null);
  const hasSpend = quarters.some(q => q.fb_spend != null || q.ga_spend != null);
  const totalRev = hasRevenue ? quarters.reduce((a, q) => a + (q.revenue || 0), 0) : null;
  const totalSpend = hasSpend ? quarters.reduce((a, q) => a + (q.fb_spend || 0) + (q.ga_spend || 0), 0) : null;
  // A quarter is part covered when a spend source has data for some of its months but not all.
  const part = (q: any, k: 'fb' | 'ga') => q[`${k}_spend`] != null && q[`${k}_months`] < q.months;
  const anyPart = quarters.some(q => part(q, 'fb') || part(q, 'ga'));
  const chartData = quarters.map(q => ({ ...q, name: q.to_date ? `${q.q} (to date)` : q.q }));

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null;
    return (
      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 14px' }}>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>{label}</div>
        {payload.map((p: any) => <div key={p.name} style={{ fontSize: 13, color: p.color, fontWeight: 600 }}>{p.name}: ${p.value?.toLocaleString()}</div>)}
      </div>
    );
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h1 className="section-title" style={{ fontSize: 26 }}>Quarterly Revenue</h1>
          <p className="section-sub">Store revenue vs ad spend by quarter</p>
        </div>
        <span className="badge badge-live">Live</span>
      </div>

      <div className="stats-grid" style={{ marginBottom: 12 }}>
        <div className="stat-tile"><span className="label">Last Full Quarter</span><span className="value" style={{ color: 'var(--green)' }}>{money(latest?.revenue)}</span><span className="sub">{latest?.q || ''}</span></div>
        <div className="stat-tile"><span className="label">QoQ Change</span><span className="value" style={{ color: revChange == null ? 'var(--muted)' : parseFloat(revChange) >= 0 ? 'var(--green)' : '#ff6b6b' }}>{revChange == null ? '—' : `${parseFloat(revChange) >= 0 ? '+' : ''}${revChange}%`}</span><span className="sub">{prev ? `${latest.q} vs ${prev.q}` : ''}</span></div>
        <div className="stat-tile"><span className="label">This Quarter So Far</span><span className="value" style={{ color: 'var(--yellow)' }}>{money(current?.revenue)}</span><span className="sub">{current?.q} to date</span></div>
        <div className="stat-tile"><span className="label">Total Ad Spend</span><span className="value" style={{ color: 'var(--pink)' }}>{money(totalSpend)}</span><span className="sub">{hasSpend ? 'Meta + Google, where known' : 'No ad spend source connected'}</span></div>
      </div>

      <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 20, lineHeight: 1.6 }}>
        Revenue is the WooCommerce sales report{totalRev != null ? `, ${money(totalRev)} across these five quarters` : ''}. Nothing is estimated.
        {!data.store.connected && <> No store is connected, so there is no revenue to show. </>}
        {data.store.error && <> The store did not answer: {data.store.error}. </>}
        {!data.meta.source && <> Meta spend: nothing connected or uploaded. </>}
        {data.meta.source === 'upload' && <> Meta spend comes from uploaded Meta reports, only for the months uploaded. </>}
        {!data.google.source && <> Google Ads spend: not connected{data.google.error ? ` (${data.google.error})` : ''}. </>}
        {anyPart && <> A * marks a quarter where a spend source only has data for part of the quarter; no return is worked out for those. </>}
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ marginBottom: 16 }}><div className="section-title" style={{ fontSize: 15 }}>Quarterly Revenue vs Ad Spend</div></div>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={chartData} barGap={4}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis dataKey="name" tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `$${(v / 1000).toFixed(0)}K`} />
            <Tooltip content={<CustomTooltip />} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="revenue" name="Store Revenue" fill="var(--green)" radius={[4, 4, 0, 0]} fillOpacity={0.9} />
            <Bar dataKey="fb_spend" name="Meta Spend" stackId="spend" fill="var(--blue)" radius={[0, 0, 0, 0]} fillOpacity={0.85} />
            <Bar dataKey="ga_spend" name="Google Spend" stackId="spend" fill="var(--pink)" radius={[4, 4, 0, 0]} fillOpacity={0.85} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="card">
        <table className="data-table">
          <thead><tr><th>Quarter</th><th>Store Revenue</th><th>Orders</th><th>Meta Spend</th><th>Google Spend</th><th>Total Spend</th><th>Revenue ÷ Spend</th></tr></thead>
          <tbody>
            {quarters.map((q: any) => {
              const known = q.fb_spend != null || q.ga_spend != null;
              const spend = known ? (q.fb_spend || 0) + (q.ga_spend || 0) : null;
              // A full quarter of revenue over part of a quarter's spend would flatter the return, so it is left blank.
              const partCovered = part(q, 'fb') || part(q, 'ga');
              const ratio = spend && q.revenue != null && spend > 0 && !partCovered ? (q.revenue / spend).toFixed(1) : null;
              return (
                <tr key={q.q}>
                  <td style={{ fontWeight: 600 }}>{q.q}{q.to_date && <span style={{ color: 'var(--muted)', fontWeight: 400 }}> · to date</span>}</td>
                  <td style={{ color: 'var(--green)', fontWeight: 600 }}>{money(q.revenue)}</td>
                  <td>{q.orders != null ? q.orders.toLocaleString() : '—'}</td>
                  <td>{money(q.fb_spend)}{part(q, 'fb') && ' *'}</td>
                  <td>{money(q.ga_spend)}{part(q, 'ga') && ' *'}</td>
                  <td>{money(spend)}{(part(q, 'fb') || part(q, 'ga')) && ' *'}</td>
                  <td className={ratio && parseFloat(ratio) >= 5 ? 'roas-high' : 'roas-mid'}>{ratio ? `${ratio}×` : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
