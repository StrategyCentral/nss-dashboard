import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { storeCreds } from '@/lib/account';
import { storeConnected, salesByMonth, channelMonth, ymOf, addMonths } from '@/lib/store-sales';
import { CHANNEL_STYLE } from '@/lib/attribution';

export const dynamic = 'force-dynamic';

/**
 * Store revenue this month and last, and which channel this month's orders
 * came from. Whole-store figures: the store does not record which page an
 * order came from, so nothing here is broken down by page, and nothing is
 * estimated. No store connected means source 'empty'.
 */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const creds = storeCreds();
  if (!storeConnected(creds)) return NextResponse.json({ source: 'empty', data: null });

  const ym = ymOf(new Date());
  const prev = addMonths(ym, -1);
  try {
    const sales = await salesByMonth(prev, ym, creds);
    const cm = await channelMonth(ym, 8000).catch(() => null);
    const thisMonth = sales[ym];
    return NextResponse.json({
      source: 'live',
      data: {
        thisMonth: Math.round(thisMonth.sales),
        lastMonth: Math.round(sales[prev].sales),
        orders: thisMonth.orders,
        avgOrderValue: thisMonth.orders > 0 ? Math.round(thisMonth.sales / thisMonth.orders) : null,
        // Null while the first pass over this month's orders is still running.
        channels: cm ? cm.channels.map(c => ({
          name: c.channel,
          color: CHANNEL_STYLE[c.channel]?.color || '#888',
          icon: CHANNEL_STYLE[c.channel]?.icon || '🌐',
          value: Math.round(c.revenue),
        })) : null,
      },
    });
  } catch (err: any) {
    console.error('WooCommerce revenue:', err.message);
    return NextResponse.json({ source: 'empty', data: null, error: err.message });
  }
}
