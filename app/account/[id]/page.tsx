import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { correctBalanceAction } from "@/app/actions";
import { AmountInput } from "@/components/AmountInput";
import { BankIcon } from "@/components/BankIcon";
import { SimpleForm } from "@/components/SimpleForm";
import { Tabs } from "@/components/Tabs";
import { TransactionList } from "@/components/TransactionList";
import { requireUser } from "@/lib/auth";
import { dayName } from "@/lib/dates";
import { lastReportedBalance, listAccounts, listTransactions } from "@/lib/ledger";
import { formatMoney } from "@/lib/money";
import { viewerToday } from "@/lib/viewer";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const accounts = await listAccounts();
  const account = accounts.find((item) => item.id === id);
  if (!account) notFound();
  const [{ rows, more }, reported] = await Promise.all([listTransactions({ account: id, limit: 30 }), lastReportedBalance(id)]);

  return (
    <main className="page">
      <section className="total-block">
        <div className="title"><BankIcon account={account.id} /><h1>{account.name}</h1></div>
        <p className="total">{formatMoney(account.balance, account.currency)}</p>
      </section>
      {reported && (
        <p className="notice">
          {account.name} last reported {formatMoney(reported.balance, account.currency)} ({dayName(reported.day, await viewerToday())}{reported.time && `, ${reported.time}`}).
        </p>
      )}
      <details className="notice">
        <summary>Set the real balance</summary>
        <SimpleForm action={correctBalanceAction} button="Set balance" busy="Saving…">
          <input type="hidden" name="account" value={account.id} />
          <p className="soft small">
            Use this the first time, or when the app and the real balance differ. The difference is added as a correction, which does not count as spending or income.
          </p>
          {account.isCredit && (
            <label className="field">
              <span>On this card</span>
              <select name="side" defaultValue="owed">
                <option value="owed">I owe money (negative)</option>
                <option value="extra">I paid in extra (positive)</option>
              </select>
            </label>
          )}
          <label className="field">
            <span>{account.isCredit ? "Amount now, including purchases not billed yet" : "Balance now"}, in {account.currency}</span>
            <AmountInput name="balance" currency={account.currency} />
          </label>
        </SimpleForm>
      </details>
      {rows.length > 0 ? <TransactionList rows={rows} accounts={accounts} viewedFrom={id} /> : <p className="empty">No transactions yet.</p>}
      {more && <Link className="quiet" href={`/history?account=${id}`}>See all in History</Link>}
      <Tabs />
    </main>
  );
}
