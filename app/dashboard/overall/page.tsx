'use client';
import { useEffect, useRef, useState } from 'react';
import NoDataYet from '../_components/NoDataYet';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';

const money = (n: number | null | undefined) => (n == null ? '—' : '$' + Math.round(n).toLocaleString());
const SOURCE_LABEL: Record<string, string> = { live: 'live', upload: 'uploaded reports', entered: 'entered under Admin' };

export default function OverallRoiPage() {
  const [data, setData] = useState<any>(null);
  const [source, setSource] = useState('');
  const tries = useRef(0);

  useEffect(() => {
    let timer: any;
    let gone = false;
    const load = () => fetch('/api/data/overall').then(r => r.json()).then(d => {
      if (gone) return;
      setData(d.data); setSource(d.source);
      // Channel revenue is read from every order of the month. The first pass takes a moment: ask again.
      if (d.data?.attribution?.status === 'pending' && tries.current++ < 12) timer = setTimeout(load, 6000);
    }).catch(() => { if (!gone) setSource('error'); });
    load();
    return () => { gone = true; clearTimeout(timer); };
  }, []);

  if (source === 'empty') return (
    <NoDataYet title="Overall ROI" sub="Combined performance across all marketing channels"
      what="This screen adds up spend and revenue across every channel. Connect the store and the ad accounts for this website and it fills in."
      steps={[{ label: 'Connections', href: '/admin/connections' }, { label: 'Project Assets', href: '/admin/assets' }]} />
  );
  if (source === 'error') return <div style={{ color: 'var(--muted)', padding: 40 }}>This screen could not load. Try again in a moment.</div>;
  if (!data) return <div style={{ color: 'var(--muted)', padding: 40 }}>Loading…</div>;

  const COLORS = ['#04AAE8', '#A8CF45', '#FFCC2A', '#E7258D'];
  const roasClass = (r: number) => (r >= 5 ? 'roas-high' : r >= 3 ? 'roas-mid' : 'roas-low');

  const { store, spend, attribution } = data;
  const channels: any[] = data.channels || [];
  const pieData = channels.filter(c => c.spend > 0).map(c => ({ name: c.name, value: Math.round(c.spend) }));
  const withRoas = channels.filter(c => c.roas != null && c.roas > 0);
  const net = store.revenue != null && spend.total != null ? store.revenue - spend.total : null;
  const attributed = attribution.status === 'ready' ? attribution.revenue : null;

  const counted = [
    spend.meta != null ? `Meta (${SOURCE_LABEL[spend.metaSource] || 'live'})` : null,
    spend.google != null ? 'Google Ads (live)' : null,
    spend.seo != null ? 'SEO cost' : null,
  ].filter(Boolean);
  const missing = [
    spend.meta == null ? 'Meta Ads' : null,
    spend.google == null ? 'Google Ads' : null,
    spend.seo == null ? 'SEO cost' : null,
  ].filter(Boolean);

  const CustomTooltip = ({ active, payload }: any) => {
    if (!active || !payload?.length) return null;
    return (
      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 14px' }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: payload[0].payload.fill }}>{payload[0].name}</div>
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>Spend: ${payload[0].value?.toLocaleString()}</div>
      </div>
    );
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h1 className="section-title" style={{ fontSize: 26 }}>Overall ROI</h1>
          <p className="section-sub">Combined performance across all marketing channels · {data.label}, month to date</p>
        </div>
        <span className="badge badge-live">Live</span>
      </div>

      <div className="stats-grid" style={{ marginBottom: 12 }}>
        <div className="stat-tile"><span className="label">Total Spend</span><span className="value" style={{ color: 'var(--pink)' }}>{money(spend.total)}</span><span className="sub">{counted.length ? counted.join(' + ') : 'No spend source connected'}</span></div>
        <div className="stat-tile"><span className="label">Store Revenue</span><span className="value" style={{ color: 'var(--green)' }}>{money(store.revenue)}</span><span className="sub">{store.connected ? (store.revenue != null ? `${(store.orders || 0).toLocaleString()} orders · WooCommerce sales report` : 'The store did not answer') : 'No store connected'}</span></div>
        <div className="stat-tile"><span className="label">After Marketing Spend</span><span className="value" style={{ color: 'var(--yellow)' }}>{money(net)}</span><span className="sub">Store revenue minus the spend counted</span></div>
        <div className="stat-tile"><span className="label">Overall ROAS</span><span className="value" style={{ color: 'var(--blue)' }}>{data.roas != null ? `${data.roas}×` : '—'}</span><span className="sub">Store revenue ÷ spend counted</span></div>
      </div>

      <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 20, lineHeight: 1.6 }}>
        Every figure is live for this month so far. Nothing is estimated.
        {missing.length > 0 && <> Not counted, because there is no data for it this month: {missing.join(', ')}. <a href="/admin/connections" style={{ color: '#04aae8' }}>Connections</a></>}
        {spend.metaSource === 'upload' && spend.meta != null && <> Meta spend comes from the uploaded Meta reports and runs to {spend.metaThrough}.</>}
        {spend.metaStale && <> That is too far behind this month's revenue to work out a return, so ROAS is left blank. Upload a newer Meta report to fill it in.</>}
        {spend.metaError && <> Meta did not answer: {spend.metaError}.</>}
        {spend.googleError && <> Google Ads did not answer: {spend.googleError}.</>}
        {store.error && <> Store: {store.error}.</>}
      </div>

      {(pieData.length > 0 || withRoas.length > 0) && (
        <div className="grid-2" style={{ marginBottom: 20 }}>
          <div className="card">
            <div style={{ marginBottom: 14 }}><div className="section-title" style={{ fontSize: 15 }}>Spend by Channel</div></div>
            {pieData.length > 0 ? (
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={pieData} cx="50%" cy="50%" innerRadius={60} outerRadius={90} paddingAngle={3} dataKey="value">
                    {pieData.map((_: any, i: number) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip content={<CustomTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : <div style={{ fontSize: 12, color: 'var(--muted)' }}>No spend recorded this month.</div>}
          </div>

          <div className="card">
            <div style={{ marginBottom: 14 }}><div className="section-title" style={{ fontSize: 15 }}>ROAS by Channel</div></div>
            {withRoas.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 8 }}>
                {withRoas.map((c: any, i: number) => (
                  <div key={c.key}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{ fontSize: 13, fontWeight: 500 }}>{c.name}</span>
                      <span className={roasClass(c.roas)} style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 15 }}>{c.roas.toFixed(2)}×</span>
                    </div>
                    <div style={{ background: 'var(--border)', borderRadius: 4, height: 6, overflow: 'hidden' }}>
                      <div style={{ width: `${Math.min((c.roas / 10) * 100, 100)}%`, height: '100%', background: COLORS[i % COLORS.length], borderRadius: 4, transition: 'width 0.8s ease' }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
                {attribution.status === 'pending' ? 'Reading this month\'s orders to see which channel each came from. This fills in by itself.' : 'Needs both spend and attributed revenue for a channel.'}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="card">
        <div style={{ marginBottom: 16 }}>
          <div className="section-title" style={{ fontSize: 15 }}>Channel Summary</div>
          <div className="section-sub">
            {attribution.status === 'ready' && <>Revenue by channel comes from WooCommerce order attribution: {attribution.orders.toLocaleString()} completed and processing orders this month{attribution.complete === false ? ' (more orders than one pass reads, so this is a part count)' : ''}.</>}
            {attribution.status === 'pending' && <>Reading this month's orders to see which channel each came from. Revenue by channel fills in by itself in a minute or so.</>}
            {attribution.status === 'off' && <>Connect the store to see which channel each order came from.</>}
            {attribution.status === 'error' && <>The store could not be read for order attribution: {attribution.error}</>}
          </div>
        </div>
        {channels.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>Nothing to list yet.</div>
        ) : (
          <table className="data-table">
            <thead><tr><th>Channel</th><th>Spend</th><th>Attributed Revenue</th><th>Orders</th><th>ROAS</th><th>% of Attributed Rev</th></tr></thead>
            <tbody>
              {channels.map((c: any) => (
                <tr key={c.key}>
                  <td style={{ fontWeight: 500 }}>{c.name}</td>
                  <td>{c.spend != null ? money(c.spend) : <span style={{ color: 'var(--muted)' }}>—</span>}</td>
                  <td style={{ color: 'var(--green)', fontWeight: 600 }}>{c.revenue != null ? money(c.revenue) : <span style={{ color: 'var(--muted)' }}>—</span>}</td>
                  <td>{c.orders != null ? c.orders.toLocaleString() : <span style={{ color: 'var(--muted)' }}>—</span>}</td>
                  <td>{c.roas != null ? <span className={roasClass(c.roas)}>{c.roas.toFixed(2)}×</span> : <span style={{ color: 'var(--muted)' }}>—</span>}</td>
                  <td style={{ color: 'var(--muted)' }}>{c.revenue != null && attributed ? ((c.revenue / attributed) * 100).toFixed(1) + '%' : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {attribution.status === 'ready' && store.revenue != null && (
          <div style={{ marginTop: 10, fontSize: 11, color: 'var(--muted)', lineHeight: 1.6 }}>
            Attributed revenue adds up to {money(attribution.revenue)}. It can differ a little from Store Revenue above, which is the WooCommerce sales report (it also counts on hold orders and takes off refunds).
          </div>
        )}
      </div>
    </div>
  );
}
