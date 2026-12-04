/**
 * Google Ads, read live. One place for the connection check and the query
 * call, so the Google Ads screen and the roll-up screens ask the same way.
 */
import { getDb } from './db';
import { getGoogleAccessToken } from './google-auth';

const GOOGLE_ADS_API_VERSION = 'v20';

export interface GoogleAdsConfig {
  accessToken: string | null;
  clientCid: string;
  managerCid: string;
  devToken: string;
  ready: boolean;
}

export async function googleAdsConfig(): Promise<GoogleAdsConfig> {
  const db = getDb();
  const getKey = (k: string) => (db.prepare('SELECT key_value FROM api_keys WHERE service = ?').get(k) as any)?.key_value || '';
  const clientCid = String(getKey('google_ads_customer_id')).replace(/-/g, '');
  const managerCid = String(getKey('google_ads_manager_id') || process.env.GOOGLE_ADS_MANAGER_ID || '').replace(/-/g, '');
  const devToken = (process.env.GOOGLE_ADS_DEVELOPER_TOKEN || '').trim();
  const accessToken = await getGoogleAccessToken();
  return { accessToken, clientCid, managerCid, devToken, ready: !!(accessToken && clientCid && devToken) };
}

export async function gaqlQuery(cfg: GoogleAdsConfig, query: string) {
  const url = `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${cfg.clientCid}/googleAds:search`;
  const headers: Record<string, string> = {
    'Authorization': `Bearer ${cfg.accessToken}`,
    'developer-token': cfg.devToken,
    'Content-Type': 'application/json',
  };
  if (cfg.managerCid && cfg.managerCid !== cfg.clientCid) headers['login-customer-id'] = cfg.managerCid;

  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ query }), signal: AbortSignal.timeout(12000) });
  if (!res.ok) {
    const rawText = await res.text().catch(() => '');
    console.error('[Google Ads] Error status:', res.status, '| body:', rawText.substring(0, 500));
    let errBody: any = {};
    try { errBody = JSON.parse(rawText); } catch { /* not JSON */ }
    const detail =
      errBody?.error?.details?.[0]?.errors?.[0]?.message ||
      errBody?.error?.message ||
      rawText.substring(0, 200) ||
      `HTTP ${res.status}`;
    throw new Error(`[${res.status}] ${detail}`);
  }
  return res.json();
}

/**
 * Spend and conversion value per month ('YYYY-MM'), from the first day of
 * `fromYm` to today. Months with no activity are simply absent: the caller
 * treats an absent month inside the range as zero, because Google answered.
 */
export async function googleMonthly(cfg: GoogleAdsConfig, fromYm: string): Promise<Record<string, { spend: number; revenue: number }>> {
  const today = new Date().toISOString().slice(0, 10);
  const res = await gaqlQuery(cfg, `
    SELECT segments.month,
           metrics.cost_micros,
           metrics.conversions_value
    FROM campaign
    WHERE segments.date BETWEEN '${fromYm}-01' AND '${today}'
    ORDER BY segments.month ASC
  `);
  const out: Record<string, { spend: number; revenue: number }> = {};
  for (const r of (res.results || [])) {
    const ym = String(r.segments?.month || '').slice(0, 7);
    if (!ym) continue;
    if (!out[ym]) out[ym] = { spend: 0, revenue: 0 };
    out[ym].spend += Number(r.metrics?.costMicros || 0) / 1_000_000;
    out[ym].revenue += Number(r.metrics?.conversionsValue || 0);
  }
  return out;
}
