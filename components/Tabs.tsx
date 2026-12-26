"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/Icon";

const TABS = [
  { href: "/", label: "Balances", icon: "wallet" },
  { href: "/history", label: "History", icon: "list" },
  { href: "/spending", label: "Spending", icon: "chart" },
] as const;

export function Tabs() {
  const path = usePathname();
  return (
    <nav className="tabs" aria-label="Main">
      <ul>
        {TABS.map((tab) => (
          <li key={tab.href}>
            <Link href={tab.href} aria-current={path === tab.href ? "page" : undefined}>
              <Icon name={tab.icon} />
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
