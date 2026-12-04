'use client';
import { useEffect, useRef, useState } from 'react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import NoDataYet from '../_components/NoDataYet';

const money = (n: number | null | undefined) => (n == null ? '—' : '$' + Math.round(n).toLocaleString());

export default function SeoRoiPage() {
  const [data, setData] = useState<any>(null);
  const [source, setSource] = useState('');
  const tries = useRef(0);

  useEffect(() => {
    let timer: any;
    let gone = false;
    const load = () => fetch('/api/data/seo-roi').then(r => r.json()).then(d => {
      if (gone) return;
      setData(d.data); setSource(d.source);
      // Organic revenue is read from every order of each month. The first pass takes a while: ask again.
      if (d.data?.pending > 0 && tries.current++ < 30) timer = setTimeout(load, 8000);
    }).catch(() => { if (!gone) setSource('error'); });
    load();
    return () => { gone = true; clearTimeout(timer); };
  }, []);

  if (source === 'empty') return (
    <NoDataYet title="SEO Cost vs Revenue" sub="Monthly SEO cost against organic revenue"
      what="This screen sets what SEO costs each month against the revenue organic search brings in. Add the monthly SEO cost and connect the store for this website and it fills in."
      steps={[{ label: 'SEO costs', href: '/admin/seo-costs' }, { label: 'Connections', href: '/admin/connections' }]} />
  );
  if (source === 'error') return <div style={{ color: 'var(--muted)', padding: 40 }}>This screen could not load. Try again in a moment.</div>;
  if (!data) return <div style={{ color: 'var(--muted)', padding: 40 }}>Loading…</div>;

  const monthly: any[] = data.monthly;
  const latestCost = [...monthly].reverse().find(m => m.cost != null);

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
          <h1 className="section-title" style={{ fontSize: 26 }}>SEO Cost vs Revenue</h1>
          <p className="section-sub">Monthly SEO cost against the revenue of orders that came from organic search</p>
        </div>
        <span className="badge badge-live">Live</span>
      </div>

      <div className="stats-grid" style={{ marginBottom: 12 }}>
        <div className="stat-tile"><span className="label">SEO Cost</span><span className="value" style={{ color: 'var(--pink)' }}>{money(data.total_cost)}</span><span className="sub">{data.months_compared ? `${data.months_compared} month${data.months_compared > 1 ? 's' : ''} compared` : 'No month has both figures yet'}</span></div>
        <div className="stat-tile"><span className="label">Organic Revenue</span><span className="value" style={{ color: 'var(--green)' }}>{money(data.total_revenue)}</span><span className="sub">Same months · order attribution</span></div>
        <div className="stat-tile"><span className="label">SEO ROI</span><span className="value" style={{ color: 'var(--yellow)' }}>{data.roi != null ? `${data.roi}%` : '—'}</span><span className="sub">(Revenue − cost) ÷ cost</span></div>
        <div className="stat-tile"><span className="label">Latest Monthly Cost</span><span className="value" style={{ color: 'var(--blue)' }}>{money(latestCost?.cost)}</span><span className="sub">{latestCost ? `${latestCost.month} · as entered` : 'None entered'}</span></div>
      </div>

      <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 20, lineHeight: 1.6 }}>
        Nothing is estimated. Cost is what was entered under <a href="/admin/seo-costs" style={{ color: '#04aae8' }}>SEO costs</a>. Organic revenue is the total of completed and processing orders that WooCommerce order attribution puts down to organic search. The totals only add up months that have both.
        {!data.costs_entered && <> No SEO cost has been entered for these months, so there is no ROI yet.</>}
        {!data.store.connected && <> No store is connected, so there is no revenue to show.</>}
        {data.store.error && <> The store did not answer: {data.store.error}.</>}
        {data.pending > 0 && <> Still reading orders for {data.pending} month{data.pending > 1 ? 's' : ''}. This fills in by itself; the first pass takes a few minutes on a busy store.</>}
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ marginBottom: 16 }}><div className="section-title" style={{ fontSize: 15 }}>SEO Cost vs Organic Revenue</div></div>
        <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={monthly}>
            <defs>
              <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#A8CF45" stopOpacity={0.3} />
                <stop offset="95%" stopColor="#A8CF45" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="costGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#E7258D" stopOpacity={0.3} />
                <stop offset="95%" stopColor="#E7258D" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="month" tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `$${(v / 1000).toFixed(0)}K`} />
            <Tooltip content={<CustomTooltip />} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Area type="monotone" dataKey="organic_revenue" name="Organic Revenue" stroke="#A8CF45" strokeWidth={2.5} fill="url(#revGrad)" />
            <Area type="monotone" dataKey="cost" name="SEO Cost" stroke="#E7258D" strokeWidth={2} fill="url(#costGrad)" strokeDasharray="5 3" />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="card">
        <table className="data-table">
          <thead><tr><th>Month</th><th>SEO Cost</th><th>Organic Revenue</th><th>Organic Orders</th><th>Revenue − Cost</th><th>ROI</th></tr></thead>
          <tbody>
            {monthly.map((m: any) => {
              const both = m.cost != null && m.organic_revenue != null;
              const net = both ? m.organic_revenue - m.cost : null;
              const roi = both && m.cost > 0 ? ((net! / m.cost) * 100).toFixed(0) : null;
              return (
                <tr key={m.ym}>
                  <td style={{ fontWeight: 600 }}>{m.month}{m.to_date && <span style={{ color: 'var(--muted)', fontWeight: 400 }}> · to date</span>}</td>
                  <td style={{ color: 'var(--pink)' }}>{m.cost != null ? money(m.cost) : <span style={{ color: 'var(--muted)' }}>not entered</span>}</td>
                  <td style={{ color: 'var(--green)', fontWeight: 600 }}>{m.pending ? <span style={{ color: 'var(--muted)', fontWeight: 400 }}>reading orders…</span> : money(m.organic_revenue)}</td>
                  <td>{m.organic_orders != null ? m.organic_orders.toLocaleString() : '—'}</td>
                  <td style={{ color: net == null ? 'var(--muted)' : net > 0 ? 'var(--green)' : '#ff6b6b' }}>{money(net)}</td>
                  <td className={roi && parseFloat(roi) > 200 ? 'roas-high' : 'roas-mid'}>{roi ? `${roi}%` : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
