import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { ADS_EMPTY } from '@/lib/ads-empty';
import { googleAdsConfig, gaqlQuery, type GoogleAdsConfig } from '@/lib/google-ads';

// ── Build dashboard data ───────────────────────────────────────────────────────
async function fetchGoogleAdsData(cfg: GoogleAdsConfig) {
  const today = new Date().toISOString().split('T')[0];
  const sixMonthsAgo = new Date(Date.now() - 183 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const [campaignRes, monthlyRes] = await Promise.all([
    gaqlQuery(cfg, `
      SELECT campaign.name,
             metrics.cost_micros,
             metrics.conversions_value,
             metrics.conversions,
             metrics.clicks,
             metrics.average_cpc,
             metrics.impressions
      FROM campaign
      WHERE segments.date DURING THIS_MONTH
        AND campaign.status = 'ENABLED'
      ORDER BY metrics.cost_micros DESC
      LIMIT 20
    `),
    gaqlQuery(cfg, `
      SELECT segments.month,
             metrics.cost_micros,
             metrics.conversions_value
      FROM campaign
      WHERE segments.date BETWEEN '${sixMonthsAgo}' AND '${today}'
      ORDER BY segments.month ASC
    `),
  ]);

  const campaigns = (campaignRes.results || []).map((r: any) => {
    const spend = (r.metrics?.costMicros || 0) / 1_000_000;
    const revenue = r.metrics?.conversionsValue || 0;
    return {
      name: r.campaign?.name || 'Unknown',
      spend: Math.round(spend),
      revenue: Math.round(revenue),
      roas: spend > 0 ? parseFloat((revenue / spend).toFixed(2)) : 0,
      conversions: Math.round(r.metrics?.conversions || 0),
      clicks: Number(r.metrics?.clicks || 0),
      cpc: parseFloat(((r.metrics?.averageCpc || 0) / 1_000_000).toFixed(2)),
    };
  });

  const totalSpend = campaigns.reduce((s: number, c: any) => s + c.spend, 0);
  const totalRevenue = campaigns.reduce((s: number, c: any) => s + c.revenue, 0);
  const totalConversions = campaigns.reduce((s: number, c: any) => s + c.conversions, 0);
  const totalClicks = campaigns.reduce((s: number, c: any) => s + c.clicks, 0);
  const roas = totalSpend > 0 ? parseFloat((totalRevenue / totalSpend).toFixed(2)) : 0;
  const avgCpc = totalClicks > 0 ? parseFloat((totalSpend / totalClicks).toFixed(2)) : 0;

  const monthMap: Record<string, { spend: number; revenue: number }> = {};
  for (const r of (monthlyRes.results || [])) {
    const key = r.segments?.month || '';
    if (!key) continue;
    if (!monthMap[key]) monthMap[key] = { spend: 0, revenue: 0 };
    monthMap[key].spend += (r.metrics?.costMicros || 0) / 1_000_000;
    monthMap[key].revenue += r.metrics?.conversionsValue || 0;
  }

  const monthly = Object.entries(monthMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, v]) => ({
      month: new Date(key).toLocaleString('default', { month: 'short' }),
      spend: Math.round(v.spend),
      revenue: Math.round(v.revenue),
    }));

  return { spend: Math.round(totalSpend), revenue: Math.round(totalRevenue), roas, conversions: totalConversions, cpc: avgCpc, campaigns, monthly };
}

// ── Route ──────────────────────────────────────────────────────────────────────
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const cfg = await googleAdsConfig();

  // Not connected: say so. No sample numbers for anyone.
  if (!cfg.ready) {
    return NextResponse.json({
      data: ADS_EMPTY,
      source: 'empty',
      setup: { hasToken: !!cfg.accessToken, hasCustomerId: !!cfg.clientCid, hasDevToken: !!cfg.devToken },
    });
  }

  try {
    const data = await fetchGoogleAdsData(cfg);
    return NextResponse.json({ data, source: 'live' });
  } catch (err: any) {
    console.error('[Google Ads] API error:', err.message);
    return NextResponse.json({ data: ADS_EMPTY, source: 'empty', error: err.message });
  }
}
