import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { storeCreds } from '@/lib/account';
import { storeConnected, salesByMonth, channelMonth, ymOf, monthLabel } from '@/lib/store-sales';
import { metaSpend, googleSpend, seoCosts } from '@/lib/ad-spend';
import { CHANNEL_STYLE } from '@/lib/attribution';

export const dynamic = 'force-dynamic';

/**
 * This month, from real sources only: store sales (WooCommerce sales report),
 * ad spend (Meta, Google), SEO cost (as entered) and the revenue each channel
 * brought in (order attribution). Anything not connected is null, and a
 * website with nothing connected gets source 'empty'.
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const waitParam = Number(new URL(req.url).searchParams.get('wait'));
  const waitMs = Number.isFinite(waitParam) && waitParam >= 0 ? Math.min(waitParam, 25) * 1000 : 12000;

  const ym = ymOf(new Date());
  const creds = storeCreds();
  const connected = storeConnected(creds);

  const [salesRes, meta, google] = await Promise.all([
    connected
      ? salesByMonth(ym, ym, creds).then(r => ({ ok: true as const, ...r[ym] })).catch((e: any) => ({ ok: false as const, error: String(e?.message || e) }))
      : Promise.resolve(null),
    metaSpend(ym, ym),
    googleSpend(ym, ym),
  ]);
  const seo = seoCosts(ym, ym);

  if (!connected && !meta.source && !google.source && !seo.source) {
    return NextResponse.json({ data: null, source: 'empty' });
  }

  const revenue = salesRes && salesRes.ok ? salesRes.sales : null;
  const orders = salesRes && salesRes.ok ? salesRes.orders : null;

  const metaAmt = meta.byMonth[ym] ?? null;
  const googleAmt = google.byMonth[ym] ?? null;
  const seoAmt = seo.byMonth[ym] ?? null;
  // Uploaded Meta reports stop on the day they were exported. More than three days behind, the
  // spend is too far short of the month's revenue to divide one by the other.
  const metaThrough = meta.source === 'upload' ? (meta.throughByMonth?.[ym] || null) : null;
  const cutoff = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
  const metaStale = metaAmt != null && !!metaThrough && metaThrough < cutoff;
  const known = [metaAmt, googleAmt, seoAmt].filter((v): v is number => v != null);
  const totalSpend = known.length ? Math.round(known.reduce((a, b) => a + b, 0) * 100) / 100 : null;

  // Which channel the orders came from. Null while the first pass is still reading orders.
  let attribution: { status: 'ready' | 'pending' | 'off' | 'error'; orders?: number; revenue?: number; complete?: boolean; computedAt?: string; error?: string } = { status: 'off' };
  let byChannel: { channel: string; revenue: number; orders: number }[] = [];
  if (connected) {
    try {
      const cm = await channelMonth(ym, waitMs);
      if (cm) {
        attribution = { status: 'ready', orders: cm.orders, revenue: cm.revenue, complete: cm.complete, computedAt: cm.computedAt };
        byChannel = cm.channels;
      } else {
        attribution = { status: 'pending' };
      }
    } catch (e: any) {
      attribution = { status: 'error', error: String(e?.message || e) };
    }
  }

  const ready = attribution.status === 'ready';
  const rev = (names: string[]) => ready ? byChannel.filter(c => names.includes(c.channel)).reduce((s, c) => s + c.revenue, 0) : null;
  const ord = (names: string[]) => ready ? byChannel.filter(c => names.includes(c.channel)).reduce((s, c) => s + c.orders, 0) : null;
  const roas = (r: number | null, s: number | null) => (r != null && s != null && s > 0 ? Math.round((r / s) * 100) / 100 : null);

  const META = ['Meta — Facebook', 'Meta — Instagram'];
  const paidDefs = [
    { key: 'meta', name: 'Meta Ads', color: '#1877F2', icon: 'f', names: META, spend: metaAmt, spendSource: meta.source, stale: metaStale },
    { key: 'google', name: 'Google Ads', color: '#4285F4', icon: '📢', names: ['Google Ads'], spend: googleAmt, spendSource: google.source },
    { key: 'seo', name: 'SEO / Organic', color: '#a8cf45', icon: '🔍', names: ['SEO / Organic'], spend: seoAmt, spendSource: seo.source },
  ];
  const used = new Set(paidDefs.flatMap(p => p.names));
  const channels = [
    ...paidDefs
      .filter(p => p.spend != null || (ready && byChannel.some(c => p.names.includes(c.channel))))
      .map(p => ({ key: p.key, name: p.name, color: p.color, icon: p.icon, spend: p.spend, spendSource: p.spendSource, revenue: rev(p.names), orders: ord(p.names), roas: (p as any).stale ? null : roas(rev(p.names), p.spend) })),
    ...(ready ? byChannel.filter(c => !used.has(c.channel)).map(c => ({
      key: c.channel, name: c.channel, color: CHANNEL_STYLE[c.channel]?.color || '#888', icon: CHANNEL_STYLE[c.channel]?.icon || '🌐',
      spend: null, spendSource: null, revenue: c.revenue, orders: c.orders, roas: null,
    })) : []),
  ];

  // Paid ads only, and only the platforms whose spend is known: revenue and spend from the same channels.
  const paidRows = channels.filter(c => (c.key === 'meta' || c.key === 'google') && c.spend != null && c.revenue != null && !(c.key === 'meta' && metaStale));
  const paidSpend = paidRows.reduce((s, c) => s + (c.spend as number), 0);
  const paidRevenue = paidRows.reduce((s, c) => s + (c.revenue as number), 0);
  const paid = paidRows.length ? { spend: paidSpend, revenue: paidRevenue, roas: roas(paidRevenue, paidSpend), channels: paidRows.map(c => c.key) } : null;

  return NextResponse.json({
    source: 'live',
    data: {
      month: ym,
      label: monthLabel(ym, true),
      store: { connected, revenue, orders, error: salesRes && !salesRes.ok ? salesRes.error : undefined },
      spend: {
        meta: metaAmt, metaSource: meta.source, metaError: meta.error, metaThrough, metaStale,
        google: googleAmt, googleSource: google.source, googleError: google.error,
        seo: seoAmt,
        total: totalSpend,
      },
      roas: metaStale ? null : roas(revenue, totalSpend),
      paid,
      attribution,
      channels,
    },
  });
}
