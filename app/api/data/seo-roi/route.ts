import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { storeCreds } from '@/lib/account';
import { storeConnected, channelMonths, ymOf, addMonths, monthsBetween, monthLabel } from '@/lib/store-sales';
import { seoCosts } from '@/lib/ad-spend';

export const dynamic = 'force-dynamic';

/**
 * SEO cost against organic revenue, month by month, from real sources only:
 * the cost entered under Admin, and the revenue of orders the store's own
 * order attribution puts down to organic search. A month still being read
 * comes back as pending; a month with no cost entered has a null cost.
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const q = new URL(req.url).searchParams;
  const count = Math.min(Math.max(parseInt(q.get('months') || '7', 10) || 7, 1), 12);
  const waitParam = Number(q.get('wait'));
  const waitMs = Number.isFinite(waitParam) && q.get('wait') != null ? Math.min(Math.max(waitParam, 0), 25) * 1000 : 20000;

  const to = ymOf(new Date());
  const from = addMonths(to, -(count - 1));
  const months = monthsBetween(from, to);

  const costs = seoCosts(from, to);
  const connected = storeConnected(storeCreds());
  if (!connected && !costs.source) return NextResponse.json({ data: null, source: 'empty' });

  let organic: Record<string, { revenue: number; orders: number } | null> = {};
  let storeError: string | undefined;
  if (connected) {
    try {
      const got = await channelMonths(months, waitMs);
      for (const ym of months) {
        const cm = got[ym];
        if (!cm) { organic[ym] = null; continue; }
        const row = cm.channels.find(c => c.channel === 'SEO / Organic');
        organic[ym] = { revenue: row?.revenue || 0, orders: row?.orders || 0 };
      }
    } catch (e: any) {
      storeError = String(e?.message || e);
    }
  }

  const monthly = months.map(ym => ({
    ym,
    month: monthLabel(ym),
    to_date: ym === to,
    cost: costs.byMonth[ym] ?? null,
    organic_revenue: connected && !storeError ? (organic[ym] ? Math.round(organic[ym]!.revenue) : null) : null,
    organic_orders: connected && !storeError ? (organic[ym]?.orders ?? null) : null,
    pending: connected && !storeError && !organic[ym],
  }));

  // Totals only over months that have both a cost and a revenue figure, so the ROI compares like with like.
  const both = monthly.filter(m => m.cost != null && m.organic_revenue != null);
  const total_cost = both.length ? both.reduce((s, m) => s + (m.cost as number), 0) : null;
  const total_revenue = both.length ? both.reduce((s, m) => s + (m.organic_revenue as number), 0) : null;
  const roi = total_cost && total_revenue != null && total_cost > 0 ? Math.round(((total_revenue - total_cost) / total_cost) * 100) : null;

  return NextResponse.json({
    source: 'live',
    data: {
      monthly,
      months_compared: both.length,
      total_cost,
      total_revenue,
      roi,
      pending: monthly.filter(m => m.pending).length,
      store: { connected, error: storeError },
      costs_entered: !!costs.source,
    },
  });
}
