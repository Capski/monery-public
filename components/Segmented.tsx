import Link from "next/link";

/** A row of choices where one is picked. Each choice is a link. */
export function Segmented({ label, items }: { label: string; items: { href: string; label: string; current: boolean }[] }) {
  return (
    <nav className="segmented" aria-label={label}>
      {items.map((item) => (
        <Link key={item.label} href={item.href} replace scroll={false} aria-current={item.current ? "true" : undefined}>{item.label}</Link>
      ))}
    </nav>
  );
}
