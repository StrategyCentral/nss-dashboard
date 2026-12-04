'use client';
import { useMemo, useState } from 'react';
import { Modal, Notice, eyebrow, post } from '../_ui';

export type Catalogue = {
  groups: { id: string; label: string; hint: string; color: string }[];
  platforms: { key: string; name: string; group: string; connect: string }[];
  statuses: string[];
  currencies: string[];
  kinds: { key: string; label: string; short: string }[];
};

/**
 * Pick places to sell. `main` picks one store and makes it the main store;
 * otherwise pick as many as you like and they are all added in one go.
 */
export function StorePicker({ catalogue, have, main, onClose, onAdded }: {
  catalogue: Catalogue;
  /** Platform keys this website already has a store on. */
  have: Set<string>;
  main: boolean;
  onClose: () => void;
  onAdded: (ids: number[]) => void;
}) {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [customName, setCustomName] = useState('');
  const [customGroup, setCustomGroup] = useState('own');
  const [status, setStatus] = useState(main ? 'Live' : 'Planned');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const needle = q.trim().toLowerCase();
  const groups = useMemo(() => catalogue.groups
    .map(g => ({ ...g, platforms: catalogue.platforms.filter(p => p.group === g.id && (!needle || p.name.toLowerCase().includes(needle) || g.label.toLowerCase().includes(needle))) }))
    .filter(g => g.platforms.length), [catalogue, needle]);

  const toggle = (key: string) => setPicked(p => main ? (p[0] === key ? [] : [key]) : p.includes(key) ? p.filter(k => k !== key) : [...p, key]);
  const total = picked.length + (customName.trim() ? 1 : 0);

  async function add() {
    setBusy(true); setError('');
    const out = await post('/api/ecommerce/stores', { action: 'add', platforms: picked, customName: main && picked.length ? '' : customName, customGroup, status, main });
    setBusy(false);
    if (out.error) { setError(out.error); return; }
    onAdded(out.ids || []);
  }

  return (
    <Modal title={main ? 'Choose the main store' : 'Add stores'} onClose={onClose} width={860}>
      <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 14px', lineHeight: 1.5 }}>
        {main
          ? 'The main store is the one this website sends buyers to first. Pick the platform it runs on.'
          : `Tick every place you sell, or want to sell. ${catalogue.platforms.length} places to choose from, and you can add your own at the bottom.`}
      </p>
      <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search: amazon, gumroad, print on demand…" aria-label="Search places to sell" className="form-input" style={{ marginBottom: 14 }} />

      <div style={{ maxHeight: '46vh', overflowY: 'auto', paddingRight: 6, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {groups.map(g => (
          <section key={g.id}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap', marginBottom: 8 }}>
              <span style={{ ...eyebrow, color: g.color, fontSize: 12 }}>{g.label}</span>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>{g.hint}</span>
              {!main && !needle && (
                <button type="button" onClick={() => setPicked(p => Array.from(new Set([...p, ...g.platforms.filter(x => !have.has(x.key)).map(x => x.key)])))}
                  style={{ marginLeft: 'auto', background: 'none', border: 'none', color: 'var(--muted)', fontSize: 11, cursor: 'pointer', textDecoration: 'underline' }}>
                  tick all
                </button>
              )}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {g.platforms.map(p => {
                const on = picked.includes(p.key);
                return (
                  <button key={p.key} type="button" onClick={() => toggle(p.key)} aria-pressed={on}
                    title={have.has(p.key) ? 'You already have a store here. Tick to add another.' : undefined}
                    style={{ padding: '6px 11px', borderRadius: 18, fontSize: 12, cursor: 'pointer', border: `1px solid ${on ? g.color : 'var(--border)'}`, background: on ? `${g.color}26` : 'rgba(255,255,255,0.03)', color: on ? 'var(--text)' : have.has(p.key) ? 'var(--muted)' : 'var(--text)', fontWeight: on ? 700 : 400 }}>
                    {on ? '✓ ' : ''}{p.name}{have.has(p.key) ? ' · added' : ''}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        {!groups.length && <div style={{ fontSize: 13, color: 'var(--muted)' }}>Nothing matches “{q}”. Add it as your own below.</div>}
      </div>

      <div style={{ borderTop: '1px solid var(--border)', marginTop: 16, paddingTop: 14 }}>
        <div style={{ ...eyebrow, marginBottom: 8 }}>+ Add your own</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input value={customName} onChange={e => setCustomName(e.target.value)} placeholder="Name of the store or platform" aria-label="Your own store name" className="form-input" style={{ flex: '1 1 240px' }} disabled={main && picked.length > 0} />
          <select value={customGroup} onChange={e => setCustomGroup(e.target.value)} aria-label="Type of store" className="form-input" style={{ flex: '0 1 240px', width: 'auto' }}>
            {catalogue.groups.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
          </select>
        </div>
      </div>

      {error && <div style={{ marginTop: 12 }}><Notice tone="bad">{error}</Notice></div>}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 16 }}>
        <label style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', gap: 8, alignItems: 'center' }}>
          Add as
          <select value={status} onChange={e => setStatus(e.target.value)} className="form-input" style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }}>
            <option value="Planned">Planned (not open yet)</option>
            <option value="Setting up">Setting up</option>
            <option value="Live">Live (already selling)</option>
          </select>
        </label>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={onClose} className="btn btn-ghost">Cancel</button>
          <button type="button" onClick={add} disabled={busy || !total} className="btn btn-pink" style={{ opacity: busy || !total ? 0.5 : 1 }}>
            {busy ? 'Adding…' : main ? 'Make it the main store' : total ? `Add ${total} store${total === 1 ? '' : 's'}` : 'Pick a store'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
