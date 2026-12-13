/**
 * THE DATA MAP. One list that says, for every fact the suite learns about a
 * project asset, where that fact goes.
 *
 * This is the single place to change when a feature is added or moved:
 *   1. A new fact the scan can read   -> add it to Facts in scan.ts, then a row here.
 *   2. A new area that wants a fact   -> add a row here; if it writes to a table,
 *                                        add the writer with the same id in apply.ts.
 *   3. A planned idea, not built yet  -> add a row with status 'planned' so it is
 *                                        on the map before any code exists.
 *
 * Settings -> Project Assets -> "Where the data goes" shows this list as is,
 * so the page can never disagree with the code. The written version, with the
 * reasons and the open ideas, is the vault note
 * PROJECTS/ACE BUSINESS SUITE/Apps & Services/ACE MARKETING SUITE/data-routing-map.md.
 *
 * No server imports here: pages read it too.
 */
import type { AssetKind } from './kinds';

export type RouteStatus = 'live' | 'hint' | 'planned';

export interface DataRoute {
  /** Stable name. apply.ts has a writer with the same id for every 'live' row that writes outside project_assets. */
  id: string;
  /** What was learned. */
  fact: string;
  /** Which asset kinds it is read from. */
  from: AssetKind[];
  /** Where it shows up, in the words on the menu. */
  to: string;
  /** The page to open. */
  href: string;
  /** The table (and column) it is kept in. */
  store: string;
  /** The rule, in one or two plain sentences. */
  rule: string;
  /**
   * live    written automatically on every scan
   * hint    the suite points at the next step but a person finishes it
   * planned on the map, not built
   */
  status: RouteStatus;
}

const ALL: AssetKind[] = ['website', 'social', 'gmb', 'review', 'blog', 'shop', 'parasite', 'other'];
const OWN: AssetKind[] = ['website', 'blog', 'shop'];
const OFFSITE: AssetKind[] = ['social', 'gmb', 'review', 'blog', 'shop', 'parasite', 'other'];

export const DATA_ROUTES: DataRoute[] = [
  // ── Live: written on every scan ────────────────────────────────────────────
  {
    id: 'asset-record', fact: 'The address, what kind it is, the platform and the account name', from: ALL,
    to: 'Settings → Project Assets', href: '/admin/assets', store: 'project_assets',
    rule: 'Every address added through Add website or Project Assets is kept once per website. The kind and platform are worked out from the address and can be changed by hand.',
    status: 'live',
  },
  {
    id: 'page-facts', fact: 'Page title, description, image, business name, phone, address, what the site is built on', from: ALL,
    to: 'Settings → Project Assets', href: '/admin/assets', store: 'project_assets.facts_json',
    rule: 'Read from the page itself (title, meta tags, Open Graph, schema.org data). Kept with the asset and replaced on every rescan.',
    status: 'live',
  },
  {
    id: 'site-domain', fact: 'The main website address', from: ['website'],
    to: 'Website switcher and every SEO tool', href: '/admin/customers', store: 'accounts.domain',
    rule: 'The first website asset becomes the project\'s domain when none is set. The SEO tools prefill from it. An existing domain is never overwritten.',
    status: 'live',
  },
  {
    id: 'links-to-site', fact: 'Links on the asset that point at the website', from: OFFSITE,
    to: 'SEO → Link Monitor', href: '/dashboard/seo', store: 'backlinks',
    rule: 'Each link found on a profile, review page, blog, shop or parasite page that points at the project\'s domain is added to the Link Monitor (once per page and target), so it is checked from then on.',
    status: 'live',
  },
  {
    id: 'backlink-profile', fact: 'Backlink profile: totals, referring domains, anchors', from: OWN,
    to: 'SEO → Research → Backlinks', href: '/dashboard/seo', store: 'seo_lookups (kind backlinks)',
    rule: 'Pulled from DataForSEO for each domain the business owns, about US$0.10 per domain, when the website asset is scanned. A blog or shop on the same domain reuses that copy and never pays again. A copy newer than 7 days is reused for free. Skipped when DataForSEO is not connected or the box is unticked.',
    status: 'live',
  },
  {
    id: 'profiles-found', fact: 'Social, review and Google Business links found on the site', from: OWN,
    to: 'Settings → Project Assets → Found on your site', href: '/admin/assets', store: 'project_assets (state suggested)',
    rule: 'Profile links in the site\'s pages and its schema.org sameAs list are offered as suggestions. Nothing is added or scanned until someone accepts it.',
    status: 'live',
  },
  {
    id: 'rating', fact: 'Star rating and number of reviews', from: ['review', 'gmb', 'shop', 'website'],
    to: 'Settings → Project Assets → Trust', href: '/admin/assets', store: 'project_assets.facts_json (rating)',
    rule: 'Read from the page\'s schema.org rating when the platform publishes one. Shown beside the asset and in the Trust total.',
    status: 'live',
  },
  {
    id: 'audience', fact: 'Followers, subscribers or members', from: ['social', 'parasite', 'review', 'gmb', 'other'],
    to: 'Settings → Project Assets', href: '/admin/assets', store: 'project_assets.facts_json (audience)',
    rule: 'Read from the profile\'s own public description when the platform prints the number there (Facebook does; most others hide it). Shown beside the asset.',
    status: 'live',
  },
  {
    id: 'feeds-and-sitemaps', fact: 'RSS feeds and sitemaps', from: OWN,
    to: 'Settings → Project Assets', href: '/admin/assets', store: 'project_assets.facts_json (feeds, sitemaps)',
    rule: 'Feed links from the page and sitemap lines from robots.txt are kept with the asset for the tools below to use.',
    status: 'live',
  },

  // ── Hints: the suite points, a person finishes ─────────────────────────────
  {
    id: 'shop-to-stores', fact: 'A shop on a selling platform: Etsy, Amazon, eBay, Gumroad, Whop, Shopify, Big Cartel, Redbubble', from: ['shop'],
    to: 'Ecommerce → Stores', href: '/dashboard/ecommerce/stores', store: 'stores',
    rule: 'A shop address on a known selling platform is added to Stores as a live store, once per address. A store already there on the same platform with no address gets the address instead. Nothing a person set is changed.',
    status: 'live',
  },
  {
    id: 'store-connection', fact: 'The shop runs on WooCommerce or Shopify', from: ['shop', 'website'],
    to: 'Settings → Connections', href: '/admin/connections', store: 'api_keys (woocommerce_*)',
    rule: 'The suite cannot read orders without keys, so it shows "connect the store" on the asset. The store address is not saved for you: it also changes which domain the SEO tools use.',
    status: 'hint',
  },
  {
    id: 'site-audit', fact: 'A website or blog the business owns', from: ['website', 'blog'],
    to: 'SEO → Site Audit', href: '/dashboard/seo', store: 'seo_audits',
    rule: 'An audit crawls up to 300 pages and takes minutes, so it is offered as the next step, not run on its own.',
    status: 'hint',
  },
  {
    id: 'rank-tracking', fact: 'A website the business owns', from: ['website'],
    to: 'SEO → Rank Tracker', href: '/dashboard/seo', store: 'seo_tracked_keywords',
    rule: 'Keywords are a choice, and every check costs money, so the suite offers the tracker and does not pick keywords itself.',
    status: 'hint',
  },
  {
    id: 'reddit-community', fact: 'A Reddit community (r/name) the business runs', from: ['social'],
    to: 'Reddit → Settings → Your community', href: '/dashboard/reddit/settings', store: 'reddit_settings.owned_subreddit',
    rule: 'An r/ address saved as an asset is offered as the website\'s own community on Reddit → Settings. A person confirms it, and the connected Reddit account must moderate it.',
    status: 'hint',
  },

  // ── Planned: on the map, not built ─────────────────────────────────────────
  {
    id: 'youtube-channel', fact: 'A YouTube channel', from: ['social'],
    to: 'Tube Stats', href: '/dashboard/tube-stats', store: 'Tube Stats app',
    rule: 'Hand the channel to Tube Stats so it is tracked without typing it in again.',
    status: 'planned',
  },
  {
    id: 'social-profiles', fact: 'Social profiles', from: ['social'],
    to: 'Influence', href: '/dashboard/influence', store: 'Influence app',
    rule: 'Hand the profiles to Influence as the brand\'s own accounts. Follower counts need each platform\'s API: most refuse automatic readers.',
    status: 'planned',
  },
  {
    id: 'gmb-local', fact: 'Google Business Profile', from: ['gmb'],
    to: 'SEO → Local', href: '/dashboard/seo', store: 'not built',
    rule: 'Rating, review count, categories and map rank need the Google Business Profile API or a paid maps lookup. Until then the link is kept and nothing else.',
    status: 'planned',
  },
  {
    id: 'trust-overview', fact: 'Ratings across every review site', from: ['review', 'gmb'],
    to: 'Overview', href: '/dashboard', store: 'project_assets.facts_json (rating)',
    rule: 'One trust tile on the Overview: average rating and total reviews, with the change since last month.',
    status: 'planned',
  },
  {
    id: 'blog-posts', fact: 'New posts in a blog feed', from: ['blog', 'website'],
    to: 'Timeline', href: '/dashboard/timeline', store: 'timeline_events',
    rule: 'Each new post in the RSS feed becomes a Timeline event, so content shows beside traffic and sales.',
    status: 'planned',
  },
  {
    id: 'product-feed', fact: 'A product feed on the shop', from: ['shop'],
    to: 'Ecommerce → Product Feeds', href: '/dashboard/ecommerce', store: 'product_feeds',
    rule: 'Find the shop\'s product feed and add it to Product Feeds for checking.',
    status: 'planned',
  },
  {
    id: 'parasite-ranks', fact: 'Parasite pages', from: ['parasite'],
    to: 'SEO → Rank Tracker', href: '/dashboard/seo', store: 'seo_tracked_keywords',
    rule: 'Track the keywords each parasite page ranks for, the same way the main site is tracked.',
    status: 'planned',
  },
];

export function routesFor(kind: AssetKind): DataRoute[] {
  return DATA_ROUTES.filter(r => r.from.includes(kind));
}
