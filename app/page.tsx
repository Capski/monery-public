import Link from "next/link";
import { dismissUnreadAction, signOutAction } from "@/app/actions";
import { BankIcon } from "@/components/BankIcon";
import { PageHead } from "@/components/PageHead";
import { Segmented } from "@/components/Segmented";
import { Tabs } from "@/components/Tabs";
import { TransactionList } from "@/components/TransactionList";
import { TransferSuggestions } from "@/components/TransferSuggestions";
import { requireUser } from "@/lib/auth";
import { dayName } from "@/lib/dates";
import { hasSampleData } from "@/lib/db";
import { countUncategorised, listAccounts, listTransactions, listTransferSuggestions, listUnread } from "@/lib/ledger";
import { CURRENCIES, CURRENCY_NAMES, formatMoney, isCurrency } from "@/lib/money";
import { viewerToday } from "@/lib/viewer";

/** One currency at a time: `?c=IDR` shows rupiah. */
export default async function BalancesPage({ searchParams }: { searchParams: Promise<{ c?: string | string[] }> }) {
  await requireUser();
  const asked = (await searchParams).c;
  const currency = isCurrency(asked) ? asked : "HKD";
  const [accounts, recent, uncategorised, unread, now, suggestions] = await Promise.all([
    listAccounts(), listTransactions({ holds: currency, limit: 5 }), countUncategorised(), listUnread(), viewerToday(), listTransferSuggestions(),
  ]);
  const own = accounts.filter((account) => account.currency === currency);
  return (
    <main className="page">
      <PageHead title="Balances" />
      {hasSampleData && <p className="notice sample">These are made-up sample numbers, not your money.</p>}
      <Segmented label="Currency" items={CURRENCIES.map((value) => ({
        href: value === "HKD" ? "/" : `/?c=${value}`, label: CURRENCY_NAMES[value], current: value === currency,
      }))} />
      <div className="total-block">
        <p className="soft label">You have</p>
        <p className="total">{formatMoney(own.reduce((sum, account) => sum + account.balance, 0), currency)}</p>
        {own.some((account) => account.isCredit && account.balance < 0) && <p className="soft small">After what you owe on the card</p>}
      </div>
      <ul className="list accounts">
        {own.map((account) => (
          <li key={account.id}>
            <Link href={`/account/${account.id}`}>
              <BankIcon account={account.id} />
              <span className="name">{account.name}</span>
              <span className="sum">{formatMoney(account.balance, currency)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <TransferSuggestions suggestions={suggestions} accounts={accounts} />
      {unread.length > 0 && (
        <section className="group">
          <h2>Notifications the app could not read</h2>
          <ul className="list">
            {unread.map((message) => (
              <li className="unread" key={message.id}>
                <p className="soft small">{dayName(message.day, now)}{message.time && `, ${message.time}`}</p>
                <p className="body">{message.body}</p>
                <form action={dismissUnreadAction}>
                  <input type="hidden" name="id" value={message.id} />
                  <Link className="quiet" href="/add">Add it by hand</Link>
                  <button className="quiet">Remove this message</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
      {uncategorised > 0 && (
        <Link className="notice" href="/history?category=none">
          <span>{uncategorised === 1 ? "1 payment needs" : `${uncategorised} payments need`} a category</span>
          <span aria-hidden="true">›</span>
        </Link>
      )}
      {recent.rows.length > 0
        ? <TransactionList rows={recent.rows} accounts={accounts} />
        : <p className="empty">Nothing here yet. Open each account to set its balance, or add a transaction.</p>}
      <form className="sign-out" action={signOutAction}><button className="quiet">Sign out</button></form>
      <Tabs />
    </main>
  );
}
