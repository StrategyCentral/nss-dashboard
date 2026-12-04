'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Field, Modal, Notice, PageHead, Tile, eyebrow, post } from '../_ui';

type Product = { id: number; parentId: number | null; name: string; sku: string; kind: string; price: number | null; source: string; notes: string };
type Store = { id: number; name: string; platformName: string; status: string; color: string; isMain: boolean; connection: string };
type Kind = { key: string; label: string; short: string };

const API = '/api/ecommerce/products';
const NEXT: Record<string, string | null> = { '': 'planned', planned: 'live', live: null, paused: 'live' };
const CELL: Record<string, { bg: string; border: string; title: string }> = {
  '':      { bg: 'transparent', border: '#333',    title: 'Not on this store. Click to plan it.' },
  planned: { bg: '#04AAE833',   border: '#04AAE8', title: 'Planned. Click to mark it live.' },
  live:    { bg: '#A8CF45',     border: '#A8CF45', title: 'Live. Click to take it off.' },
  paused:  { bg: '#55555588',   border: '#777',    title: 'Paused. Click to mark it live.' },
};

function AddProducts({ kinds, parents, onClose, onDone }: { kinds: Kind[]; parents: Product[]; onClose: () => void; onDone: (text: string) => void }) {
  const [many, setMany] = useState(false);
  const [f, setF] = useState({ name: '', sku: '', price: '', kind: kinds[0]?.key || 'physical', parentId: '' });
  const [lines, setLines] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    const out = await post(API, many ? { action: 'add', lines, kind: f.kind } : { action: 'add', ...f });
    setBusy(false);
    if (out.error) { setError(out.error); return; }
    onDone(`${out.added} product${out.added === 1 ? '' : 's'} added${out.skipped ? `, ${out.skipped} already in the list` : ''}.`);
  }

  return (
    <Modal title="Add products" onClose={onClose} width={600}>
      <div className="tab-bar" style={{ marginBottom: 14 }}>
        {[[false, 'One product'], [true, 'Many at once']].map(([v, label]) => (
          <button key={String(v)} type="button" className="tab-btn" onClick={() => setMany(v as boolean)} style={many === v ? { borderColor: 'var(--pink)', color: 'var(--text)' } : undefined}>{label as string}</button>
        ))}
      </div>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {many ? (
          <Field label="One product per line" hint='Name, then SKU and price if you have them, split by commas or tabs. Start a line with a dash to make it a sub product of the line above.'>
            <textarea autoFocus required value={lines} onChange={e => setLines(e.target.value)} rows={10} className="form-input" style={{ fontFamily: 'monospace', fontSize: 12, resize: 'vertical' }}
              placeholder={'Blue widget, BW-1, 29\n- Blue widget large, BW-1-L, 35\n- Blue widget small, BW-1-S, 25\nRed widget, RW-1, 29'} />
          </Field>
        ) : (
          <>
            <Field label="Product name"><input autoFocus required value={f.name} onChange={e => setF(v => ({ ...v, name: e.target.value }))} className="form-input" /></Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="SKU (optional)"><input value={f.sku} onChange={e => setF(v => ({ ...v, sku: e.target.value }))} className="form-input" /></Field>
              <Field label="Usual price (optional)"><input inputMode="decimal" value={f.price} onChange={e => setF(v => ({ ...v, price: e.target.value }))} className="form-input" /></Field>
            </div>
            <Field label="Sub product of" hint="A size, colour, tier or bundle of another product.">
              <select value={f.parentId} onChange={e => setF(v => ({ ...v, parentId: e.target.value }))} className="form-input">
                <option value="">Nothing: it is a product of its own</option>
                {parents.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          </>
        )}
        <Field label="What kind of product" hint="Used to suggest the right places to sell it.">
          <select value={f.kind} onChange={e => setF(v => ({ ...v, kind: e.target.value }))} className="form-input">{kinds.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}</select>
        </Field>
        {error && <Notice tone="bad">{error}</Notice>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-pink" disabled={busy} style={{ opacity: busy ? 0.6 : 1 }}>{busy ? 'Adding…' : 'Add'}</button>
        </div>
      </form>
    </Modal>
  );
}

function EditProduct({ p, kinds, onClose, onDone }: { p: Product; kinds: Kind[]; onClose: () => void; onDone: (text: string) => void }) {
  const [f, setF] = useState({ name: p.name, sku: p.sku, price: p.price == null ? '' : String(p.price), kind: p.kind, notes: p.notes });
  const [sub, setSub] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (body: object, text: string) => {
    setBusy(true); setError('');
    const out = await post(API, body);
    setBusy(false);
    if (out.error) setError(out.error); else onDone(text);
  };
  return (
    <Modal title={p.name} onClose={onClose} width={560}>
      <form onSubmit={e => { e.preventDefault(); run({ action: 'update', id: p.id, ...f }, 'Saved.'); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Field label="Product name"><input required value={f.name} onChange={e => setF(v => ({ ...v, name: e.target.value }))} className="form-input" /></Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="SKU"><input value={f.sku} onChange={e => setF(v => ({ ...v, sku: e.target.value }))} className="form-input" /></Field>
          <Field label="Usual price"><input inputMode="decimal" value={f.price} onChange={e => setF(v => ({ ...v, price: e.target.value }))} className="form-input" /></Field>
        </div>
        {!p.parentId && (
          <Field label="What kind of product"><select value={f.kind} onChange={e => setF(v => ({ ...v, kind: e.target.value }))} className="form-input">{kinds.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}</select></Field>
        )}
        <Field label="Notes"><textarea value={f.notes} onChange={e => setF(v => ({ ...v, notes: e.target.value }))} rows={3} className="form-input" style={{ resize: 'vertical' }} /></Field>
        {error && <Notice tone="bad">{error}</Notice>}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost" disabled={busy} style={{ color: '#ff6b6b', borderColor: '#5a2a2a', fontSize: 12 }}
            onClick={() => { if (confirm(`Remove ${p.name}${p.parentId ? '' : ' and its sub products'} from the list? Recorded sales keep the name.`)) run({ action: 'remove', id: p.id }, 'Product removed.'); }}>
            Remove
          </button>
          <button type="submit" className="btn btn-pink" disabled={busy} style={{ opacity: busy ? 0.6 : 1 }}>Save</button>
        </div>
      </form>
      {!p.parentId && (
        <form onSubmit={e => { e.preventDefault(); if (sub.trim()) run({ action: 'add', name: sub, parentId: p.id, kind: p.kind }, 'Sub product added.'); }} style={{ borderTop: '1px solid var(--border)', marginTop: 16, paddingTop: 14, display: 'flex', gap: 8 }}>
          <input value={sub} onChange={e => setSub(e.target.value)} placeholder="Add a sub product: a size, tier or bundle" aria-label="New sub product" className="form-input" />
          <button type="submit" className="btn btn-ghost" disabled={busy || !sub.trim()}>Add</button>
        </form>
      )}
    </Modal>
  );
}

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [listings, setListings] = useState<Record<string, string>>({});
  const [kinds, setKinds] = useState<Kind[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [gapsOnly, setGapsOnly] = useState(false);
  const [limit, setLimit] = useState(150);
  const [msg, setMsg] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    const r = await fetch(API);
    if (r.ok) {
      const d = await r.json();
      setProducts(d.products); setStores(d.stores); setKinds(d.kinds); setCanEdit(d.canEdit);
      setListings(Object.fromEntries(d.listings.map((l: any) => [`${l.store_id}:${l.product_id}`, l.status])));
    }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const cols = useMemo(() => stores.filter(s => s.status !== 'Closed'), [stores]);
  const kindName = useMemo(() => Object.fromEntries(kinds.map(k => [k.key, k.short])), [kinds]);
  const needle = q.trim().toLowerCase();
  const gaps = (p: Product) => cols.filter(s => !listings[`${s.id}:${p.id}`]).length;
  const shown = products.filter(p =>
    (!needle || `${p.name} ${p.sku}`.toLowerCase().includes(needle)) && (!kind || p.kind === kind) && (!gapsOnly || gaps(p) > 0));
  const liveCount = Object.values(listings).filter(v => v === 'live').length;
  const plannedCount = Object.values(listings).filter(v => v === 'planned').length;
  const gapCount = Math.max(0, products.length * cols.length - Object.keys(listings).filter(k => cols.some(s => k.startsWith(`${s.id}:`))).length);
  const pullFrom = stores.find(s => s.connection === 'site-woocommerce' || s.connection === 'woocommerce');

  async function cycle(storeId: number, productId: number) {
    if (!canEdit) return;
    const k = `${storeId}:${productId}`;
    const next = NEXT[listings[k] || ''];
    setListings(m => { const c = { ...m }; if (next) c[k] = next; else delete c[k]; return c; });
    const out = await post(API, { action: 'setListing', storeId, productId, status: next });
    if (out.error) { setMsg({ tone: 'bad', text: out.error }); load(); }
  }

  async function planRow(p: Product) {
    const out = await post(API, { action: 'plan', productId: p.id });
    if (out.error) setMsg({ tone: 'bad', text: out.error });
    else { setMsg({ tone: 'good', text: out.added ? `${p.name} is now planned for ${out.added} more store${out.added === 1 ? '' : 's'}.` : `${p.name} is already on every open store.` }); load(); }
  }

  async function pull() {
    if (!pullFrom) return;
    setBusy('pull'); setMsg(null);
    const out = await post(`/api/ecommerce/stores/${pullFrom.id}`, { action: 'pullProducts' });
    setBusy('');
    if (out.error) setMsg({ tone: 'bad', text: out.error });
    else { setMsg({ tone: 'good', text: `${out.added} product${out.added === 1 ? '' : 's'} added from ${pullFrom.name}, ${out.updated} updated.${out.more ? ' The store has more than 500: only the newest 500 were read.' : ''}` }); load(); }
  }

  if (loading) return <div className="card" style={{ color: 'var(--muted)', fontSize: 13 }}>Loading…</div>;

  return (
    <div>
      <PageHead title="Products" sub="Everything this website sells, and where each product is on sale. Each column is a store. Click a square to plan a product for that store; click again when it is live.">
        {canEdit && pullFrom && <button type="button" className="btn btn-ghost" onClick={pull} disabled={busy === 'pull'} style={{ fontSize: 12 }}>{busy === 'pull' ? 'Reading the store…' : `Pull from ${pullFrom.name}`}</button>}
        {canEdit && <button type="button" className="btn btn-pink" onClick={() => setAdding(true)}>+ Add products</button>}
      </PageHead>

      {msg && <div style={{ marginBottom: 14 }}><Notice tone={msg.tone}>{msg.text}</Notice></div>}

      <div className="stats-grid" style={{ marginBottom: 18 }}>
        <Tile label="Products" value={products.filter(p => !p.parentId).length} sub={`${products.filter(p => p.parentId).length} sub products`} />
        <Tile label="Live listings" value={liveCount} color="#A8CF45" sub="a product on sale on a store" />
        <Tile label="Planned" value={plannedCount} color="#04AAE8" sub="to be listed" />
        <Tile label="Gaps" value={gapCount} sub={`across ${cols.length} store${cols.length === 1 ? '' : 's'}`} />
      </div>

      {!products.length ? (
        <div className="card" style={{ padding: 24, maxWidth: 680 }}>
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>No products yet for this website</div>
          <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }}>
            Add what this website sells, with sub products for sizes, tiers or bundles. Then every store gets a column here and you can see at a glance where each product is on sale and where it is missing.
            {pullFrom ? ` Or pull the products straight from ${pullFrom.name}.` : ''}
          </div>
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a product" aria-label="Find a product" className="form-input" style={{ width: 220, padding: '7px 10px', fontSize: 12 }} />
            <select value={kind} onChange={e => setKind(e.target.value)} aria-label="Kind of product" className="form-input" style={{ width: 'auto', padding: '7px 10px', fontSize: 12 }}>
              <option value="">Every kind</option>
              {kinds.filter(k => products.some(p => p.kind === k.key)).map(k => <option key={k.key} value={k.key}>{k.label}</option>)}
            </select>
            <label style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
              <input type="checkbox" checked={gapsOnly} onChange={e => setGapsOnly(e.target.checked)} /> Only products with gaps
            </label>
            <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--muted)', display: 'flex', gap: 12, alignItems: 'center' }}>
              {(['', 'planned', 'live', 'paused'] as const).map(k => (
                <span key={k} style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}>
                  <span style={{ width: 12, height: 12, borderRadius: 3, background: CELL[k].bg, border: `1px solid ${CELL[k].border}` }} />{k || 'not listed'}
                </span>
              ))}
            </span>
          </div>

          {!cols.length && <div style={{ marginBottom: 12 }}><Notice>No stores yet, so there is nowhere to list these. Add them on the <Link href="/dashboard/ecommerce/stores" style={{ color: 'inherit' }}>Stores</Link> tab.</Notice></div>}

          <div className="card" style={{ padding: 0, overflow: 'auto', maxHeight: '70vh' }}>
            <table style={{ borderCollapse: 'separate', borderSpacing: 0, fontSize: 13, width: '100%' }}>
              <thead>
                <tr>
                  <th style={{ position: 'sticky', left: 0, top: 0, zIndex: 3, background: 'var(--card)', textAlign: 'left', padding: '10px 14px', color: 'var(--muted)', fontWeight: 600, fontSize: 12, verticalAlign: 'bottom', borderBottom: '1px solid var(--border)', minWidth: 260 }}>
                    Product <span style={{ fontWeight: 400 }}>· {shown.length}</span>
                  </th>
                  {cols.map(s => (
                    <th key={s.id} style={{ position: 'sticky', top: 0, zIndex: 2, background: 'var(--card)', padding: '10px 4px 8px', verticalAlign: 'bottom', borderBottom: '1px solid var(--border)', width: 34, minWidth: 34 }}>
                      <Link href={`/dashboard/ecommerce/stores/${s.id}?tab=products`} title={`${s.name} (${s.platformName}, ${s.status})`}
                        style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', whiteSpace: 'nowrap', maxHeight: 130, overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 11, fontWeight: 600, color: s.status === 'Live' ? 'var(--text)' : 'var(--muted)', textDecoration: 'none', display: 'inline-block', borderLeft: `3px solid ${s.color}`, paddingLeft: 3 }}>
                        {s.isMain ? '★ ' : ''}{s.name}
                      </Link>
                    </th>
                  ))}
                  <th style={{ position: 'sticky', top: 0, zIndex: 2, background: 'var(--card)', borderBottom: '1px solid var(--border)', width: '100%' }} />
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, limit).map(p => (
                  <tr key={p.id}>
                    <td style={{ position: 'sticky', left: 0, zIndex: 1, background: 'var(--card)', padding: '6px 14px', borderBottom: '1px solid var(--border)', maxWidth: 380 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', paddingLeft: p.parentId ? 18 : 0 }}>
                        <button type="button" onClick={() => setEditing(p)} disabled={!canEdit} title={canEdit ? 'Edit' : undefined}
                          style={{ background: 'none', border: 'none', padding: 0, color: 'var(--text)', cursor: canEdit ? 'pointer' : 'default', textAlign: 'left', fontSize: 13, fontWeight: p.parentId ? 400 : 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {p.parentId ? <span style={{ color: 'var(--muted)' }}>↳ </span> : null}{p.name}
                        </button>
                        {!p.parentId && <span style={{ fontSize: 10, color: 'var(--muted)', border: '1px solid var(--border)', borderRadius: 10, padding: '1px 7px', whiteSpace: 'nowrap' }}>{kindName[p.kind] || p.kind}</span>}
                      </div>
                    </td>
                    {cols.map(s => {
                      const st = listings[`${s.id}:${p.id}`] || '';
                      const c = CELL[st] || CELL[''];
                      return (
                        <td key={s.id} style={{ padding: '6px 4px', textAlign: 'center', borderBottom: '1px solid var(--border)' }}>
                          <button type="button" onClick={() => cycle(s.id, p.id)} disabled={!canEdit} aria-label={`${p.name} on ${s.name}: ${st || 'not listed'}`} title={`${s.name}: ${c.title}`}
                            style={{ width: 22, height: 22, borderRadius: 5, background: c.bg, border: `1px solid ${c.border}`, cursor: canEdit ? 'pointer' : 'default', padding: 0 }} />
                        </td>
                      );
                    })}
                    <td style={{ padding: '6px 14px', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }}>
                      {canEdit && cols.length > 1 && gaps(p) > 0 && (
                        <button type="button" onClick={() => planRow(p)} style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 11, cursor: 'pointer', textDecoration: 'underline' }}>plan everywhere</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {shown.length > limit && (
            <button type="button" className="btn btn-ghost" onClick={() => setLimit(l => l + 300)} style={{ marginTop: 12, fontSize: 12 }}>Show more ({shown.length - limit} left)</button>
          )}
          {!shown.length && <div className="card" style={{ marginTop: 12, color: 'var(--muted)', fontSize: 13 }}>No product matches that filter.</div>}
        </>
      )}

      {adding && <AddProducts kinds={kinds} parents={products.filter(p => !p.parentId)} onClose={() => setAdding(false)} onDone={text => { setAdding(false); setMsg({ tone: 'good', text }); load(); }} />}
      {editing && <EditProduct p={editing} kinds={kinds} onClose={() => setEditing(null)} onDone={text => { setEditing(null); setMsg({ tone: 'good', text }); load(); }} />}
    </div>
  );
}
