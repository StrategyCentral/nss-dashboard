/**
 * Runs once when the server starts. Starts the Reddit Engine's timer
 * (lib/reddit/jobs.ts) in production only; REDDIT_SCHEDULER=off turns it off.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NODE_ENV === 'production') {
    const { startRedditScheduler } = await import('./lib/reddit/jobs');
    startRedditScheduler();
  }
}
