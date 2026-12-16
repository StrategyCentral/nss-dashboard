import { useEffect, useState } from 'react';

/**
 * Opening the suite full screen, from inside the ACE Customer Hub's frame.
 *
 * Sign-in pages (Reddit, Google, Meta) refuse to load inside another site's
 * frame, so inside the Hub their Connect buttons open a new tab instead. The
 * new tab has none of the frame's cookies, so it goes through /sso/consume,
 * which fetches a sign-in ticket from the Hub (nobody types a password).
 *
 * ACE staff also carry the website they are working in (?account=). Without
 * it the new tab would open the first website and connect the wrong one.
 * /sso/consume sets that website and takes the parameter off.
 */

/** Adds ?account=<id> to a suite path. The hash, if any, stays at the end. */
export function withAccount(path: string, accountId?: number | null): string {
  if (!accountId) return path;
  const hashAt = path.indexOf('#');
  const base = hashAt === -1 ? path : path.slice(0, hashAt);
  const hash = hashAt === -1 ? '' : path.slice(hashAt);
  return `${base}${base.includes('?') ? '&' : '?'}account=${accountId}${hash}`;
}

/** Opens `path` in a new top-level tab, signed in through the Hub, in the same website. */
export function fullScreenHref(path: string, accountId?: number | null): string {
  return `/sso/consume?next=${encodeURIComponent(withAccount(path, accountId))}`;
}

function inFrame(): boolean {
  try { return window.self !== window.top; } catch { return true; }
}

/**
 * For links that start a sign-in, such as /api/oauth/reddit.
 *
 *   framed          true inside the Hub's frame
 *   signInLink(p)   props for the <a>: a plain link outside a frame; inside one,
 *                   a new tab through the Hub (no href until the website is known)
 */
export function useSignInLinks() {
  const [state, setState] = useState<{ framed: boolean; ready: boolean; accountId: number | null }>(
    { framed: false, ready: true, accountId: null });

  useEffect(() => {
    if (!inFrame()) return;
    setState({ framed: true, ready: false, accountId: null });
    fetch('/api/auth/me')
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null)
      .then(me => setState({ framed: true, ready: true, accountId: me?.platform ? (me?.account?.id ?? null) : null }));
  }, []);

  const signInLink = (path: string): { href?: string; target?: string; rel?: string } =>
    !state.framed
      ? { href: path }
      : { href: state.ready ? fullScreenHref(path, state.accountId) : undefined, target: '_blank', rel: 'noopener noreferrer' };

  return { framed: state.framed, signInLink };
}
