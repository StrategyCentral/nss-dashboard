import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { SEO_DEMO } from '@/lib/demo-data';
import { hasLegacySamples } from '@/lib/account';

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  // TODO: pull from Google Search Console OAuth token when connected
  // Nothing computes this yet. Only the first customer keeps the sample numbers.
  if (!hasLegacySamples()) return NextResponse.json({ data: null, source: 'empty' });
  return NextResponse.json({ data: SEO_DEMO, source: 'demo' });
}
