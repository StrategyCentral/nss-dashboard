import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { cleanDays, overview } from '@/lib/stores';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const q = new URL(req.url).searchParams;
  const data = await overview(cleanDays(q.get('days')), String(q.get('currency') || '').toUpperCase());
  return NextResponse.json({ ...data, canEdit: session.role === 'admin' });
}
