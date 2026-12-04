import Link from 'next/link';

/**
 * Shown when a website has nothing connected for this screen yet. A new
 * website never borrows another customer's numbers: it says what to connect.
 */
export default function NoDataYet({ title, sub, what, steps }: {
  title: string;
  sub: string;
  what: string;
  steps: { label: string; href: string }[];
}) {
  return (
    <div>
      <div style={{ marginBottom: 24 }}>
        <h1 className="section-title" style={{ fontSize: 26 }}>{title}</h1>
        <p className="section-sub">{sub}</p>
      </div>
      <div className="card" style={{ padding: 28, maxWidth: 640 }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>Nothing here yet for this website</div>
        <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6, marginBottom: 16 }}>{what}</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {steps.map(s => (
            <Link key={s.href} href={s.href} className="btn btn-ghost" style={{ fontSize: 12 }}>{s.label} →</Link>
          ))}
        </div>
      </div>
    </div>
  );
}
