/**
 * Read one project asset from the open web and report what it says about the
 * business. Free: one page fetch (plus robots.txt for a site the business
 * owns). No paid API here; the paid backlink pull lives in apply.ts.
 *
 * Every fetch goes through safeFetch, so an address that points at a private
 * network is refused and each redirect is checked again.
 *
 * What comes back is a Facts object. To teach the scan a new fact: add the
 * field to Facts, fill it in below, then give it a row in routes.ts so the
 * suite knows where it goes.
 */
import { Parser } from 'htmlparser2';
import { safeFetch, UnsafeUrlError } from '../safe-fetch';
import { CRAWL_USER_AGENT } from '../seo-audit/discovery';
import { classifyUrl, hostOf, isOwnHost, isWalled, normalizeUrl, type AssetKind } from './kinds';

const FETCH_TIMEOUT_MS = 12_000;
const MAX_HTML_BYTES = 1_500_000;
const MAX_ROBOTS_BYTES = 200_000;
const MAX_LINKS = 3_000;
const MAX_PROFILES = 40;
const MAX_LINKS_TO_SITE = 25;

export interface FoundProfile {
  url: string;
  kind: AssetKind;
  platform: string;
  handle: string;
}

export interface LinkToSite {
  href: string;
  anchor: string;
  nofollow: boolean;
}

export interface Facts {
  fetchedAt: string;
  /** HTTP status of the last response, or null when there was none. */
  status: number | null;
  finalUrl: string;
  /** False when the page could not be read (blocked, login wall, down). */
  readable: boolean;
  /** Why it could not be read, in plain words. */
  problem?: string;
  page?: { title: string; description: string; siteName: string; image: string; canonical: string; lang: string };
  business?: { name: string; type: string; phone: string; address: string; email: string };
  rating?: { value: number; count: number; best: number };
  /** Followers, subscribers or members, when the platform prints the number on its public page. */
  audience?: { count: number; label: string };
  /** What the site is built on: wordpress, woocommerce, shopify, ... */
  tech?: string[];
  feeds?: string[];
  sitemaps?: string[];
  /** Social / review / Google Business links found on the page. */
  profiles?: FoundProfile[];
  /** Links on this page that point at the project's own domain. */
  linksToSite?: LinkToSite[];
  /** Filled in by apply.ts after the paid lookup. */
  backlinks?: { rank: number | null; backlinks: number; referringDomains: number; spamScore: number | null; lookupId: number; cached: boolean; costUsd: number };
}

async function readUpTo(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
    if (total >= maxBytes) { await reader.cancel().catch(() => {}); break; }
  }
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(joined);
}

function clip(value: unknown, max = 300): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

interface Parsed {
  title: string;
  lang: string;
  meta: Record<string, string>;
  canonical: string;
  feeds: string[];
  jsonLd: string[];
  links: { href: string; anchor: string; rel: string }[];
}

function parseHtml(html: string, baseUrl: string): Parsed {
  const out: Parsed = { title: '', lang: '', meta: {}, canonical: '', feeds: [], jsonLd: [], links: [] };
  let inTitle = false;
  let titleDone = false;
  let inLd = false;
  let ldBuffer = '';
  let openLink: { href: string; anchor: string; rel: string } | null = null;
  const absolute = (href: string): string => {
    try { return new URL(href, baseUrl).toString(); } catch { return ''; }
  };

  const parser = new Parser({
    onopentag(name, attrs) {
      if (name === 'html' && attrs.lang) out.lang = clip(attrs.lang, 20);
      else if (name === 'title' && !titleDone) inTitle = true;
      else if (name === 'meta') {
        const key = (attrs.property || attrs.name || '').toLowerCase();
        if (key && attrs.content && !(key in out.meta)) out.meta[key] = clip(attrs.content, 500);
      } else if (name === 'link') {
        const rel = (attrs.rel || '').toLowerCase();
        if (rel.includes('canonical') && attrs.href && !out.canonical) out.canonical = absolute(attrs.href);
        if (rel.includes('alternate') && /(rss|atom)\+xml/i.test(attrs.type || '') && attrs.href && out.feeds.length < 5) {
          const feed = absolute(attrs.href);
          if (feed && !out.feeds.includes(feed)) out.feeds.push(feed);
        }
      } else if (name === 'script' && /ld\+json/i.test(attrs.type || '')) {
        inLd = true; ldBuffer = '';
      } else if (name === 'a' && attrs.href && out.links.length < MAX_LINKS) {
        const href = absolute(attrs.href);
        if (/^https?:/i.test(href)) openLink = { href, anchor: '', rel: (attrs.rel || '').toLowerCase() };
      } else if (name === 'img' && openLink && !openLink.anchor && attrs.alt) {
        openLink.anchor = clip(attrs.alt, 120);
      }
    },
    ontext(text) {
      if (inTitle) out.title += text;
      else if (inLd) { if (ldBuffer.length < 400_000) ldBuffer += text; }
      else if (openLink && openLink.anchor.length < 120) openLink.anchor += text;
    },
    onclosetag(name) {
      if (name === 'title' && inTitle) { inTitle = false; titleDone = true; }
      else if (name === 'script' && inLd) { inLd = false; if (ldBuffer.trim() && out.jsonLd.length < 20) out.jsonLd.push(ldBuffer); }
      else if (name === 'a' && openLink) { openLink.anchor = clip(openLink.anchor, 120); out.links.push(openLink); openLink = null; }
    },
  }, { decodeEntities: true });
  parser.write(html);
  parser.end();
  out.title = clip(out.title, 200);
  return out;
}

/** Every schema.org node in the page's JSON-LD, flattened. Bad JSON is skipped. */
function schemaNodes(blocks: string[]): any[] {
  const nodes: any[] = [];
  const visit = (value: any, depth: number) => {
    if (!value || depth > 6 || nodes.length > 400) return;
    if (Array.isArray(value)) { value.forEach(v => visit(v, depth + 1)); return; }
    if (typeof value !== 'object') return;
    nodes.push(value);
    if (value['@graph']) visit(value['@graph'], depth + 1);
    for (const key of ['mainEntity', 'mainEntityOfPage', 'publisher', 'author', 'about', 'itemReviewed', 'brand']) {
      if (value[key] && typeof value[key] === 'object') visit(value[key], depth + 1);
    }
  };
  for (const block of blocks) {
    try { visit(JSON.parse(block), 0); } catch { /* not JSON: ignore */ }
  }
  return nodes;
}

function typesOf(node: any): string[] {
  const t = node?.['@type'];
  return (Array.isArray(t) ? t : [t]).filter((x: unknown) => typeof x === 'string');
}

const BUSINESS_TYPE = /(Organization|Corporation|LocalBusiness|Store|Restaurant|Service|Brand|Dentist|Physician|Attorney|Salon|Contractor|Agent|Shop|Business|Person)$/;

function addressText(address: any): string {
  if (!address) return '';
  if (typeof address === 'string') return clip(address, 200);
  if (Array.isArray(address)) return addressText(address[0]);
  return clip([address.streetAddress, address.addressLocality, address.addressRegion, address.postalCode, typeof address.addressCountry === 'object' ? address.addressCountry?.name : address.addressCountry]
    .filter(Boolean).join(', '), 200);
}

function num(value: unknown): number {
  const n = Number(String(value ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : NaN;
}

const AUDIENCE = /(\d[\d.,]*)\s?([KkMm])?\+?\s+(followers|subscribers|members|likes)\b/;

/** "10,989 followers" or "12.3K subscribers" in a page's own description. */
function readAudience(text: string): { count: number; label: string } | null {
  const m = AUDIENCE.exec(text || '');
  if (!m) return null;
  const unit = (m[2] || '').toLowerCase();
  // With K or M the number is a decimal ("12.3K"); without, commas and dots are thousands marks.
  const base = unit ? parseFloat(m[1].replace(/,/g, '')) : parseInt(m[1].replace(/[.,]/g, ''), 10);
  const count = Math.round(base * (unit === 'k' ? 1_000 : unit === 'm' ? 1_000_000 : 1));
  if (!Number.isFinite(count) || count <= 0) return null;
  return { count, label: m[3].toLowerCase() };
}

function detectTech(html: string, meta: Record<string, string>): string[] {
  const tech: string[] = [];
  const generator = (meta.generator || '').toLowerCase();
  const has = (re: RegExp) => re.test(html);
  if (generator.includes('wordpress') || has(/\/wp-(content|includes)\//i)) tech.push('wordpress');
  if (generator.includes('woocommerce') || has(/woocommerce|wc-ajax=|\/wc-blocks\//i)) tech.push('woocommerce');
  if (has(/cdn\.shopify\.com|Shopify\.theme|myshopify\.com/i)) tech.push('shopify');
  if (generator.includes('wix') || has(/static\.wixstatic\.com|wix-warmup-data/i)) tech.push('wix');
  if (generator.includes('squarespace') || has(/static1\.squarespace\.com|squarespace-cdn/i)) tech.push('squarespace');
  if (generator.includes('webflow') || has(/data-wf-site=|assets\.website-files\.com/i)) tech.push('webflow');
  if (has(/\/_next\/static\//)) tech.push('nextjs');
  if (generator.includes('ghost')) tech.push('ghost');
  if (has(/bigcommerce\.com\/s-/i)) tech.push('bigcommerce');
  if (has(/googletagmanager\.com\/gtm\.js/i)) tech.push('google-tag-manager');
  if (has(/googletagmanager\.com\/gtag\/js|google-analytics\.com\/(analytics|ga)\.js/i)) tech.push('google-analytics');
  if (has(/connect\.facebook\.net\/[a-z_A-Z]+\/fbevents\.js/i)) tech.push('meta-pixel');
  if (has(/analytics\.tiktok\.com/i)) tech.push('tiktok-pixel');
  if (has(/static\.klaviyo\.com/i)) tech.push('klaviyo');
  return tech;
}

// Share buttons and site chrome are not the business's own profile.
const NOT_A_PROFILE = /\/(sharer|share|intent|dialog|plugins|hashtag|search|login|signup|policies|legal|help|about|privacy|terms|tr\?|home\.php|watch|embed|oauth)\b|[?&](u|url|text)=/i;

function findProfiles(links: { href: string }[], sameAs: string[], siteDomain: string): FoundProfile[] {
  const seen = new Set<string>();
  const found: FoundProfile[] = [];
  for (const raw of [...sameAs, ...links.map(l => l.href)]) {
    if (found.length >= MAX_PROFILES) break;
    const c = classifyUrl(raw, siteDomain);
    if (!c || !c.platform || c.platform === 'own-site') continue;
    if (!['social', 'gmb', 'review'].includes(c.kind)) continue;
    if (NOT_A_PROFILE.test(raw)) continue;
    let path = '';
    try { path = new URL(c.url).pathname; } catch { continue; }
    // A link to the platform's own front page says nothing about this business.
    if (path === '/' || path === '') continue;
    const key = c.platform + '|' + (c.handle || c.url).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ url: c.url, kind: c.kind, platform: c.platform, handle: c.handle });
  }
  return found;
}

function findLinksToSite(links: { href: string; anchor: string; rel: string }[], siteDomain: string): LinkToSite[] {
  if (!siteDomain) return [];
  const seen = new Set<string>();
  const out: LinkToSite[] = [];
  for (const link of links) {
    if (out.length >= MAX_LINKS_TO_SITE) break;
    if (!isOwnHost(hostOf(link.href), siteDomain)) continue;
    const href = normalizeUrl(link.href);
    if (!href || seen.has(href)) continue;
    seen.add(href);
    out.push({ href, anchor: link.anchor, nofollow: /nofollow|ugc|sponsored/.test(link.rel) });
  }
  return out;
}

async function readSitemapLines(origin: string): Promise<string[]> {
  try {
    const res = await safeFetch(`${origin}/robots.txt`, {
      headers: { 'User-Agent': CRAWL_USER_AGENT, Accept: 'text/plain,*/*' },
      signal: AbortSignal.timeout(8_000),
    }, { allowHttp: true });
    if (!res.ok) { await res.body?.cancel().catch(() => {}); return []; }
    const text = await readUpTo(res, MAX_ROBOTS_BYTES);
    if (/^\s*<(!doctype|html)/i.test(text)) return [];
    const lines = text.split(/\r?\n/).map(l => l.match(/^\s*sitemap:\s*(\S+)/i)?.[1]).filter(Boolean) as string[];
    return Array.from(new Set(lines)).slice(0, 10);
  } catch {
    return [];
  }
}

function problemFor(status: number, platform: string): string {
  if (isWalled(platform)) return 'This platform does not let outside tools read its pages. The link is saved; the details need to be read by hand or through the platform\'s own connection.';
  if (status === 401 || status === 403) return `The page refused the request (${status}). It may block automatic readers.`;
  if (status === 404 || status === 410) return `The page was not found (${status}). Check the address.`;
  if (status === 429) return 'The site said too many requests. Try the scan again later.';
  if (status >= 500) return `The site answered with an error (${status}).`;
  return `The page answered ${status}.`;
}

/**
 * Scan one asset.
 * @param siteDomain the project's own domain, used to tell its pages from everyone else's.
 */
export async function scanAsset(input: { url: string; kind: AssetKind; platform: string }, siteDomain: string): Promise<Facts> {
  const facts: Facts = { fetchedAt: new Date().toISOString(), status: null, finalUrl: input.url, readable: false };
  const own = isOwnHost(hostOf(input.url), siteDomain) || input.kind === 'website';

  let response: Response;
  try {
    response = await safeFetch(input.url, {
      headers: { 'User-Agent': CRAWL_USER_AGENT, Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', 'Accept-Language': 'en-AU,en;q=0.8' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    }, { allowHttp: true, maxRedirects: 5 });
  } catch (e: any) {
    facts.problem = e instanceof UnsafeUrlError
      ? `That address cannot be read: ${e.message}.`
      : e?.name === 'TimeoutError' || e?.name === 'AbortError'
        ? 'The page took too long to answer.'
        : 'The page could not be reached.';
    return facts;
  }

  facts.status = response.status;
  facts.finalUrl = response.url || input.url;
  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    facts.problem = problemFor(response.status, input.platform);
    return facts;
  }
  if (contentType && !/html|xml|text\/plain/i.test(contentType)) {
    await response.body?.cancel().catch(() => {});
    facts.problem = 'That address is a file, not a page.';
    return facts;
  }

  let html = '';
  try {
    html = await readUpTo(response, MAX_HTML_BYTES);
  } catch {
    facts.problem = 'The page stopped sending before it finished.';
    return facts;
  }

  const parsed = parseHtml(html, facts.finalUrl);
  const meta = parsed.meta;
  const nodes = schemaNodes(parsed.jsonLd);

  facts.page = {
    title: clip(meta['og:title'] || parsed.title, 200),
    description: clip(meta['og:description'] || meta.description || meta['twitter:description'], 400),
    siteName: clip(meta['og:site_name'] || meta['application-name'], 120),
    image: clip(meta['og:image'] || meta['twitter:image'], 500),
    canonical: parsed.canonical,
    lang: parsed.lang,
  };

  // A login wall answers 200 with nothing useful in it.
  const loginWall = isWalled(input.platform) && /log ?in|sign ?up|sign ?in|join |security check|just a moment/i.test(parsed.title) && !meta['og:description'];
  if (loginWall) {
    facts.problem = problemFor(403, input.platform);
    return facts;
  }
  facts.readable = true;

  const business = nodes.find(n => typesOf(n).some(t => BUSINESS_TYPE.test(t)) && typeof n.name === 'string');
  if (business) {
    facts.business = {
      name: clip(business.name, 160),
      type: typesOf(business)[0] || '',
      phone: clip(business.telephone, 40),
      address: addressText(business.address),
      email: clip(business.email, 120).replace(/^mailto:/i, ''),
    };
  }

  const rated = nodes.map(n => n.aggregateRating).find(r => r && Number.isFinite(num(r.ratingValue)));
  if (rated) {
    const count = num(rated.reviewCount ?? rated.ratingCount);
    facts.rating = { value: num(rated.ratingValue), count: Number.isFinite(count) ? count : 0, best: Number.isFinite(num(rated.bestRating)) ? num(rated.bestRating) : 5 };
  }

  if (!own) {
    const audience = readAudience(`${facts.page.description} ${facts.page.title}`);
    if (audience) facts.audience = audience;
  }

  const tech = detectTech(html, meta);
  if (tech.length) facts.tech = tech;
  if (parsed.feeds.length) facts.feeds = parsed.feeds;

  const sameAs = nodes.flatMap(n => (Array.isArray(n.sameAs) ? n.sameAs : n.sameAs ? [n.sameAs] : [])).filter((s: unknown): s is string => typeof s === 'string');

  if (own) {
    const profiles = findProfiles(parsed.links, sameAs, siteDomain);
    if (profiles.length) facts.profiles = profiles;
    try {
      const sitemaps = await readSitemapLines(new URL(facts.finalUrl).origin);
      if (sitemaps.length) facts.sitemaps = sitemaps;
    } catch { /* no sitemap list: fine */ }
  } else {
    const links = findLinksToSite(parsed.links, siteDomain);
    if (links.length) facts.linksToSite = links;
  }

  return facts;
}
