/**
 * Until 2026-12-04 the Keywords and Site Structure screens copied the first
 * customer's starter list (lib/seo-data.ts) into every new website the first
 * time someone opened them. A new website now starts empty, and this removes
 * the copies already made.
 *
 * It runs once per website file, never on the first customer's file, and only
 * removes rows that are still the starter rows. Anything a person added stays,
 * and so does a starter page that a person hung their own pages under.
 */
import { SEO_KEYWORDS_EXTENDED, SITE_STRUCTURE_NODES } from './seo-data';

const FLAG = 'legacy_samples_removed';

function hasTable(db: any, name: string): boolean {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
}

export function removeSeededSamples(db: any): { keywords: number; nodes: number } {
  db.exec(`CREATE TABLE IF NOT EXISTS suite_flags (
    key TEXT PRIMARY KEY,
    value TEXT,
    set_at TEXT DEFAULT (datetime('now'))
  )`);
  if (db.prepare('SELECT 1 FROM suite_flags WHERE key = ?').get(FLAG)) return { keywords: 0, nodes: 0 };

  let keywords = 0;
  let nodes = 0;
  db.transaction(() => {
    if (hasTable(db, 'seo_keywords')) {
      const del = db.prepare('DELETE FROM seo_keywords WHERE keyword = ? AND url = ? AND volume = ? AND category = ?');
      for (const k of SEO_KEYWORDS_EXTENDED) keywords += del.run(k.keyword, k.url, k.volume, k.category).changes;
    }

    if (hasTable(db, 'seo_nodes')) {
      const seed = new Map(SITE_STRUCTURE_NODES.map(n => [n.id, n]));
      const rows = db.prepare('SELECT id, label, url, parent FROM seo_nodes').all() as any[];
      const isStarter = (r: any) => {
        const s = seed.get(r.id);
        return !!s && s.label === r.label && s.url === r.url;
      };
      // Keep everything a person made, and every starter page above it.
      const keep = new Set<string>(rows.filter(r => !isStarter(r)).map(r => r.id));
      const byId = new Map(rows.map(r => [r.id, r]));
      let grew = true;
      while (grew) {
        grew = false;
        for (const id of Array.from(keep)) {
          const parent = byId.get(id)?.parent;
          if (parent && byId.has(parent) && !keep.has(parent)) { keep.add(parent); grew = true; }
        }
      }
      const gone = rows.filter(r => !keep.has(r.id)).map(r => r.id);
      const delNode = db.prepare('DELETE FROM seo_nodes WHERE id = ?');
      const delLinks = hasTable(db, 'seo_links') ? db.prepare('DELETE FROM seo_links WHERE from_node = ? OR to_node = ?') : null;
      for (const id of gone) {
        nodes += delNode.run(id).changes;
        delLinks?.run(id, id);
      }
    }

    db.prepare('INSERT OR REPLACE INTO suite_flags (key, value) VALUES (?, ?)').run(FLAG, `keywords:${keywords} nodes:${nodes}`);
  })();

  if (keywords || nodes) console.log(`[samples] removed ${keywords} starter keywords and ${nodes} starter pages from a website that is not the first customer`);
  return { keywords, nodes };
}
