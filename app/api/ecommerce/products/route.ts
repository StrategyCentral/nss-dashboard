import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { addProducts, listListings, listProducts, listStores, planListings, removeProduct, setListing, storeCatalogue, updateProduct } from '@/lib/stores';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({
    products: listProducts().map(p => ({ id: p.id, parentId: p.parent_id, name: p.name, sku: p.sku, kind: p.kind, price: p.price, source: p.source, notes: p.notes })),
    stores: listStores().map(s => ({ id: s.id, name: s.name, platformName: s.platformName, status: s.status, color: s.color, isMain: s.isMain, connection: s.connection })),
    listings: listListings(),
    kinds: storeCatalogue().kinds,
    canEdit: session.role === 'admin',
  });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (session.role !== 'admin') return NextResponse.json({ error: 'Only an admin can change products.' }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  let out: { error?: string } & Record<string, unknown>;
  switch (b.action) {
    case 'add': out = addProducts(b); break;
    case 'update': out = updateProduct(Number(b.id), b); break;
    case 'remove': out = removeProduct(Number(b.id)) ? { ok: true } : { error: 'No such product.' }; break;
    case 'setListing': out = setListing(b); break;
    case 'plan': out = planListings(b); break;
    default: out = { error: 'Unknown action.' };
  }
  return NextResponse.json(out, { status: out.error ? 400 : 200 });
}
