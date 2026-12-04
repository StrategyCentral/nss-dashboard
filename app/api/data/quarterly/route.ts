import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { storeCreds } from '@/lib/account';
import { storeConnected, salesByMonth, ymOf, addMonths, type Ym } from '@/lib/store-sales';
import { metaSpend, googleSpend } from '@/lib/ad-spend';

export const dynamic = 'force-dynamic';

const QUARTERS = 5;

/**
 * The last five quarters, from real sources only: store sales (WooCommerce
 * sales report) against Meta and Google spend. A quarter where a source has
 * no data for one or more months is marked, so a part total is never read as
 * a full one.
 */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const now = ymOf(new Date());
  const [y, m] = now.split('-').map(Number);
  const thisQStart: Ym = `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}`;
  const from = addMonths(thisQStart, -3 * (QUARTERS - 1));

  const creds = storeCreds();
  const connected = storeConnected(creds);

  const [sales, meta, google] = await Promise.all([
    connected ? salesByMonth(from, now, creds).catch((e: any) => ({ __error: String(e?.message || e) } as any)) : Promise.resolve(null),
    metaSpend(from, now),
    googleSpend(from, now),
  ]);

  if (!connected && !meta.source && !google.source) return NextResponse.json({ data: null, source: 'empty' });

  const salesError: string | undefined = sales?.__error;
  const quarters = [];
  for (let i = 0; i < QUARTERS; i++) {
    const start = addMonths(from, i * 3);
    // Only months that have started count toward a quarter.
    const months = [start, addMonths(start, 1), addMonths(start, 2)].filter(ym => ym <= now);
    const [qy, qm] = start.split('-').map(Number);
    const sum = (series: Record<Ym, number>) => {
      const have = months.filter(ym => series[ym] != null);
      return { value: have.length ? Math.round(have.reduce((s, ym) => s + series[ym], 0)) : null, months: have.length };
    };
    const fb = sum(meta.byMonth);
    const ga = sum(google.byMonth);
    const revenue = sales && !salesError ? Math.round(months.reduce((s, ym) => s + (sales[ym]?.sales || 0), 0)) : null;
    const orders = sales && !salesError ? months.reduce((s, ym) => s + (sales[ym]?.orders || 0), 0) : null;
    quarters.push({
      q: `Q${Math.floor((qm - 1) / 3) + 1} ${qy}`,
      to_date: start === thisQStart,
      months: months.length,
      revenue,
      orders,
      fb_spend: fb.value,
      fb_months: fb.months,
      ga_spend: ga.value,
      ga_months: ga.months,
    });
  }

  return NextResponse.json({
    source: 'live',
    data: {
      quarters,
      store: { connected, error: salesError },
      meta: { source: meta.source, error: meta.error },
      google: { source: google.source, error: google.error },
    },
  });
}
