'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { STORE_STATUS_COLOR } from '@/lib/store-platforms';
import { Notice, PageHead, SourceBadge, StatusPill, Tile, eyebrow, post } from '../_ui';
import { StorePicker, type Catalogue } from './StorePicker';

type Store = {
  id: number; platform: string; platformName: string; group: string; groupLabel: string; color: string; name: string; isMain: boolean; status: string;
  storeUrl: string; sellerUrl: string; currency: string; connection: string; source: string; salesRows: number; lastSaleDay: string | null;
  listingsLive: number; listingsPlanned: number;
};

function StoreCard({ s, big }: { s: Store; big?: boolean }) {
  const sales = s.connection ? 'Sales read live' : s.salesRows ? `${s.salesRows.toLocaleString()} sale${s.salesRows === 1 ? '' : 's'} recorded` : 'No sales source yet';
  return (
    <Link href={`/dashboard/ecommerce/stores/${s.id}`} className="card"
      style={{ padding: big ? 22 : 16, display: 'flex', flexDirection: 'column', gap: 10, borderTop: `3px solid ${s.color}`, textDecoration: 'none', color: 'var(--text)', minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ ...eyebrow, color: s.color, fontSize: 10 }}>{s.platformName}{s.isMain ? ' · main store' : ''}</div>
          <div style={{ fontSize: big ? 19 : 15, fontWeight: 700, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</div>
        </div>
        <StatusPill status={s.status} />
      </div>
      <div style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <span>{s.listingsLive} product{s.listingsLive === 1 ? '' : 's'} live{s.listingsPlanned ? ` · ${s.listingsPlanned} planned` : ''}</span>
        <span>{sales}</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto' }}>
        <SourceBadge source={s.source} />
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>Open →</span>
      </div>
    </Link>
  );
}

export default function StoresPage() {
  const router = useRouter();
  const [stores, setStores] = useState<Store[]>([]);
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [offer, setOffer] = useState<{ url: string } | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [picker, setPicker] = useState<'' | 'add' | 'main'>('');
  const [filter, setFilter] = useState('All');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const r = await fetch('/api/ecommerce/stores');
    if (r.ok) {
      const d = await r.json();
      setStores(d.stores); setCatalogue(d.catalogue); setOffer(d.offer); setCanEdit(d.canEdit);
    } else setError('The stores could not be loaded. Try again in a moment.');
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const main = stores.find(s => s.isMain) || null;
  const have = useMemo(() => new Set(stores.map(s => s.platform)), [stores]);
  const statusCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of stores) m.set(s.status, (m.get(s.status) || 0) + 1);
    return m;
  }, [stores]);
  const needle = q.trim().toLowerCase();
  const shown = stores.filter(s => !s.isMain && (filter === 'All' || s.status === filter) && (!needle || `${s.name} ${s.platformName} ${s.groupLabel}`.toLowerCase().includes(needle)));
  const byGroup = useMemo(() => {
    const m = new Map<string, { label: string; color: string; stores: Store[] }>();
    for (const s of shown) {
      const g = m.get(s.group) || { label: s.groupLabel, color: s.color, stores: [] };
      g.stores.push(s); m.set(s.group, g);
    }
    return Array.from(m.values());
  }, [shown]);

  async function useConnected() {
    setBusy(true); setError('');
    const out = await post('/api/ecommerce/stores', { action: 'useConnected' });
    setBusy(false);
    if (out.error) { setError(out.error); return; }
    load();
  }

  function added(ids: number[]) {
    setPicker('');
    if (ids.length === 1) router.push(`/dashboard/ecommerce/stores/${ids[0]}?tab=settings`);
    else load();
  }

  if (loading) return <div className="card" style={{ color: 'var(--muted)', fontSize: 13 }}>Loading…</div>;

  const live = statusCounts.get('Live') || 0;
  const coming = (statusCounts.get('Planned') || 0) + (statusCounts.get('Setting up') || 0) + (statusCounts.get('Under review') || 0);
  const unused = catalogue ? catalogue.platforms.filter(p => !have.has(p.key)).length : 0;

  return (
    <div>
      <PageHead title="Stores" sub="Every place this website sells, or is going to. The main store first, then every marketplace, social shop and platform. Open a store for its settings, products and sales.">
        {canEdit && <button type="button" onClick={() => setPicker('add')} className="btn btn-pink">+ Add stores</button>}
      </PageHead>

      {error && <div style={{ marginBottom: 14 }}><Notice tone="bad">{error}</Notice></div>}

      <div className="stats-grid" style={{ marginBottom: 18 }}>
        <Tile label="Stores" value={stores.length} sub="added to this website" />
        <Tile label="Live" value={live} color="#A8CF45" sub="selling now" />
        <Tile label="On the way" value={coming} color="#04AAE8" sub="planned, setting up or under review" />
        <Tile label="Places not used yet" value={unused} sub={catalogue ? `of ${catalogue.platforms.length} in the list` : ''} />
      </div>

      <div style={{ ...eyebrow, marginBottom: 8 }}>Main store</div>
      {main ? (
        <div style={{ marginBottom: 22, maxWidth: 560 }}><StoreCard s={main} big /></div>
      ) : (
        <div className="card" style={{ marginBottom: 22, padding: 20, borderStyle: 'dashed' }}>
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>No main store yet</div>
          <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.5, marginBottom: 14, maxWidth: 640 }}>
            The main store is the website&apos;s own shop: the one every other store points back to.
            {offer ? ` This website already has a WooCommerce store connected (${offer.url.replace(/^https?:\/\//, '')}), so it can be the main store in one click and its sales are read live.` : ''}
          </div>
          {canEdit ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {offer && <button type="button" onClick={useConnected} disabled={busy} className="btn btn-pink" style={{ opacity: busy ? 0.6 : 1 }}>{busy ? 'Setting up…' : 'Use the connected WooCommerce store'}</button>}
              <button type="button" onClick={() => setPicker('main')} className={offer ? 'btn btn-ghost' : 'btn btn-pink'}>Choose the main store</button>
            </div>
          ) : <div style={{ fontSize: 12, color: 'var(--muted)' }}>An admin can set it.</div>}
        </div>
      )}

      {main && offer && canEdit && (
        <div style={{ marginBottom: 18 }}>
          <Notice>
            This website also has a WooCommerce store connected ({offer.url.replace(/^https?:\/\//, '')}) that is not in the list.{' '}
            <button type="button" onClick={useConnected} disabled={busy} style={{ background: 'none', border: 'none', color: 'inherit', textDecoration: 'underline', cursor: 'pointer', padding: 0, font: 'inherit' }}>Add it, with live sales</button>
          </Notice>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={eyebrow}>Every other store</div>
        {stores.length > (main ? 1 : 0) && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {['All', ...Array.from(statusCounts.keys())].map(st => (
              <button key={st} type="button" onClick={() => setFilter(st)} aria-pressed={filter === st}
                style={{ padding: '4px 10px', borderRadius: 16, fontSize: 11, cursor: 'pointer', border: `1px solid ${filter === st ? (STORE_STATUS_COLOR[st] || 'var(--pink)') : 'var(--border)'}`, background: 'transparent', color: filter === st ? 'var(--text)' : 'var(--muted)', fontWeight: filter === st ? 700 : 400 }}>
                {st}{st === 'All' ? '' : ` ${statusCounts.get(st)}`}
              </button>
            ))}
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a store" aria-label="Find a store" className="form-input" style={{ width: 160, padding: '6px 10px', fontSize: 12 }} />
          </div>
        )}
      </div>

      {byGroup.map(g => (
        <section key={g.label} style={{ marginBottom: 18 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: g.color, marginBottom: 8 }}>{g.label} <span style={{ color: 'var(--muted)', fontWeight: 400 }}>· {g.stores.length}</span></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
            {g.stores.map(s => <StoreCard key={s.id} s={s} />)}
          </div>
        </section>
      ))}

      {!shown.length && (
        <div className="card" style={{ color: 'var(--muted)', fontSize: 13, lineHeight: 1.6 }}>
          {stores.length > (main ? 1 : 0)
            ? 'No store matches that filter.'
            : <>No other stores yet. {canEdit ? 'Press Add stores and tick every marketplace, social shop and platform you sell on or want to: Gumroad, eBay, Amazon, TikTok Shop and the rest.' : ''}</>}
        </div>
      )}

      {picker && catalogue && <StorePicker catalogue={catalogue} have={have} main={picker === 'main'} onClose={() => setPicker('')} onAdded={added} />}
    </div>
  );
}
