'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ASSET_KINDS, KIND_INFO, isWalled, platformName, type AssetKind } from '@/lib/assets/kinds';
import type { DataRoute } from '@/lib/assets/routes';
import type { AssetRow } from '@/lib/assets/store';
import { AssetDraftBox, EMPTY_DRAFTS, KindBadge, KindSelect, readDrafts, type AssetDrafts } from '../../dashboard/_components/AssetDraftBox';

/**
 * Settings -> Project Assets. Every address this website's business has
 * online: the site, social profiles, Google Business Profile, review sites,
 * blog, shop, parasite pages and anything else. Adding one reads it and sends
 * what it says to the right part of the suite; the second tab shows the map
 * of where each kind of data goes (lib/assets/routes.ts).
 */
type Payload = {
  account: { id: number; name: string; domain: string };
  canEdit: boolean;
  backlinksAvailable: boolean;
  maxAssets: number;
  assets: AssetRow[];
  routes: DataRoute[];
};

const SCAN_CONCURRENCY = 3;
const TECH_NAMES: Record<string, string> = {
  wordpress: 'WordPress', woocommerce: 'WooCommerce', shopify: 'Shopify', wix: 'Wix', squarespace: 'Squarespace', webflow: 'Webflow',
  nextjs: 'Next.js', ghost: 'Ghost', bigcommerce: 'BigCommerce', 'google-tag-manager': 'Google Tag Manager', 'google-analytics': 'Google Analytics',
  'meta-pixel': 'Meta Pixel', 'tiktok-pixel': 'TikTok Pixel', klaviyo: 'Klaviyo',
};
const ROUTE_AREA: Record<string, string> = {
  'site-domain': 'Website', 'links-to-site': 'Link Monitor', 'profiles-found': 'Suggestions', 'backlink-profile': 'Research',
};
const STATUS_INFO = {
  live: { label: 'Automatic', sub: 'Written on every scan.', color: 'var(--green)' },
  hint: { label: 'Next step', sub: 'The suite points the way; a person finishes it.', color: 'var(--yellow)' },
  planned: { label: 'Planned', sub: 'On the map, not built yet.', color: 'var(--muted)' },
} as const;

const short = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
const num = (n: number) => n.toLocaleString('en-AU');

async function call(body: object) {
  const r = await fetch('/api/assets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { ok: r.ok, d: await r.json().catch(() => ({})) };
}

export default function ProjectAssetsPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState<'assets' | 'map'>('assets');
  const [drafts, setDrafts] = useState<AssetDrafts>(EMPTY_DRAFTS);
  const [backlinks, setBacklinks] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState<Set<number>>(new Set());
  const queue = useRef<number[]>([]);
  const running = useRef(0);
  const backlinksRef = useRef(true);
  backlinksRef.current = backlinks;

  const load = useCallback(async () => {
    const r = await fetch('/api/assets');
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setLoadError(d.error || 'Could not load the project assets.'); return null; }
    setData(d);
    return d as Payload;
  }, []);

  // Scans run a few at a time, one request each, so every row shows its own result as it lands.
  const pump = useCallback(() => {
    while (running.current < SCAN_CONCURRENCY && queue.current.length) {
      const id = queue.current.shift()!;
      running.current++;
      call({ action: 'scan', id, backlinks: backlinksRef.current })
        .then(({ ok, d }) => {
          if (ok && d.assets) setData(prev => (prev ? { ...prev, assets: d.assets } : prev));
          else if (!ok) setError(d.error || 'A scan did not finish.');
        })
        .finally(() => {
          running.current--;
          setScanning(prev => { const next = new Set(prev); next.delete(id); return next; });
          if (!queue.current.length && running.current === 0) load();
          pump();
        });
    }
  }, [load]);

  const scan = useCallback((ids: number[]) => {
    const fresh = ids.filter(id => !queue.current.includes(id));
    if (!fresh.length) return;
    queue.current.push(...fresh);
    setScanning(prev => new Set([...Array.from(prev), ...fresh]));
    pump();
  }, [pump]);

  // First load. Arriving from Add website (?scan=1) reads everything that was just added.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const auto = params.get('scan') === '1';
    if (auto) {
      const wantsBacklinks = params.get('backlinks') === '1';
      setBacklinks(wantsBacklinks);
      backlinksRef.current = wantsBacklinks;
      window.history.replaceState(null, '', window.location.pathname);
    }
    load().then(d => {
      if (auto && d?.canEdit) scan(d.assets.filter(a => a.state === 'active' && a.status === 'pending').map(a => a.id));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const assets = data?.assets || [];
  const active = useMemo(() => assets.filter(a => a.state === 'active'), [assets]);
  const suggested = useMemo(() => assets.filter(a => a.state === 'suggested'), [assets]);
  const pending = active.filter(a => a.status === 'pending' && !scanning.has(a.id));
  const canEdit = !!data?.canEdit;
  const siteDomain = data?.account.domain || '';

  const totals = useMemo(() => {
    const rated = active.filter(a => a.facts?.rating && a.facts.rating.count > 0);
    const reviews = rated.reduce((n, a) => n + a.facts!.rating!.count, 0);
    // Ratings on different scales (out of 5, out of 10) are put on a 5-star scale before averaging.
    const stars = reviews ? rated.reduce((n, a) => n + (a.facts!.rating!.value / (a.facts!.rating!.best || 5)) * 5 * a.facts!.rating!.count, 0) / reviews : 0;
    const own = active.find(a => a.facts?.backlinks);
    const links = active.reduce((n, a) => n + (a.facts?.linksToSite?.length || 0), 0);
    return { reviews, stars, ratedCount: rated.length, backlinks: own?.facts?.backlinks || null, links };
  }, [active]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setMsg(''); setError('');
    const { items } = readDrafts(drafts, siteDomain);
    if (!items.length) { setError('Type or paste at least one address.'); return; }
    setBusy(true);
    const { ok, d } = await call({ action: 'add', items: items.map(i => ({ url: i.url, kind: i.kind })) });
    setBusy(false);
    if (!ok) { setError(d.error || 'Could not add those.'); return; }
    const added: AssetRow[] = d.added || [];
    const parts = [`${added.length} added`];
    if (d.existing?.length) parts.push(`${d.existing.length} already in the project`);
    if (d.invalid?.length) parts.push(`${d.invalid.length} skipped`);
    setMsg(parts.join(', ') + '.');
    setDrafts(EMPTY_DRAFTS);
    await load();
    scan(added.map(a => a.id));
  }

  async function accept(ids: number[]) {
    setError('');
    for (const id of ids) await call({ action: 'accept', id });
    await load();
    scan(ids);
  }

  async function dismiss(id: number) {
    await call({ action: 'dismiss', id });
    load();
  }

  async function changeKind(id: number, kind: AssetKind) {
    await call({ action: 'update', id, kind });
    load();
  }

  async function remove(asset: AssetRow) {
    if (!window.confirm(`Remove ${short(asset.url)} from this project? Data already sent to the Link Monitor or Research stays there.`)) return;
    await fetch(`/api/assets?id=${asset.id}`, { method: 'DELETE' });
    load();
  }

  if (loadError) return <div className="card"><div className="section-title" style={{ fontSize: 15 }}>Project Assets</div><p className="section-sub">{loadError}</p></div>;
  if (!data) return <div className="card"><p className="section-sub">Loading…</p></div>;

  const groups = ASSET_KINDS.map(kind => ({ kind, rows: active.filter(a => a.kind === kind) })).filter(g => g.rows.length);
  const scanningNow = scanning.size > 0;

  return (
    <div>
      <div style={{ marginBottom: 20 }}>
        <h1 className="section-title" style={{ fontSize: 26 }}>Project Assets</h1>
        <p className="section-sub">
          Everything {data.account.name} has online. Add an address and the suite reads it, then puts what it finds where it belongs.
        </p>
      </div>

      <div className="tab-bar" style={{ marginBottom: 20 }}>
        <button type="button" className={`tab-btn${tab === 'assets' ? ' active' : ''}`} onClick={() => setTab('assets')}>Assets ({active.length})</button>
        <button type="button" className={`tab-btn${tab === 'map' ? ' active' : ''}`} onClick={() => setTab('map')}>Where the data goes</button>
      </div>

      {tab === 'assets' && (
        <>
          <div className="stats-grid" style={{ marginBottom: 20 }}>
            <div className="stat-tile">
              <span className="label">Assets</span>
              <span className="value">{active.length}</span>
              <span className="sub">{groups.length} of {ASSET_KINDS.length} kinds covered</span>
            </div>
            <div className="stat-tile">
              <span className="label">Trust</span>
              <span className="value">{totals.reviews ? `${totals.stars.toFixed(1)}★` : '—'}</span>
              <span className="sub">{totals.reviews ? `${num(totals.reviews)} reviews across ${totals.ratedCount} ${totals.ratedCount === 1 ? 'site' : 'sites'}` : 'No public ratings read yet'}</span>
            </div>
            <div className="stat-tile">
              <span className="label">Referring domains</span>
              <span className="value">{totals.backlinks ? num(totals.backlinks.referringDomains) : '—'}</span>
              <span className="sub">{totals.backlinks ? `${num(totals.backlinks.backlinks)} backlinks to the site` : data.backlinksAvailable ? 'Scan the website to pull them' : 'Connect DataForSEO to pull them'}</span>
            </div>
            <div className="stat-tile">
              <span className="label">Links from your assets</span>
              <span className="value">{totals.links}</span>
              <span className="sub">Found pointing at the site, sent to the Link Monitor</span>
            </div>
          </div>

          {canEdit && (
            <form onSubmit={add} className="card" style={{ marginBottom: 20 }}>
              <div className="section-title" style={{ fontSize: 15, marginBottom: 4 }}>Add assets</div>
              <p className="section-sub" style={{ marginBottom: 14 }}>
                Social profiles, Google Business, trust and review sites, blogs, the shop, parasite pages, anything else. Paste as many as you like; each one is labelled for you and can be changed.
              </p>
              <AssetDraftBox drafts={drafts} onChange={setDrafts} siteDomain={siteDomain} />
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12, color: 'var(--muted)', cursor: 'pointer', marginTop: 12 }}>
                <input type="checkbox" checked={backlinks} onChange={e => setBacklinks(e.target.checked)} style={{ marginTop: 2 }} />
                <span>
                  Pull the backlink profile for domains the business owns (DataForSEO, about US$0.10 per domain; a copy under 7 days old is free).
                  {!data.backlinksAvailable && <> DataForSEO is not connected yet: <Link href="/admin/connections" style={{ color: 'var(--pink)' }}>connect it</Link>.</>}
                </span>
              </label>
              {msg && <div style={{ fontSize: 12, color: 'var(--green)', marginTop: 10 }}>✓ {msg}</div>}
              {error && <div style={{ fontSize: 12, color: '#ff6b6b', marginTop: 10 }}>{error}</div>}
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 14, flexWrap: 'wrap' }}>
                <button className="btn btn-pink" type="submit" disabled={busy}>{busy ? 'Adding…' : 'Add and scan'}</button>
                {pending.length > 0 && (
                  <button className="btn btn-ghost" type="button" onClick={() => scan(pending.map(a => a.id))}>Scan {pending.length} waiting</button>
                )}
                {active.length > 0 && !scanningNow && (
                  <button className="btn btn-ghost" type="button" onClick={() => scan(active.map(a => a.id))}>Rescan all</button>
                )}
                {scanningNow && <span style={{ fontSize: 12, color: 'var(--muted)' }}>Reading {scanning.size} {scanning.size === 1 ? 'address' : 'addresses'}…</span>}
              </div>
            </form>
          )}

          {suggested.length > 0 && (
            <div className="card" style={{ marginBottom: 20, borderColor: 'rgba(255,204,42,0.35)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
                <div>
                  <div className="section-title" style={{ fontSize: 15 }}>Found on your site</div>
                  <p className="section-sub">The site links to these. Add the ones that belong to the business.</p>
                </div>
                {canEdit && <button className="btn btn-ghost" type="button" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => accept(suggested.map(a => a.id))}>Add all {suggested.length}</button>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {suggested.map(a => (
                  <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, flexWrap: 'wrap' }}>
                    <KindBadge kind={a.kind} />
                    <a href={a.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: '1 1 220px' }}>{short(a.url)}</a>
                    <span style={{ color: 'var(--muted)', fontSize: 12 }}>{platformName(a.platform)}</span>
                    {canEdit && (
                      <span style={{ display: 'flex', gap: 6 }}>
                        <button className="btn btn-pink" type="button" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => accept([a.id])}>Add</button>
                        <button className="btn btn-ghost" type="button" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => dismiss(a.id)}>Not ours</button>
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {active.length === 0 && (
            <div className="card"><p className="section-sub">No assets yet. {canEdit ? 'Add the website first, then everything else the business has online.' : 'An admin can add them here.'}</p></div>
          )}

          {groups.map(group => (
            <div key={group.kind} className="card" style={{ marginBottom: 16, padding: '16px 0 4px' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '0 24px 10px' }}>
                <span style={{ width: 8, height: 8, borderRadius: 4, background: KIND_INFO[group.kind].color, display: 'inline-block' }} />
                <span className="section-title" style={{ fontSize: 15 }}>{KIND_INFO[group.kind].plural}</span>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>{group.rows.length}</span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ minWidth: 760 }}>
                  <thead><tr><th style={{ paddingLeft: 24 }}>Asset</th><th>What we read</th><th>Where it went</th><th style={{ paddingRight: 24 }}></th></tr></thead>
                  <tbody>
                    {group.rows.map(a => <AssetLine key={a.id} asset={a} busy={scanning.has(a.id)} canEdit={canEdit}
                      onScan={() => scan([a.id])} onKind={k => changeKind(a.id, k)} onRemove={() => remove(a)} />)}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </>
      )}

      {tab === 'map' && <DataMap routes={data.routes} />}
    </div>
  );
}

function AssetLine({ asset, busy, canEdit, onScan, onKind, onRemove }: {
  asset: AssetRow; busy: boolean; canEdit: boolean; onScan: () => void; onKind: (k: AssetKind) => void; onRemove: () => void;
}) {
  const f = asset.facts;
  const title = asset.label || f?.business?.name || f?.page?.siteName || f?.page?.title || asset.handle || short(asset.url);
  const routed = Object.entries(asset.routed || {});
  const nextSteps: { text: string; href: string }[] = [];
  if (f?.tech?.includes('woocommerce')) nextSteps.push({ text: 'Connect the WooCommerce store', href: '/admin/connections' });
  if (f?.readable && (asset.kind === 'website' || asset.kind === 'blog') && (!asset.platform || asset.platform === 'own-site')) nextSteps.push({ text: 'Run a site audit', href: '/dashboard/seo' });

  return (
    <tr>
      <td style={{ paddingLeft: 24, verticalAlign: 'top', maxWidth: 300 }}>
        <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={title}>{title}</div>
        <a href={asset.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--muted)', fontSize: 12, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{short(asset.url)}</a>
        {platformName(asset.platform) && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{platformName(asset.platform)}{asset.handle ? ` · ${asset.handle}` : ''}</div>}
      </td>
      <td style={{ verticalAlign: 'top', maxWidth: 340, fontSize: 12 }}>
        {busy || asset.status === 'scanning' ? <span style={{ color: 'var(--muted)' }}>Reading…</span>
          : asset.status === 'pending' ? <span style={{ color: 'var(--muted)' }}>Not read yet</span>
          : asset.status === 'failed' ? <span style={{ color: '#ff6b6b' }}>{asset.error || 'The scan failed.'}</span>
          : !f?.readable ? <span style={{ color: 'var(--yellow)' }}>Link saved. {asset.error}</span>
          : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {f.page?.description && <span style={{ color: 'var(--muted)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{f.page.description}</span>}
              {f.audience && <span><strong>{num(f.audience.count)}</strong> {f.audience.label}</span>}
              {f.rating && <span><strong>{f.rating.value}</strong> out of {f.rating.best}{f.rating.count ? `, ${num(f.rating.count)} reviews` : ''}</span>}
              {(f.business?.phone || f.business?.address) && <span style={{ color: 'var(--muted)' }}>{[f.business.phone, f.business.address].filter(Boolean).join(' · ')}</span>}
              {f.backlinks && <span>{num(f.backlinks.referringDomains)} referring domains, {num(f.backlinks.backlinks)} backlinks</span>}
              {!!f.linksToSite?.length && <span>{f.linksToSite.length} {f.linksToSite.length === 1 ? 'link' : 'links'} to the site{f.linksToSite.every(l => l.nofollow) ? ' (nofollow)' : ''}</span>}
              {!f.linksToSite?.length && asset.kind !== 'website' && asset.platform !== 'own-site' && <span style={{ color: 'var(--muted)' }}>{isWalled(asset.platform) ? 'This platform shows outside tools very little, so links to the site cannot be checked here' : 'No link to the site found on this page'}</span>}
              {(!!f.feeds?.length || !!f.sitemaps?.length) && <span style={{ color: 'var(--muted)' }}>{[f.feeds?.length ? `${f.feeds.length} feed${f.feeds.length === 1 ? '' : 's'}` : '', f.sitemaps?.length ? `${f.sitemaps.length} sitemap${f.sitemaps.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ')}</span>}
              {!!f.tech?.length && (
                <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {f.tech.map(t => <span key={t} className="badge" style={{ background: 'rgba(255,255,255,0.05)', color: 'var(--muted)', border: '1px solid var(--border)' }}>{TECH_NAMES[t] || t}</span>)}
                </span>
              )}
            </div>
          )}
      </td>
      <td style={{ verticalAlign: 'top', maxWidth: 300, fontSize: 12 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {routed.map(([id, line]) => (
            <span key={id}><span style={{ color: 'var(--green)' }}>→ {ROUTE_AREA[id] || id}:</span> <span style={{ color: 'var(--muted)' }}>{line}</span></span>
          ))}
          {nextSteps.map(step => (
            <Link key={step.text} href={step.href} style={{ color: 'var(--yellow)' }}>Next: {step.text} →</Link>
          ))}
          {!routed.length && !nextSteps.length && asset.status === 'ready' && <span style={{ color: 'var(--muted)' }}>Kept with the asset</span>}
        </div>
      </td>
      <td style={{ verticalAlign: 'top', textAlign: 'right', whiteSpace: 'nowrap', paddingRight: 24 }}>
        {canEdit && (
          <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            <KindSelect value={asset.kind} onChange={onKind} disabled={busy} />
            <button className="btn btn-ghost" type="button" style={{ padding: '4px 10px', fontSize: 11 }} disabled={busy} onClick={onScan}>{asset.status === 'pending' ? 'Scan' : 'Rescan'}</button>
            <button className="btn btn-ghost" type="button" style={{ padding: '4px 10px', fontSize: 11, color: '#ff6b6b' }} disabled={busy} onClick={onRemove}>Remove</button>
          </span>
        )}
      </td>
    </tr>
  );
}

function DataMap({ routes }: { routes: DataRoute[] }) {
  return (
    <div>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="section-title" style={{ fontSize: 15 }}>Where the data goes</div>
        <p className="section-sub" style={{ maxWidth: 760 }}>
          One rule per kind of data: what is read, from which assets, and where it lands. This page is drawn straight from the list the suite itself follows,
          so it is always what actually happens. A new feature gets a line here before it gets any code.
        </p>
      </div>
      {(['live', 'hint', 'planned'] as const).map(status => {
        const rows = routes.filter(r => r.status === status);
        if (!rows.length) return null;
        const info = STATUS_INFO[status];
        return (
          <div key={status} className="card" style={{ marginBottom: 16, padding: '16px 0 4px' }}>
            <div style={{ padding: '0 24px 10px' }}>
              <span className="section-title" style={{ fontSize: 15, color: info.color }}>{info.label}</span>
              <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 10 }}>{info.sub}</span>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: 820 }}>
                <thead><tr><th style={{ paddingLeft: 24 }}>What is read</th><th>From</th><th>Goes to</th><th style={{ paddingRight: 24 }}>The rule</th></tr></thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.id}>
                      <td style={{ paddingLeft: 24, verticalAlign: 'top', fontWeight: 600, maxWidth: 220 }}>{r.fact}</td>
                      <td style={{ verticalAlign: 'top', maxWidth: 200 }}>
                        <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {r.from.length === ASSET_KINDS.length ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>Every asset</span> : r.from.map(k => <KindBadge key={k} kind={k} />)}
                        </span>
                      </td>
                      <td style={{ verticalAlign: 'top', maxWidth: 220 }}>
                        <Link href={r.href} style={{ color: 'var(--pink)' }}>{r.to}</Link>
                        <div style={{ fontSize: 11, color: 'var(--muted)', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', marginTop: 2 }}>{r.store}</div>
                      </td>
                      <td style={{ verticalAlign: 'top', fontSize: 12, color: 'var(--muted)', paddingRight: 24, maxWidth: 380 }}>{r.rule}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
