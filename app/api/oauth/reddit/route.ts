import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { newOAuthState, setOAuthStateCookie } from '@/lib/oauth-state';
import { authorizeUrl, redditApp } from '@/lib/reddit/api';

export const dynamic = 'force-dynamic';

/** Start the Reddit sign-in for the website on screen. The person signs in on reddit.com; no password reaches the suite. */
export async function GET() {
  const session = await getSession();
  if (!session || session.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const base = process.env.NEXTAUTH_URL || '';
  const app = redditApp(getDb());
  if (!app) return NextResponse.redirect(`${base}/admin/connections?error=reddit_app`);
  const state = newOAuthState();
  return setOAuthStateCookie(NextResponse.redirect(authorizeUrl(app, state)), 'reddit', state);
}
