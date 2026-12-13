import { redirect } from 'next/navigation';

export default function RedditPage() {
  redirect('/dashboard/reddit/queue');
}
