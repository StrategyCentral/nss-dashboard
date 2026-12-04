/**
 * Send what a scan learned to the parts of the suite that use it.
 *
 * One writer per 'live' row in routes.ts that writes outside project_assets,
 * with the same id. Each writer returns a short plain-English line saying what
 * it did (kept in project_assets.routed_json and shown on the asset), or ''
 * when there was nothing to do.
 *
 * Rules every writer keeps:
 *   - never overwrite something a person set by hand
 *   - never add the same thing twice
 *   - only spend money when the caller said so (pullBacklinks)
 *
 * Must run inside the request that asked for the scan: the database is picked
 * from the signed-in user's account.
 */
import { getDb } from '../db';
import { getAccount, updateAccount } from '../account';
import { DataForSeoError, backlinkProfile, cleanDomain, isDataForSeoConfigured } from '../dataforseo';
import { findFreshLookup, saveLookup } from '../seo-store';
import { hostOf, isOwnHost } from './kinds';
import type { Facts } from './scan';
import { addSuggestions, type AssetRow, type Routed } from './store';
import { addStoreFromAsset } from '../stores';
import { ASSET_SHOP_TO_STORE } from '../store-platforms';

const BACKLINK_ROWS = 100;

export interface ApplyOptions {
  siteDomain: string;
  /** Pay for the DataForSEO backlink profile when no fresh copy is saved. */
  pullBacklinks: boolean;
  createdBy: string;
}

/** The first website asset becomes the project's domain when none is set. */
function siteDomainRoute(asset: AssetRow): string {
  if (asset.kind !== 'website') return '';
  const account = getAccount();
  if (account.domain) return '';
  updateAccount(account.id, account.name, asset.host);
  return `Set ${asset.host} as this project's domain.`;
}

/** Links on someone else's page that point at the site go into the Link Monitor. */
function linksToSiteRoute(asset: AssetRow, facts: Facts): string {
  const links = facts.linksToSite || [];
  if (!links.length) return '';
  const db = getDb();
  const exists = db.prepare('SELECT id FROM backlinks WHERE source_url = ? AND target_url = ?');
  const insert = db.prepare('INSERT INTO backlinks (source_url, target_url, anchor_text, notes) VALUES (?,?,?,?)');
  let added = 0;
  for (const link of links) {
    if (exists.get(asset.url, link.href)) continue;
    insert.run(asset.url, link.href, link.anchor || null, `Found by Project Assets${link.nofollow ? ' (nofollow)' : ''}`);
    added++;
  }
  const total = links.length;
  if (!added) return `${total} link${total === 1 ? '' : 's'} to the site, already in the Link Monitor.`;
  return `Added ${added} link${added === 1 ? '' : 's'} to the Link Monitor.`;
}

/** Profile links found on the site are offered as suggestions. */
function profilesFoundRoute(asset: AssetRow, facts: Facts, siteDomain: string): string {
  const profiles = facts.profiles || [];
  if (!profiles.length) return '';
  const added = addSuggestions(asset.id, profiles, siteDomain);
  return added ? `Found ${added} new profile${added === 1 ? '' : 's'} on this page. See "Found on your site".` : '';
}

/** The paid backlink profile for a domain the business owns. A copy under 7 days old is free. */
async function backlinkProfileRoute(asset: AssetRow, facts: Facts, opts: ApplyOptions): Promise<string> {
  const ownDomain = asset.kind === 'website' || isOwnHost(asset.host, opts.siteDomain);
  // A shop or blog on someone else's platform (etsy.com, substack.com) has no domain of its own to look up.
  if (!ownDomain || !['website', 'blog', 'shop'].includes(asset.kind)) return '';
  if (asset.platform && asset.platform !== 'own-site') return '';
  // A subdomain is covered by its parent domain's profile.
  const domain = cleanDomain(isOwnHost(asset.host, opts.siteDomain) ? hostOf(opts.siteDomain) : asset.host);
  if (!domain) return '';

  const saved = findFreshLookup('backlinks', domain, 0);
  if (saved) {
    const s = saved.result?.summary;
    facts.backlinks = {
      rank: s?.rank ?? null, backlinks: s?.backlinks ?? 0, referringDomains: s?.referringDomains ?? 0,
      spamScore: s?.spamScore ?? null, lookupId: saved.row.id, cached: true, costUsd: 0,
    };
    return `Backlink profile for ${domain} is in Research (saved copy, no charge).`;
  }
  if (!opts.pullBacklinks) return '';
  // A blog or shop on the same domain shares the website's profile; only the website asset pays for it,
  // so three assets scanned side by side never buy the same lookup three times.
  if (asset.kind !== 'website') return '';
  if (!isDataForSeoConfigured()) return 'Backlinks not pulled: DataForSEO is not connected (Settings → Connections).';

  try {
    const { costUsd, ...profile } = await backlinkProfile(domain, BACKLINK_ROWS);
    const lookup = saveLookup({
      kind: 'backlinks', query: domain, locationCode: 0, result: profile,
      rowCount: profile.referringDomains.length, costUsd, createdBy: opts.createdBy,
    });
    const s = profile.summary;
    facts.backlinks = {
      rank: s?.rank ?? null, backlinks: s?.backlinks ?? 0, referringDomains: s?.referringDomains ?? 0,
      spamScore: s?.spamScore ?? null, lookupId: lookup.id, cached: false, costUsd,
    };
    return `Pulled the backlink profile for ${domain} into Research (US$${costUsd.toFixed(2)}).`;
  } catch (e: any) {
    if (e instanceof DataForSeoError) return `Backlinks not pulled: ${e.message}`;
    console.error('[assets backlinks]', e);
    return 'Backlinks not pulled: the lookup failed.';
  }
}

/** A shop on a known selling platform becomes a store under Ecommerce → Stores, once. */
function shopToStoresRoute(asset: AssetRow): string {
  if (asset.kind !== 'shop' || asset.state !== 'active') return '';
  const key = ASSET_SHOP_TO_STORE[asset.platform];
  if (!key) return '';
  const out = addStoreFromAsset(key, asset.url, asset.handle);
  return out === 'added' ? 'Added to Ecommerce → Stores.' : out === 'exists' ? 'Already under Ecommerce → Stores.' : '';
}

/**
 * Run every live route for one scanned asset. A writer that throws is logged
 * and skipped, so one bad route never loses the scan.
 */
export async function applyRoutes(asset: AssetRow, facts: Facts, opts: ApplyOptions): Promise<Routed> {
  const routed: Routed = {};
  const run = async (id: string, writer: () => string | Promise<string>) => {
    try {
      const line = await writer();
      if (line) routed[id] = line;
    } catch (e) {
      console.error(`[assets route ${id}]`, e);
    }
  };

  await run('site-domain', () => siteDomainRoute(asset));
  await run('shop-to-stores', () => shopToStoresRoute(asset));
  if (facts.readable) {
    await run('links-to-site', () => linksToSiteRoute(asset, facts));
    await run('profiles-found', () => profilesFoundRoute(asset, facts, opts.siteDomain));
  }
  // The backlink profile does not need the page itself to be readable.
  await run('backlink-profile', () => backlinkProfileRoute(asset, facts, opts));
  return routed;
}
