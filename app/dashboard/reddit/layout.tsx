import { SectionTabs } from '../_components/SectionTabs';

// Reddit (organic): helpful replies in the subreddits the website's customers
// read, and the website's own community. Every word is approved by a person
// before it is posted. Paid Reddit ads live under Paid Ads → Reddit.
const REDDIT_TABS = [
  { href: '/dashboard/reddit/queue',     icon: '✎', label: 'Queue',     color: '#FF4500' },
  { href: '/dashboard/reddit/threads',   icon: '⌕', label: 'Threads',   color: '#FFCC2A' },
  { href: '/dashboard/reddit/community', icon: '◍', label: 'Community', color: '#a8cf45' },
  { href: '/dashboard/reddit/activity',  icon: '◷', label: 'Activity',  color: '#04aae8' },
  { href: '/dashboard/reddit/settings',  icon: '⚙', label: 'Settings',  color: '#E7258D' },
];

export default function RedditLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <SectionTabs title="Reddit" label="Reddit sections" tabs={REDDIT_TABS} />
      {children}
    </div>
  );
}
