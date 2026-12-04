import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { addStores, connectedStoreOffer, listStores, removeStore, storeCatalogue, updateStore, useConnectedStore } from '@/lib/stores';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({
    stores: listStores(),
    catalogue: storeCatalogue(),
    offer: connectedStoreOffer(),
    canEdit: session.role === 'admin',
  });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (session.role !== 'admin') return NextResponse.json({ error: 'Only an admin can change stores.' }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  let out: { error?: string } & Record<string, unknown>;
  switch (b.action) {
    case 'add': out = addStores(b); break;
    case 'useConnected': out = await useConnectedStore(); break;
    case 'update': out = updateStore(Number(b.id), b); break;
    case 'remove': out = removeStore(Number(b.id)) ? { ok: true } : { error: 'No such store.' }; break;
    default: out = { error: 'Unknown action.' };
  }
  return NextResponse.json(out, { status: out.error ? 400 : 200 });
}
