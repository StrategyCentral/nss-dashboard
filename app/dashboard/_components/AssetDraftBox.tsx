'use client';
import { useMemo } from 'react';
import { ASSET_KINDS, KIND_INFO, classifyUrl, platformName, splitUrls, type AssetKind } from '@/lib/assets/kinds';

/**
 * The box where addresses are typed or pasted, used by Add website and by
 * Settings -> Project Assets. Each line is labelled as it is typed (Social
 * profile, Google Business, Trust / reviews, Blog, Shop, Parasite page, Other)
 * and the label can be changed before anything is saved.
 */
export type AssetDrafts = { text: string; kinds: Record<string, AssetKind> };
export const EMPTY_DRAFTS: AssetDrafts = { text: '', kinds: {} };

export type DraftItem = { url: string; host: string; kind: AssetKind; platform: string; handle: string };

/** What the box currently holds, de-duplicated, plus the lines that are not addresses. */
export function readDrafts(drafts: AssetDrafts, siteDomain: string): { items: DraftItem[]; invalid: string[] } {
  const items: DraftItem[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const line of drafts.text.split(/\r?\n/)) {
    const words = splitUrls(line);
    const found = words.map(w => classifyUrl(w, siteDomain));
    // A line with no address in it at all is one mistake, not one per word.
    if (words.length && found.every(c => !c)) { invalid.push(line.trim().slice(0, 80)); continue; }
    found.forEach((c, i) => {
      if (!c) { invalid.push(words[i].slice(0, 80)); return; }
      if (seen.has(c.url)) return;
      seen.add(c.url);
      items.push({ ...c, kind: drafts.kinds[c.url] || c.kind });
    });
  }
  return { items, invalid };
}

export function KindBadge({ kind }: { kind: AssetKind }) {
  const info = KIND_INFO[kind];
  return (
    <span className="badge" style={{ background: `${info.color}22`, color: info.color, border: `1px solid ${info.color}55`, whiteSpace: 'nowrap' }}>
      {info.label}
    </span>
  );
}

export function KindSelect({ value, onChange, disabled }: { value: AssetKind; onChange: (k: AssetKind) => void; disabled?: boolean }) {
  return (
    <select aria-label="What kind of asset this is" className="form-input" value={value} disabled={disabled} onChange={e => onChange(e.target.value as AssetKind)}
      style={{ width: 'auto', padding: '5px 8px', fontSize: 12 }}>
      {ASSET_KINDS.map(k => <option key={k} value={k}>{KIND_INFO[k].label}</option>)}
    </select>
  );
}

export function AssetDraftBox({ drafts, onChange, siteDomain, rows = 5, autoFocus }: {
  drafts: AssetDrafts;
  onChange: (next: AssetDrafts) => void;
  siteDomain: string;
  rows?: number;
  autoFocus?: boolean;
}) {
  const { items, invalid } = useMemo(() => readDrafts(drafts, siteDomain), [drafts, siteDomain]);
  return (
    <div>
      <textarea className="form-input" rows={rows} autoFocus={autoFocus} value={drafts.text} spellCheck={false}
        onChange={e => onChange({ ...drafts, text: e.target.value })}
        placeholder={'One address per line, for example:\nfacebook.com/yourbusiness\ninstagram.com/yourbusiness\ng.page/yourbusiness\ntrustpilot.com/review/yourbusiness.com\nyourbusiness.com/blog\nshop.yourbusiness.com'}
        style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12, lineHeight: 1.6, resize: 'vertical' }} />
      {items.length > 0 && (
        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
          {items.map(item => (
            <div key={item.url} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12 }}>
              <KindSelect value={item.kind} onChange={kind => onChange({ ...drafts, kinds: { ...drafts.kinds, [item.url]: kind } })} />
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item.url}>
                {item.url.replace(/^https?:\/\//, '')}
              </span>
              {platformName(item.platform) && <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap', flexShrink: 0 }}>{platformName(item.platform)}</span>}
            </div>
          ))}
        </div>
      )}
      {invalid.length > 0 && (
        <div style={{ marginTop: 8, fontSize: 11, color: '#ff6b6b' }}>
          Not a web address, will be skipped: {invalid.slice(0, 5).join(', ')}{invalid.length > 5 ? ` and ${invalid.length - 5} more` : ''}
        </div>
      )}
    </div>
  );
}
