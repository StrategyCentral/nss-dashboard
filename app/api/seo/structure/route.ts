import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { SITE_STRUCTURE_NODES, SITE_LINKS } from '@/lib/seo-data';
import { hasLegacySamples } from '@/lib/account';

function initStructureTable(db: any) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS seo_nodes (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      url TEXT DEFAULT '',
      type TEXT DEFAULT 'page',
      status TEXT DEFAULT 'planned',
      position INTEGER,
      traffic INTEGER DEFAULT 0,
      clicks INTEGER DEFAULT 0,
      silo TEXT,
      parent TEXT,
      working_on INTEGER DEFAULT 0,
      keywords TEXT DEFAULT '[]',
      issues TEXT DEFAULT '[]',
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS seo_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_node TEXT NOT NULL,
      to_node TEXT NOT NULL,
      type TEXT DEFAULT 'internal'
    );
  `);
  // The starter structure belongs to the first customer. Every other website starts with no pages.
  if (!hasLegacySamples()) return;
  const count = (db.prepare('SELECT COUNT(*) as c FROM seo_nodes').get() as any).c;
  if (count === 0) {
    const insertNode = db.prepare('INSERT OR IGNORE INTO seo_nodes (id,label,url,type,status,position,traffic,clicks,silo,parent,working_on) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
    for (const n of SITE_STRUCTURE_NODES) {
      insertNode.run(n.id, n.label, n.url, n.type, n.status, n.position, n.traffic, n.clicks, n.silo, n.parent, n.workingOn ? 1 : 0);
    }
    const insertLink = db.prepare('INSERT INTO seo_links (from_node,to_node,type) VALUES (?,?,?)');
    for (const l of SITE_LINKS) {
      insertLink.run(l.from, l.to, l.type);
    }
  }
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const db = getDb();
    initStructureTable(db);
    const nodes = db.prepare('SELECT * FROM seo_nodes').all() as any[];
    const links = db.prepare('SELECT * FROM seo_links').all();

    // Merge keyword ranking data into nodes by URL match
    let kwMerged = 0;
    try {
      // Ensure keywords table exists
      db.exec(`CREATE TABLE IF NOT EXISTS seo_keywords (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        keyword TEXT NOT NULL, position INTEGER, prev_position INTEGER,
        volume INTEGER DEFAULT 0, url TEXT DEFAULT '',
        category TEXT DEFAULT 'Uncategorized', trend TEXT DEFAULT 'flat',
        created_at TEXT DEFAULT (datetime('now'))
      )`);

      const kwByUrl = db.prepare(`
        SELECT url, 
               MIN(position) as best_position, 
               SUM(volume) as total_volume,
               COUNT(*) as keyword_count
        FROM seo_keywords 
        WHERE url IS NOT NULL AND url != '' AND position IS NOT NULL
        GROUP BY url
      `).all() as any[];
      
      // Build lookup maps: exact URL, and by slug (last path segment)
      const urlMap = new Map(kwByUrl.map((r: any) => [r.url, r]));
      const slugMap = new Map<string, any>();
      for (const r of kwByUrl) {
        const slug = r.url.replace(/\/+$/, '').split('/').pop() || '';
        if (slug && !slugMap.has(slug)) slugMap.set(slug, r);
      }
      
      for (const node of nodes) {
        if (!node.url) continue;
        // Try exact match first
        let match = urlMap.get(node.url);
        // Try without trailing slash variations
        if (!match) match = urlMap.get(node.url.replace(/\/+$/, '') + '/');
        if (!match) match = urlMap.get(node.url.replace(/\/+$/, ''));
        // Try slug match (e.g. node /beauty/waxing/ matches keyword /waxing/)
        if (!match) {
          const nodeSlug = node.url.replace(/\/+$/, '').split('/').pop() || '';
          if (nodeSlug) match = slugMap.get(nodeSlug);
        }
        if (match) {
          if (!node.position || node.position === 0) node.position = match.best_position;
          if (!node.traffic || node.traffic === 0) node.traffic = match.total_volume;
          kwMerged++;
        }
      }
    } catch (e: any) { console.error('Keyword merge error:', e.message); }

    return NextResponse.json({ nodes, links, kwMerged });
  } catch {
    return NextResponse.json(hasLegacySamples() ? { nodes: SITE_STRUCTURE_NODES, links: SITE_LINKS } : { nodes: [], links: [] });
  }
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const body = await req.json();
  const { action } = body;
  try {
    const db = getDb();
    initStructureTable(db);

    if (action === 'add_node') {
      const { id, label, url, type, silo, parent } = body;
      const nodeId = id || `node-${Date.now()}`;
      db.prepare('INSERT OR REPLACE INTO seo_nodes (id,label,url,type,status,silo,parent) VALUES (?,?,?,?,?,?,?)').run(nodeId, label, url || '', type || 'page', 'planned', silo || null, parent || null);
      if (parent) db.prepare('INSERT INTO seo_links (from_node,to_node,type) VALUES (?,?,?)').run(parent, nodeId, 'internal');
      return NextResponse.json({ ok: true, id: nodeId });
    }

    if (action === 'update_node') {
      const { id, ...updates } = body;
      const fields = Object.entries(updates).filter(([k]) => k !== 'action').map(([k]) => `${k} = ?`).join(', ');
      const values = Object.entries(updates).filter(([k]) => k !== 'action').map(([, v]) => v);
      db.prepare(`UPDATE seo_nodes SET ${fields} WHERE id = ?`).run(...values, id);
      return NextResponse.json({ ok: true });
    }

    if (action === 'toggle_working') {
      const { id } = body;
      db.prepare('UPDATE seo_nodes SET working_on = 1 - working_on WHERE id = ?').run(id);
      return NextResponse.json({ ok: true });
    }

    if (action === 'delete_node') {
      const { id } = body;
      db.prepare('DELETE FROM seo_nodes WHERE id = ?').run(id);
      db.prepare('DELETE FROM seo_links WHERE from_node = ? OR to_node = ?').run(id, id);
      return NextResponse.json({ ok: true });
    }

    if (action === 'rename_node') {
      const { oldId, newId } = body;
      if (!oldId || !newId) return NextResponse.json({ error: 'oldId and newId required' }, { status: 400 });
      db.prepare('UPDATE seo_nodes SET id = ? WHERE id = ?').run(newId, oldId);
      db.prepare('UPDATE seo_nodes SET parent = ? WHERE parent = ?').run(newId, oldId);
      db.prepare('UPDATE seo_links SET from_node = ? WHERE from_node = ?').run(newId, oldId);
      db.prepare('UPDATE seo_links SET to_node = ? WHERE to_node = ?').run(newId, oldId);
      return NextResponse.json({ ok: true });
    }

    if (action === 'reparent_bulk') {
      const { oldParent, newParent } = body;
      if (!oldParent || !newParent) return NextResponse.json({ error: 'oldParent and newParent required' }, { status: 400 });
      const result = db.prepare('UPDATE seo_nodes SET parent = ? WHERE parent = ?').run(newParent, oldParent);
      return NextResponse.json({ ok: true, updated: result.changes });
    }

    if (action === 'bulk_import') {
      const { nodes: importNodes, clearExisting } = body;
      if (!Array.isArray(importNodes) || importNodes.length === 0) {
        return NextResponse.json({ error: 'No nodes provided' }, { status: 400 });
      }

      if (clearExisting) {
        db.prepare('DELETE FROM seo_nodes').run();
        db.prepare('DELETE FROM seo_links').run();
      }

      // Build lookup sets of existing IDs and URLs to avoid overwrites
      const existingIds = new Set(
        (db.prepare('SELECT id FROM seo_nodes').all() as any[]).map(r => r.id)
      );
      const existingUrls = new Set(
        (db.prepare("SELECT url FROM seo_nodes WHERE url != '' AND url IS NOT NULL").all() as any[]).map(r => r.url)
      );

      const insertNode = db.prepare('INSERT INTO seo_nodes (id,label,url,type,status,position,traffic,clicks,silo,parent,working_on) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
      const insertLink = db.prepare('INSERT INTO seo_links (from_node,to_node,type) VALUES (?,?,?)');
      let imported = 0;
      let skipped = 0;
      const skippedItems: string[] = [];

      const insertMany = db.transaction(() => {
        for (const n of importNodes) {
          let nodeId = n.id || `node-${Date.now()}-${imported}-${skipped}`;
          const url = n.url || '';

          // Skip if ID already exists
          if (existingIds.has(nodeId)) {
            skipped++;
            skippedItems.push(`${n.label} (id: ${nodeId})`);
            continue;
          }

          // Skip if URL already exists (non-empty URLs only)
          if (url && existingUrls.has(url)) {
            skipped++;
            skippedItems.push(`${n.label} (url: ${url})`);
            continue;
          }

          insertNode.run(
            nodeId,
            n.label || 'Untitled',
            url,
            n.type || 'page',
            n.status || 'planned',
            n.position ? parseInt(n.position) : null,
            n.traffic ? parseInt(n.traffic) : 0,
            n.clicks ? parseInt(n.clicks) : 0,
            n.silo || null,
            n.parent || null,
            n.working_on ? 1 : 0
          );
          if (n.parent) {
            insertLink.run(n.parent, nodeId, 'internal');
          }
          existingIds.add(nodeId);
          if (url) existingUrls.add(url);
          imported++;
        }
      });
      insertMany();

      return NextResponse.json({ ok: true, imported, skipped, skippedItems: skippedItems.slice(0, 20) });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
