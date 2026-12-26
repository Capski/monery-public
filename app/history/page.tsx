import type { Metadata } from "next";
import Link from "next/link";
import { FilterForm } from "@/components/FilterForm";
import { PageHead } from "@/components/PageHead";
import { Segmented } from "@/components/Segmented";
import { Tabs } from "@/components/Tabs";
import { TransactionList } from "@/components/TransactionList";
import { requireUser } from "@/lib/auth";
import { isMonth, monthName, shiftMonth } from "@/lib/dates";
import { listAccounts, listTransactions, monthTotals } from "@/lib/ledger";
import { CURRENCIES, CURRENCY_NAMES, formatMoney, isCurrency } from "@/lib/money";
import { viewerToday } from "@/lib/viewer";

export const metadata: Metadata = { title: "History" };

const PAGE = 100;

export default async function HistoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const params = await searchParams;
  const get = (name: string) => (typeof params[name] === "string" ? params[name] : "");
  const current = { account: get("account"), month: isMonth(get("month")) ? get("month") : "", category: get("category"), q: get("q") };
  const way = get("way") === "in" ? "in" : get("way") === "out" ? "out" : undefined;
  const currency = isCurrency(get("currency")) ? (get("currency") as "HKD" | "IDR") : undefined;
  const limit = Math.min(Math.max(Math.trunc(Number(get("show"))) || PAGE, PAGE), 5000);

  const [accounts, { rows, more }] = await Promise.all([
    listAccounts(),
    listTransactions({
      account: current.account || undefined, month: current.month || undefined, category: current.category || undefined,
      search: current.q || undefined, currency, way, limit,
    }),
  ]);
  const thisMonth = (await viewerToday()).slice(0, 7);
  const months = Array.from({ length: 24 }, (_, index) => shiftMonth(thisMonth, -index));
  if (current.month && !months.includes(current.month)) months.push(current.month);
  const link = (extra: Record<string, string>) =>
    `/history?${new URLSearchParams(Object.entries({ ...current, currency: currency ?? "", way: way ?? "", ...extra }).filter(([, value]) => value))}`;

  const totalsMonth = current.month || thisMonth;
  const totals = await monthTotals(totalsMonth);
  const plain = (minor: number, unit: "HKD" | "IDR") => formatMoney(minor, unit).replace(/HK\$|Rp/, "");

  return (
    <main className="page">
      <PageHead title="History" />
      <Segmented label="Money in or out" items={([["All", undefined], ["In", "in"], ["Out", "out"]] as const).map(([label, value]) => ({
        href: link({ way: value ?? "" }), label, current: value === way,
      }))} />
      <FilterForm
        key={JSON.stringify(current)}
        accounts={accounts.map(({ id, name }) => ({ id, name }))}
        months={months.map((value) => ({ value, label: monthName(value) }))}
        current={current}
        way={way}
      />
      {currency && (
        <p className="notice">Only {CURRENCY_NAMES[currency]} is shown. <Link className="quiet" href={link({ currency: "" })}>Show both currencies</Link></p>
      )}
      <table className="month-totals">
        <thead>
          <tr><th scope="col">{monthName(totalsMonth).split(" ")[0]}</th><th scope="col">In</th><th scope="col">Out</th></tr>
        </thead>
        <tbody>
          {CURRENCIES.map((unit) => {
            const total = totals.find((item) => item.currency === unit);
            return (
              <tr key={unit}>
                <th scope="row">{CURRENCY_NAMES[unit]}</th>
                <td className="in">{plain(total?.in ?? 0, unit)}</td>
                <td>{plain(total?.out ?? 0, unit)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length > 0 ? <TransactionList rows={rows} accounts={accounts} /> : <p className="empty">Nothing matches.</p>}
      {more && <Link className="quiet" scroll={false} href={link({ show: String(limit + PAGE) })}>Show older</Link>}
      <Tabs />
    </main>
  );
}
