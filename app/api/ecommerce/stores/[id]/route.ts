import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import {
  addSale, cleanDays, clearSales, importSales, listProducts, planListings, pullProducts, removeSale, removeStore,
  saveConnection, setListing, storeCatalogue, storeDetail, syncStore, updateStore,
} from '@/lib/stores';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const detail = await storeDetail(Number(params.id), cleanDays(new URL(req.url).searchParams.get('days')));
  if (!detail) return NextResponse.json({ error: 'No such store.' }, { status: 404 });
  return NextResponse.json({
    ...detail,
    products: listProducts().map(p => ({ id: p.id, parentId: p.parent_id, name: p.name, sku: p.sku, price: p.price })),
    catalogue: storeCatalogue(),
    canEdit: session.role === 'admin',
  });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (session.role !== 'admin') return NextResponse.json({ error: 'Only an admin can change stores.' }, { status: 403 });
  const id = Number(params.id);
  const b = await req.json().catch(() => ({}));
  let out: { error?: string } & Record<string, unknown>;
  switch (b.action) {
    case 'update': out = updateStore(id, b); break;
    case 'remove': out = removeStore(id) ? { ok: true } : { error: 'No such store.' }; break;
    case 'connect': out = await saveConnection(id, b); break;
    case 'sync': out = await syncStore(id); break;
    case 'addSale': out = addSale(id, b); break;
    case 'removeSale': out = removeSale(id, Number(b.saleId)) ? { ok: true } : { error: 'No such sale.' }; break;
    case 'importSales': out = importSales(id, b); break;
    case 'clearSales': out = { removed: clearSales(id, String(b.source || '')) }; break;
    case 'setListing': out = setListing({ ...b, storeId: id }); break;
    case 'planAll': out = planListings({ storeId: id }); break;
    case 'pullProducts': out = await pullProducts(id); break;
    default: out = { error: 'Unknown action.' };
  }
  return NextResponse.json(out, { status: out.error ? 400 : 200 });
}
