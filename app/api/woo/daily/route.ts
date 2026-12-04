import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { storeCreds } from '@/lib/account';
import { storeConnected, salesByDay } from '@/lib/store-sales';

export const dynamic = 'force-dynamic';

/**
 * Store sales per day for a date range, from the WooCommerce sales report, so
 * every order in the range is counted however busy the store is.
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const url = new URL(req.url);
  const today = new Date().toISOString().slice(0, 10);
  const day = (v: string | null, fallback: string) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : fallback);
  const after = day(url.searchParams.get('after'), `${today.slice(0, 7)}-01`);
  const before = day(url.searchParams.get('before'), today);

  const creds = storeCreds();
  // No store on this website yet is a normal state, not a failure.
  if (!storeConnected(creds)) return NextResponse.json({ daily: [], totalRevenue: 0, totalOrders: 0, notConnected: true });

  try {
    // Days with no sales are left out, as before.
    const daily = (await salesByDay(after, before, creds)).filter(d => d.orders > 0 || d.revenue !== 0);
    const totalRevenue = daily.reduce((s, d) => s + d.revenue, 0);
    const totalOrders = daily.reduce((s, d) => s + d.orders, 0);
    return NextResponse.json({ daily, totalRevenue: parseFloat(totalRevenue.toFixed(2)), totalOrders, dateRange: { after, before } });
  } catch (err: any) {
    console.error('WooCommerce daily:', err.message);
    return NextResponse.json({ error: err.message, daily: [] }, { status: 500 });
  }
}
