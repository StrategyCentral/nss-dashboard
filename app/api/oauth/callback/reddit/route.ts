import { NextRequest } from 'next/server';
import { getDb } from '@/lib/db';
import { checkOAuthCallback, oauthRedirect } from '@/lib/oauth-state';
import { exchangeCode } from '@/lib/reddit/api';
import { ensureSchema, logActivity } from '@/lib/reddit/store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const base = process.env.NEXTAUTH_URL || '';
  const done = (q: string) => oauthRedirect(`${base}/dashboard/reddit/settings?${q}`, 'reddit');

  // Only an admin who started this flow here may finish it (CSRF / account binding guard).
  const guard = await checkOAuthCallback(req, 'reddit');
  if (guard) return done(`error=reddit_${guard}`);

  const { searchParams } = new URL(req.url);
  const code = searchParams.get('code');
  if (searchParams.get('error') || !code) return done('error=reddit_denied');

  try {
    const db = getDb();
    ensureSchema(db);
    const name = await exchangeCode(db, code);
    logActivity(db, 'connect', `Reddit connected as u/${name || 'unknown'}`);
    return done('success=reddit');
  } catch (e: any) {
    console.error('[reddit] oauth', e?.message);
    return done('error=reddit_token');
  }
}
