/**
 * Which marketing channel an order came from, read from WooCommerce Order
 * Attribution fields. One place, so every screen counts an order the same way.
 */
export function getMeta(order: any, key: string): string {
  return order.meta_data?.find((m: any) => m.key === key)?.value || '';
}

export function mapChannel(source: string, medium: string, campaign: string, referrer: string, ownHost = '') {
  const s = source.toLowerCase();
  const m = medium.toLowerCase();
  const c = campaign.toLowerCase();
  const r = referrer.toLowerCase();

  if (m === 'cpc' || m === 'ppc' || m === 'paid') {
    if (s.includes('google') || c.includes('google')) return { channel: 'Google Ads', color: '#4285F4', icon: '📢' };
    if (s.includes('facebook') || s.includes('fb') || c.includes('facebook')) return { channel: 'Meta — Facebook', color: '#1877F2', icon: 'f' };
    if (s.includes('instagram')) return { channel: 'Meta — Instagram', color: '#E1306C', icon: '📸' };
    if (s.includes('tiktok')) return { channel: 'TikTok Ads', color: '#FE2C55', icon: '♪' };
    return { channel: 'Paid (Other)', color: '#ff8c42', icon: '💰' };
  }
  if (m === 'organic' || s === 'google' || r.includes('google.com')) return { channel: 'SEO / Organic', color: '#a8cf45', icon: '🔍' };
  if (m === 'email' || s.includes('email') || s.includes('klaviyo')) return { channel: 'Email', color: '#ffe600', icon: '✉' };
  if (m === 'social' || s.includes('facebook') || s.includes('instagram')) return { channel: 'Social (Organic)', color: '#c084fc', icon: '📱' };
  if (m === 'referral' || (r && !(ownHost && r.includes(ownHost)))) return { channel: 'Referral', color: '#22d3ee', icon: '🔗' };
  if (!source && !medium) return { channel: 'Direct', color: '#888', icon: '🌐' };
  return { channel: 'Other', color: '#888', icon: '🌐' };
}

export const CHANNEL_STYLE: Record<string, { color: string; icon: string }> = {
  'Google Ads': { color: '#4285F4', icon: '📢' },
  'Meta — Facebook': { color: '#1877F2', icon: 'f' },
  'Meta — Instagram': { color: '#E1306C', icon: '📸' },
  'TikTok Ads': { color: '#FE2C55', icon: '♪' },
  'Paid (Other)': { color: '#ff8c42', icon: '💰' },
  'SEO / Organic': { color: '#a8cf45', icon: '🔍' },
  'Email': { color: '#ffe600', icon: '✉' },
  'Social (Organic)': { color: '#c084fc', icon: '📱' },
  'Referral': { color: '#22d3ee', icon: '🔗' },
  'Direct': { color: '#888', icon: '🌐' },
  'Other': { color: '#888', icon: '🌐' },
};
