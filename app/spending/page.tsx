import type { Metadata } from "next";
import Link from "next/link";
import { categoryIcon, Icon } from "@/components/Icon";
import { PageHead } from "@/components/PageHead";
import { Segmented } from "@/components/Segmented";
import { Tabs } from "@/components/Tabs";
import { requireUser } from "@/lib/auth";
import { NO_CATEGORY_VALUE } from "@/lib/categories";
import { isMonth, monthName, shiftMonth } from "@/lib/dates";
import { spendingByCategory } from "@/lib/ledger";
import { CURRENCIES, CURRENCY_NAMES, formatMoney, isCurrency } from "@/lib/money";
import { viewerToday } from "@/lib/viewer";

export const metadata: Metadata = { title: "Spending" };

export default async function SpendingPage({ searchParams }: { searchParams: Promise<{ month?: string | string[]; c?: string | string[] }> }) {
  await requireUser();
  const { month: asked, c } = await searchParams;
  const currency = isCurrency(c) ? c : "HKD";
  const inCurrency = currency === "HKD" ? "" : `&c=${currency}`;
  const thisMonth = (await viewerToday()).slice(0, 7);
  const month = isMonth(asked) ? asked : thisMonth;
  const rows = (await spendingByCategory(month)).filter((row) => row.currency === currency);
  const largest = rows[0]?.total ?? 0;

  return (
    <main className="page">
      <PageHead title="Spending" />
      <Segmented label="Currency" items={CURRENCIES.map((value) => ({
        href: `/spending?month=${month}${value === "HKD" ? "" : `&c=${value}`}`, label: CURRENCY_NAMES[value], current: value === currency,
      }))} />
      <nav className="month" aria-label="Month">
        <Link href={`/spending?month=${shiftMonth(month, -1)}${inCurrency}`} aria-label="Previous month">‹</Link>
        <span className="label">{monthName(month)}</span>
        {month < thisMonth
          ? <Link href={`/spending?month=${shiftMonth(month, 1)}${inCurrency}`} aria-label="Next month">›</Link>
          : <span aria-hidden="true">›</span>}
      </nav>
      <div className="total-block">
        <p className="soft label">Spent this month</p>
        <p className="total">{formatMoney(rows.reduce((sum, row) => sum + row.total, 0), currency)}</p>
      </div>
      {rows.length > 0 && (
        <ul className="list spend">
          {rows.map((row) => (
            <li key={row.category}>
              <Link href={`/history?${new URLSearchParams({ month, currency, category: row.category ?? NO_CATEGORY_VALUE })}`}>
                <span className="glyph"><Icon name={categoryIcon(row.category)} /></span>
                <span>{row.category ?? "No category yet"} <span className="soft small">{row.count}×</span></span>
                <span className="sum">{formatMoney(row.total, currency)}</span>
                <span className="track" aria-hidden="true">
                  <span className="bar" style={{ width: `${(row.total / largest) * 100}%` }} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="soft small">Transfers between your own accounts, including Octopus top-ups, are not counted.</p>
      <Tabs />
    </main>
  );
}
