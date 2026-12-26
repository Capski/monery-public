import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { deleteAction, splitTransferAction, updateAction } from "@/app/actions";
import { Tabs } from "@/components/Tabs";
import { TransactionForm } from "@/components/TransactionForm";
import { TransferSuggestions } from "@/components/TransferSuggestions";
import { requireUser } from "@/lib/auth";
import { dayName } from "@/lib/dates";
import { canSplit, getTransaction, listAccounts, listTransferSuggestions } from "@/lib/ledger";
import { formatMoney } from "@/lib/money";
import { plainAmount } from "@/lib/typing";
import { viewerToday } from "@/lib/viewer";

export const metadata: Metadata = { title: "Transaction" };

export default async function TransactionPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const [row, accounts, suggestions] = await Promise.all([
    /^\d{1,15}$/.test(id) ? getTransaction(Number(id)) : null, listAccounts(), listTransferSuggestions(),
  ]);
  if (!row) notFound();
  const account = accounts.find((item) => item.id === row.accountId)!;

  return (
    <main className="page">
      <h1>{row.merchant || (row.kind === "transfer" ? "Transfer" : "Transaction")}</h1>
      <div className="soft">
        <p>
          {account.name} · {dayName(row.day, await viewerToday())}{row.time && `, ${row.time}`} · {row.source === "manual" || row.source === "correction" ? "added by hand" : "arrived automatically"}
        </p>
        {row.confirmed && <p>{accounts.find((item) => item.id === row.counterAccountId)?.name} also reported this transfer. It is counted once.</p>}
        {row.currency !== account.currency && (
          <p>Paid in {row.currency}, so it does not change the {account.currency} balance of {account.name}.</p>
        )}
      </div>
      <TransferSuggestions accounts={accounts}
        suggestions={suggestions.filter(({ payment, other }) => payment.id === row.id || other.id === row.id)} />
      {row.kind === "adjustment" ? (
        <p className="notice">
          This {row.direction === "in" ? "raised" : "lowered"} the balance by {formatMoney(row.amount, row.currency)}. It does not count as income or spending. Delete it to undo it.
        </p>
      ) : (
        <TransactionForm
          accounts={accounts}
          action={updateAction}
          hidden={{ id: String(row.id) }}
          values={{
            kind: row.kind, direction: row.direction, accountId: row.accountId, paidIn: row.source === "manual" ? undefined : row.currency,
            amount: plainAmount(row.amount),
            merchant: row.merchant, category: row.category ?? "", day: row.day, time: row.time ?? "", note: row.note,
            counterAccountId: row.counterAccountId ?? "", counterAmount: row.counterAmount === null ? "" : plainAmount(row.counterAmount),
          }}
        />
      )}
      {canSplit(row) && (
        <details>
          <summary className="quiet">This is not a transfer</summary>
          <form className="stack" action={splitTransferAction}>
            <input type="hidden" name="id" value={row.id} />
            <p>The app joined two entries into this transfer. You can count them separately again, as they were before.</p>
            <button className="button">Yes, split them</button>
          </form>
        </details>
      )}
      <details>
        <summary className="quiet danger">Delete this transaction</summary>
        <form className="stack" action={deleteAction}>
          <input type="hidden" name="id" value={row.id} />
          <p>It leaves your balances and history, and will not come back if the bank email is read again.</p>
          <button className="button">Yes, delete it</button>
        </form>
      </details>
      <Tabs />
    </main>
  );
}
