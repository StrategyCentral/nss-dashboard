/**
 * Project assets: every place a website's business lives online. The website
 * itself, its social profiles, its Google Business Profile, the review sites
 * it is on, its blog, its shop, the parasite pages that point at it, and
 * anything else.
 *
 * This file only knows how to name things: what kind of asset a URL is and
 * which platform it sits on. It has no server imports, so pages can use it to
 * label a URL as it is typed.
 *
 * Adding a platform: add one line to PLATFORMS. Adding a kind: add it to
 * ASSET_KINDS and KIND_INFO, then give it at least one row in routes.ts so
 * the suite knows where its data goes.
 */

export const ASSET_KINDS = ['website', 'social', 'gmb', 'review', 'blog', 'shop', 'parasite', 'other'] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

export const KIND_INFO: Record<AssetKind, { label: string; plural: string; hint: string; color: string }> = {
  website:  { label: 'Website',            plural: 'Websites',            hint: 'The main site, or another site the business owns.',                 color: '#E7258D' },
  social:   { label: 'Social profile',     plural: 'Social profiles',     hint: 'Facebook, Instagram, TikTok, YouTube, X, LinkedIn and the rest.',     color: '#04AAE8' },
  gmb:      { label: 'Google Business',    plural: 'Google Business',     hint: 'The Google Business Profile or Maps listing.',                        color: '#A8CF45' },
  review:   { label: 'Trust / reviews',    plural: 'Trust and reviews',   hint: 'Trustpilot, ProductReview, Yelp and other review or trust sites.',    color: '#FFCC2A' },
  blog:     { label: 'Blog',               plural: 'Blogs',               hint: 'A blog on the site, or one hosted elsewhere.',                        color: '#b48cff' },
  shop:     { label: 'Shop',               plural: 'Shops',               hint: 'The store URL: WooCommerce, Shopify, Etsy, Amazon, eBay.',            color: '#ff8c00' },
  parasite: { label: 'Parasite page',      plural: 'Parasite pages',      hint: 'A page on someone else\'s strong domain that points at the site.',   color: '#69C9D0' },
  other:    { label: 'Other',              plural: 'Other',               hint: 'Anything that does not fit above.',                                   color: '#888888' },
};

export function isAssetKind(v: unknown): v is AssetKind {
  return typeof v === 'string' && (ASSET_KINDS as readonly string[]).includes(v);
}

type PlatformDef = {
  key: string;
  name: string;
  kind: AssetKind;
  /** Host suffixes: "facebook.com" matches facebook.com and m.facebook.com. */
  hosts: string[];
  /** Only when the path matches too (e.g. linkedin.com/pulse is a parasite page, the rest is a profile). */
  path?: RegExp;
  /** The site refuses automatic readers, so a scan can only save the link. */
  walled?: boolean;
};

// Order matters: the first match wins, so the narrow (path) rules come first.
export const PLATFORMS: PlatformDef[] = [
  // Google Business Profile / Maps
  { key: 'google-business', name: 'Google Business Profile', kind: 'gmb', hosts: ['g.page', 'maps.app.goo.gl', 'business.google.com', 'g.co'], walled: true },
  { key: 'google-business', name: 'Google Business Profile', kind: 'gmb', hosts: ['goo.gl'], path: /^\/maps/i, walled: true },
  { key: 'google-business', name: 'Google Business Profile', kind: 'gmb', hosts: ['google.com', 'google.com.au', 'google.co.uk', 'google.co.nz', 'google.ca'], path: /^\/(maps|local|search\?.*ludocid)/i, walled: true },
  { key: 'google-business', name: 'Google Business Profile', kind: 'gmb', hosts: ['maps.google.com', 'search.google.com'], walled: true },
  { key: 'bing-places', name: 'Bing Places', kind: 'gmb', hosts: ['bingplaces.com'], walled: true },
  { key: 'apple-maps', name: 'Apple Maps', kind: 'gmb', hosts: ['maps.apple.com'], walled: true },

  // Parasite pages on platforms that are otherwise social
  { key: 'linkedin-article', name: 'LinkedIn article', kind: 'parasite', hosts: ['linkedin.com'], path: /^\/(pulse|posts)\//i, walled: true },
  { key: 'reddit-post', name: 'Reddit post', kind: 'parasite', hosts: ['reddit.com'], path: /\/comments\//i, walled: true },
  { key: 'youtube-video', name: 'YouTube video', kind: 'parasite', hosts: ['youtube.com'], path: /^\/(watch|shorts\/)/i },
  { key: 'youtube-video', name: 'YouTube video', kind: 'parasite', hosts: ['youtu.be'] },

  // Social profiles
  { key: 'facebook', name: 'Facebook', kind: 'social', hosts: ['facebook.com', 'fb.com', 'fb.me'], walled: true },
  { key: 'instagram', name: 'Instagram', kind: 'social', hosts: ['instagram.com'], walled: true },
  { key: 'tiktok', name: 'TikTok', kind: 'social', hosts: ['tiktok.com'], walled: true },
  { key: 'youtube', name: 'YouTube', kind: 'social', hosts: ['youtube.com'] },
  { key: 'x', name: 'X (Twitter)', kind: 'social', hosts: ['x.com', 'twitter.com'], walled: true },
  { key: 'linkedin', name: 'LinkedIn', kind: 'social', hosts: ['linkedin.com'], walled: true },
  { key: 'pinterest', name: 'Pinterest', kind: 'social', hosts: ['pinterest.com', 'pinterest.com.au', 'pinterest.co.uk', 'pin.it'] },
  { key: 'threads', name: 'Threads', kind: 'social', hosts: ['threads.net', 'threads.com'], walled: true },
  { key: 'reddit', name: 'Reddit', kind: 'social', hosts: ['reddit.com'], walled: true },
  { key: 'snapchat', name: 'Snapchat', kind: 'social', hosts: ['snapchat.com'] },
  { key: 'telegram', name: 'Telegram', kind: 'social', hosts: ['t.me', 'telegram.me'] },
  { key: 'discord', name: 'Discord', kind: 'social', hosts: ['discord.gg', 'discord.com'], walled: true },
  { key: 'twitch', name: 'Twitch', kind: 'social', hosts: ['twitch.tv'] },
  { key: 'bluesky', name: 'Bluesky', kind: 'social', hosts: ['bsky.app'] },
  { key: 'whatsapp', name: 'WhatsApp', kind: 'social', hosts: ['wa.me', 'whatsapp.com'], walled: true },
  { key: 'linktree', name: 'Linktree', kind: 'social', hosts: ['linktr.ee'] },

  // Trust and review sites
  { key: 'trustpilot', name: 'Trustpilot', kind: 'review', hosts: ['trustpilot.com'] },
  { key: 'productreview', name: 'ProductReview', kind: 'review', hosts: ['productreview.com.au'] },
  { key: 'yelp', name: 'Yelp', kind: 'review', hosts: ['yelp.com', 'yelp.com.au', 'yelp.co.uk'], walled: true },
  { key: 'tripadvisor', name: 'Tripadvisor', kind: 'review', hosts: ['tripadvisor.com', 'tripadvisor.com.au', 'tripadvisor.co.uk'], walled: true },
  { key: 'g2', name: 'G2', kind: 'review', hosts: ['g2.com'], walled: true },
  { key: 'capterra', name: 'Capterra', kind: 'review', hosts: ['capterra.com', 'capterra.com.au'], walled: true },
  { key: 'sitejabber', name: 'Sitejabber', kind: 'review', hosts: ['sitejabber.com'] },
  { key: 'reviews-io', name: 'Reviews.io', kind: 'review', hosts: ['reviews.io', 'reviews.co.uk'] },
  { key: 'feefo', name: 'Feefo', kind: 'review', hosts: ['feefo.com'] },
  { key: 'bbb', name: 'Better Business Bureau', kind: 'review', hosts: ['bbb.org'] },
  { key: 'glassdoor', name: 'Glassdoor', kind: 'review', hosts: ['glassdoor.com', 'glassdoor.com.au'], walled: true },
  { key: 'wordofmouth', name: 'Word of Mouth', kind: 'review', hosts: ['wordofmouth.com.au', 'womo.com.au'] },
  { key: 'truelocal', name: 'True Local', kind: 'review', hosts: ['truelocal.com.au'] },
  { key: 'hipages', name: 'hipages', kind: 'review', hosts: ['hipages.com.au'] },
  { key: 'oneflare', name: 'Oneflare', kind: 'review', hosts: ['oneflare.com.au'] },
  { key: 'yellowpages', name: 'Yellow Pages', kind: 'review', hosts: ['yellowpages.com.au', 'yellowpages.com'] },
  { key: 'clutch', name: 'Clutch', kind: 'review', hosts: ['clutch.co'] },
  { key: 'judge-me', name: 'Judge.me', kind: 'review', hosts: ['judge.me'] },

  // Shops on someone else's platform
  { key: 'shopify', name: 'Shopify', kind: 'shop', hosts: ['myshopify.com', 'shop.app'] },
  { key: 'etsy', name: 'Etsy', kind: 'shop', hosts: ['etsy.com'], walled: true },
  { key: 'amazon', name: 'Amazon', kind: 'shop', hosts: ['amazon.com', 'amazon.com.au', 'amazon.co.uk', 'amzn.to'], walled: true },
  { key: 'ebay', name: 'eBay', kind: 'shop', hosts: ['ebay.com', 'ebay.com.au', 'ebay.co.uk'] },
  { key: 'gumroad', name: 'Gumroad', kind: 'shop', hosts: ['gumroad.com'] },
  { key: 'whop', name: 'Whop', kind: 'shop', hosts: ['whop.com'] },
  { key: 'bigcartel', name: 'Big Cartel', kind: 'shop', hosts: ['bigcartel.com'] },
  { key: 'redbubble', name: 'Redbubble', kind: 'shop', hosts: ['redbubble.com'], walled: true },

  // Blogs hosted elsewhere
  { key: 'substack', name: 'Substack', kind: 'blog', hosts: ['substack.com'] },
  { key: 'ghost', name: 'Ghost', kind: 'blog', hosts: ['ghost.io'] },
  { key: 'beehiiv', name: 'beehiiv', kind: 'blog', hosts: ['beehiiv.com'] },

  // Parasite / web 2.0 hosts
  { key: 'medium', name: 'Medium', kind: 'parasite', hosts: ['medium.com'], walled: true },
  { key: 'blogger', name: 'Blogger', kind: 'parasite', hosts: ['blogspot.com', 'blogger.com'] },
  { key: 'wordpress-com', name: 'WordPress.com', kind: 'parasite', hosts: ['wordpress.com'] },
  { key: 'tumblr', name: 'Tumblr', kind: 'parasite', hosts: ['tumblr.com'] },
  { key: 'weebly', name: 'Weebly', kind: 'parasite', hosts: ['weebly.com'] },
  { key: 'wix', name: 'Wix', kind: 'parasite', hosts: ['wixsite.com'] },
  { key: 'google-sites', name: 'Google Sites', kind: 'parasite', hosts: ['sites.google.com'] },
  { key: 'notion', name: 'Notion', kind: 'parasite', hosts: ['notion.site', 'notion.so'] },
  { key: 'quora', name: 'Quora', kind: 'parasite', hosts: ['quora.com'], walled: true },
  { key: 'github-pages', name: 'GitHub Pages', kind: 'parasite', hosts: ['github.io'] },
  { key: 'telegraph', name: 'Telegraph', kind: 'parasite', hosts: ['telegra.ph'] },
  { key: 'vocal', name: 'Vocal', kind: 'parasite', hosts: ['vocal.media'] },
  { key: 'about-me', name: 'about.me', kind: 'parasite', hosts: ['about.me'] },
  { key: 'issuu', name: 'Issuu', kind: 'parasite', hosts: ['issuu.com'] },
  { key: 'slideshare', name: 'SlideShare', kind: 'parasite', hosts: ['slideshare.net'] },
  { key: 'scribd', name: 'Scribd', kind: 'parasite', hosts: ['scribd.com'] },
  { key: 'dev-to', name: 'DEV', kind: 'parasite', hosts: ['dev.to'] },
  { key: 'hashnode', name: 'Hashnode', kind: 'parasite', hosts: ['hashnode.dev'] },
  { key: 'outlook-india', name: 'Outlook India', kind: 'parasite', hosts: ['outlookindia.com'] },
];

export const PLATFORM_NAMES: Record<string, string> = Object.fromEntries(PLATFORMS.map(p => [p.key, p.name]));

export function platformName(key: string): string {
  return PLATFORM_NAMES[key] || '';
}

export function isWalled(platform: string): boolean {
  return PLATFORMS.some(p => p.key === platform && p.walled);
}

/** "Example.com/" and "https://www.example.com" are the same address. Returns null when it is not a web address at all. */
export function normalizeUrl(raw: string): string | null {
  const s = String(raw || '').trim();
  if (!s || s.length > 2000 || /\s/.test(s)) return null;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  if (!u.hostname.includes('.')) return null;
  u.hash = '';
  u.hostname = u.hostname.toLowerCase();
  // Tracking tags make two copies of one address look different.
  for (const key of Array.from(u.searchParams.keys())) {
    if (/^(utm_|fbclid$|gclid$|igshid$|igsh$|mibextid$|mc_cid$|mc_eid$|ref$|ref_src$|si$|lang$|hl$|locale$)/i.test(key)) u.searchParams.delete(key);
  }
  let out = u.toString();
  if (u.pathname === '/' && !u.search) out = out.replace(/\/$/, '');
  return out;
}

export function hostOf(url: string): string {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

function hostMatches(host: string, suffix: string): boolean {
  return host === suffix || host.endsWith('.' + suffix);
}

/** True when the host is the site's own domain or a subdomain of it. */
export function isOwnHost(host: string, siteDomain: string): boolean {
  const site = hostOf(siteDomain);
  return !!site && !!host && hostMatches(host, site);
}

export interface Classified {
  url: string;
  host: string;
  kind: AssetKind;
  platform: string;
  /** The account name on the platform, when the URL shows one. */
  handle: string;
}

function handleFrom(platform: string, u: URL): string {
  const parts = u.pathname.split('/').filter(Boolean);
  const first = decodeURIComponent(parts[0] || '');
  switch (platform) {
    case 'facebook':
      if (first === 'profile.php') return u.searchParams.get('id') || '';
      if (['pages', 'people', 'groups', 'p'].includes(first)) return decodeURIComponent(parts[1] || '');
      return first;
    case 'linkedin':
      return ['company', 'in', 'school', 'showcase'].includes(first) ? decodeURIComponent(parts[1] || '') : first;
    case 'youtube':
      if (first.startsWith('@')) return first;
      return ['channel', 'c', 'user'].includes(first) ? decodeURIComponent(parts[1] || '') : first;
    case 'reddit':
      return ['r', 'u', 'user'].includes(first) && parts[1] ? `${first === 'r' ? 'r' : 'u'}/${decodeURIComponent(parts[1])}` : first;
    case 'trustpilot':
    case 'productreview':
      return decodeURIComponent(parts[parts.length - 1] || '');
    case 'shopify':
    case 'substack':
    case 'blogger':
    case 'wordpress-com':
    case 'tumblr':
    case 'github-pages':
      return u.hostname.split('.')[0];
    case 'instagram':
    case 'tiktok':
    case 'x':
    case 'threads':
    case 'pinterest':
    case 'snapchat':
    case 'telegram':
    case 'twitch':
    case 'linktree':
    case 'medium':
    case 'etsy':
    case 'gumroad':
    case 'whop':
      return first === 'shop' || first === 'add' ? decodeURIComponent(parts[1] || '') : first;
    default:
      return '';
  }
}

/**
 * Work out what a URL is. siteDomain is the website the project is about, so
 * its own pages are told apart from everyone else's.
 */
export function classifyUrl(raw: string, siteDomain = ''): Classified | null {
  const url = normalizeUrl(raw);
  if (!url) return null;
  const u = new URL(url);
  const host = u.hostname.replace(/^www\./, '');
  const pathAndQuery = u.pathname + u.search;

  if (isOwnHost(host, siteDomain)) {
    const sub = host.slice(0, Math.max(0, host.length - hostOf(siteDomain).length)).replace(/\.$/, '');
    let kind: AssetKind = 'website';
    if (/^(blog|news|journal)$/.test(sub) || /^\/(blog|news|journal|articles)(\/|$)/i.test(u.pathname)) kind = 'blog';
    else if (/^(shop|store)$/.test(sub) || /^\/(shop|store|products?|collections)(\/|$)/i.test(u.pathname)) kind = 'shop';
    return { url, host, kind, platform: 'own-site', handle: '' };
  }

  for (const p of PLATFORMS) {
    if (!p.hosts.some(h => hostMatches(host, h))) continue;
    if (p.path && !p.path.test(pathAndQuery)) continue;
    return { url, host, kind: p.kind, platform: p.key, handle: handleFrom(p.key, u).slice(0, 120) };
  }

  // An unknown host: a subdomain or path can still say what it is.
  const firstLabel = host.split('.')[0];
  if (/^(blog|news)$/.test(firstLabel) || /^\/blog(\/|$)/i.test(u.pathname)) return { url, host, kind: 'blog', platform: '', handle: '' };
  if (/^(shop|store)$/.test(firstLabel) || /^\/(shop|store)(\/|$)/i.test(u.pathname)) return { url, host, kind: 'shop', platform: '', handle: '' };
  // A bare domain is most likely another site the business owns; a deep page is most likely a page about it.
  const bare = u.pathname === '/' && !u.search;
  return { url, host, kind: bare ? 'website' : 'other', platform: '', handle: '' };
}

/** Split a pasted block into addresses: one per line, or separated by commas or spaces. */
export function splitUrls(text: string): string[] {
  return String(text || '')
    .split(/[\s,;]+/)
    .map(s => s.trim())
    .filter(Boolean);
}
