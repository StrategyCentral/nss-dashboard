// Project assets: every address a website's business lives at (the site, its
// social profiles, Google Business Profile, review sites, blog, shop, parasite
// pages, anything else), what the suite read from each, and where that went.
//
//   GET    /api/assets                         the assets, the suggestions, the data map
//   POST   /api/assets   admin
//          { action: 'add', items: [{ url, kind?, label? }] }   add addresses (not scanned yet)
//          { action: 'scan', id, backlinks? }                   read one asset and route what it says
//          { action: 'update', id, kind?, label? }
//          { action: 'accept', id }                             a suggestion becomes an asset
//          { action: 'dismiss', id }                            a suggestion is not offered again
//   DELETE /api/assets?id=7   admin
//
// A scan is one request per asset on purpose: the page shows each one finish,
// and a closed tab leaves the rest "pending" to be picked up next time.
// backlinks:true may cost about US$0.10 per owned domain (DataForSEO); a copy
// under 7 days old is always reused for free.

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { currentAccountId } from '@/lib/db';
import { getAccount } from '@/lib/account';
import { isDataForSeoConfigured } from '@/lib/dataforseo';
import { rateLimit } from '@/lib/rate-limit';
import { hostOf } from '@/lib/assets/kinds';
import { DATA_ROUTES } from '@/lib/assets/routes';
import { scanAsset } from '@/lib/assets/scan';
import { applyRoutes } from '@/lib/assets/apply';
import {
  MAX_ASSETS, addAssets, deleteAsset, failScan, getAsset, listAssets, markScanning,
  releaseStuckScans, saveScan, setState, updateAsset,
} from '@/lib/assets/store';

const MAX_ITEMS_PER_ADD = 100;
const SCANS_PER_MINUTE = 60;

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    releaseStuckScans();
    const account = getAccount();
    return NextResponse.json({
      account: { id: account.id, name: account.name, domain: account.domain },
      canEdit: session.role === 'admin',
      backlinksAvailable: isDataForSeoConfigured(),
      maxAssets: MAX_ASSETS,
      assets: listAssets(),
      routes: DATA_ROUTES,
    });
  } catch (e: any) {
    console.error('[assets]', e);
    return NextResponse.json({ error: 'Could not load the project assets.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
  deleteAsset(id);
  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Send JSON: { "action": "add", "items": [{ "url": "…" }] }' }, { status: 400 });
  const account = getAccount();

  try {
    if (body.action === 'add') {
      const items = Array.isArray(body.items) ? body.items.slice(0, MAX_ITEMS_PER_ADD) : [];
      if (!items.length) return NextResponse.json({ error: 'Add at least one address.' }, { status: 400 });
      const result = addAssets(items, account.domain, session.email);
      return NextResponse.json({ ok: true, ...result });
    }

    const id = Number(body.id);
    const asset = id ? getAsset(id) : null;
    if (!asset) return NextResponse.json({ error: 'That asset no longer exists.' }, { status: 404 });

    if (body.action === 'update') {
      updateAsset(id, { kind: body.kind, label: body.label });
      return NextResponse.json({ ok: true, asset: getAsset(id) });
    }
    if (body.action === 'accept') {
      setState(id, 'active');
      return NextResponse.json({ ok: true, asset: getAsset(id) });
    }
    if (body.action === 'dismiss') {
      setState(id, 'dismissed');
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'scan') {
      if (asset.state !== 'active') return NextResponse.json({ error: 'Accept the suggestion before scanning it.' }, { status: 400 });
      if (!rateLimit(`asset-scan:${currentAccountId()}`, SCANS_PER_MINUTE, 60_000)) {
        return NextResponse.json({ error: 'Too many scans at once. Wait a minute and try again.' }, { status: 429 });
      }
      // A brand-new project has no domain until its first website is scanned.
      const siteDomain = account.domain || (asset.kind === 'website' ? hostOf(asset.url) : '');
      markScanning(id);
      try {
        const facts = await scanAsset(asset, siteDomain);
        const routed = await applyRoutes(asset, facts, { siteDomain, pullBacklinks: body.backlinks === true, createdBy: session.email });
        saveScan(id, facts, routed);
      } catch (e: any) {
        console.error('[assets scan]', e);
        failScan(id, 'The scan failed. Try again.');
      }
      return NextResponse.json({ ok: true, asset: getAsset(id), assets: listAssets() });
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (e: any) {
    console.error('[assets]', e);
    return NextResponse.json({ error: 'That did not work. Try again.' }, { status: 500 });
  }
}
