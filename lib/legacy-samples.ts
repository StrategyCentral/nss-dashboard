/**
 * The Keywords and Site Structure screens used to start from a made-up starter
 * list (lib/seo-data.ts): first for the one customer the suite was built for,
 * then, until 2026-12-04, copied into every new website as well. No website
 * gets sample rows any more, and this takes out the ones already written.
 *
 * It runs once per website file (flag below) and never guesses:
 *
 *  - Other websites: a row is a starter row when it still carries the starter
 *    keyword and address (keywords) or the starter id, label and address (pages).
 *  - The first account (`strict`): its real data grew out of the same list, so a
 *    row is only a starter row when EVERY field still equals the starter row.
 *    Anything Search Console, the crawler or a person changed is kept.
 *  - A starter page with a kept page anywhere under it is kept.
 *
 * Every row removed is first copied, as JSON, into `removed_samples` in the
 * same database, so it can be put back:
 *
 *   SELECT kind, row_json FROM removed_samples;   -- kind: keyword | page | link
 *
 * lib/seo-data.ts is no longer used to fill anything. It stays only as the
 * reference this file compares against.
 */
import { SEO_KEYWORDS_EXTENDED, SITE_STRUCTURE_NODES } from './seo-data';

// v2: runs once more everywhere, now including the first account and with a backup.
const FLAG = 'legacy_samples_removed_v2';

function hasTable(db: any, name: string): boolean {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
}

const same = (a: any, b: any) => (a ?? null) === (b ?? null);
const sameNum = (a: any, b: any) => (a == null ? null : Number(a)) === (b == null ? null : Number(b));
const emptyList = (v: any) => v == null || v === '' || v === '[]';

export function removeSeededSamples(db: any, opts: { strict?: boolean } = {}): { keywords: number; nodes: number; links: number } {
  const strict = !!opts.strict;
  db.exec(`CREATE TABLE IF NOT EXISTS suite_flags (
    key TEXT PRIMARY KEY,
    value TEXT,
    set_at TEXT DEFAULT (datetime('now'))
  )`);
  if (db.prepare('SELECT 1 FROM suite_flags WHERE key = ?').get(FLAG)) return { keywords: 0, nodes: 0, links: 0 };

  let keywords = 0;
  let nodes = 0;
  let links = 0;
  db.transaction(() => {
    db.exec(`CREATE TABLE IF NOT EXISTS removed_samples (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      row_json TEXT NOT NULL,
      removed_at TEXT DEFAULT (datetime('now'))
    )`);
    const backup = db.prepare('INSERT INTO removed_samples (kind, row_json) VALUES (?, ?)');

    if (hasTable(db, 'seo_keywords')) {
      const rows = db.prepare('SELECT * FROM seo_keywords').all() as any[];
      const del = db.prepare('DELETE FROM seo_keywords WHERE id = ?');
      for (const r of rows) {
        const starter = SEO_KEYWORDS_EXTENDED.some(k =>
          k.keyword === r.keyword && same(k.url, r.url) && sameNum(k.volume, r.volume) && same(k.category, r.category) &&
          (!strict || (sameNum(k.position, r.position) && sameNum(k.prev, r.prev_position) && same(k.trend, r.trend)))
        );
        if (!starter) continue;
        backup.run('keyword', JSON.stringify(r));
        keywords += del.run(r.id).changes;
      }
    }

    if (hasTable(db, 'seo_nodes')) {
      const seed = new Map<string, any>(SITE_STRUCTURE_NODES.map(n => [n.id, n]));
      const rows = db.prepare('SELECT * FROM seo_nodes').all() as any[];
      const isStarter = (r: any) => {
        const s = seed.get(r.id);
        if (!s || s.label !== r.label || !same(s.url, r.url)) return false;
        if (!strict) return true;
        return same(s.type, r.type) && same(s.status, r.status) &&
          sameNum(s.position, r.position) && sameNum(s.traffic, r.traffic) && sameNum(s.clicks, r.clicks) &&
          same(s.silo, r.silo) && same(s.parent, r.parent) && Number(r.working_on || 0) === (s.workingOn ? 1 : 0) &&
          emptyList(r.keywords) && emptyList(r.issues);
      };
      // Keep everything that is not an untouched starter page, and every page above one that is kept.
      const keep = new Set<string>(rows.filter(r => !isStarter(r)).map(r => r.id));
      const byId = new Map<string, any>(rows.map(r => [r.id, r]));
      let grew = true;
      while (grew) {
        grew = false;
        for (const id of Array.from(keep)) {
          const parent = byId.get(id)?.parent;
          if (parent && byId.has(parent) && !keep.has(parent)) { keep.add(parent); grew = true; }
        }
      }
      const gone = rows.filter(r => !keep.has(r.id));
      const delNode = db.prepare('DELETE FROM seo_nodes WHERE id = ?');
      const withLinks = hasTable(db, 'seo_links');
      const linkRows = withLinks ? db.prepare('SELECT * FROM seo_links WHERE from_node = ? OR to_node = ?') : null;
      const delLink = withLinks ? db.prepare('DELETE FROM seo_links WHERE id = ?') : null;
      for (const r of gone) {
        for (const l of ((linkRows?.all(r.id, r.id) as any[]) || [])) {
          backup.run('link', JSON.stringify(l));
          links += delLink!.run(l.id).changes;
        }
        backup.run('page', JSON.stringify(r));
        nodes += delNode.run(r.id).changes;
      }
    }

    db.prepare('INSERT OR REPLACE INTO suite_flags (key, value) VALUES (?, ?)').run(FLAG, `keywords:${keywords} nodes:${nodes} links:${links}`);
  })();

  if (keywords || nodes) {
    console.log(`[samples] removed ${keywords} starter keywords, ${nodes} starter pages and ${links} links${strict ? ' from the first account (untouched rows only)' : ''}; copies are in removed_samples`);
  }
  return { keywords, nodes, links };
}
