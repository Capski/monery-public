import Link from "next/link";
import { categoryIcon, Icon } from "@/components/Icon";
import { dayName } from "@/lib/dates";
import type { Account, Transaction } from "@/lib/ledger";
import { formatMoney } from "@/lib/money";
import { viewerToday } from "@/lib/viewer";

/** `viewedFrom` is the account whose page this is, so a transfer shows as money in or out of it. */
export async function TransactionList({ rows, accounts, viewedFrom }: { rows: Transaction[]; accounts: Account[]; viewedFrom?: string }) {
  const now = await viewerToday();
  const days = Map.groupBy(rows, (row) => row.day);
  return [...days].map(([day, items]) => (
    <section className="group" key={day}>
      <h2>{dayName(day, now)}</h2>
      <ul className="list">
        {items.map((row) => (
          <li key={row.id}>
            <Row row={row} accounts={accounts} viewedFrom={viewedFrom} />
          </li>
        ))}
      </ul>
    </section>
  ));
}

function Row({ row, accounts, viewedFrom }: { row: Transaction; accounts: Account[]; viewedFrom?: string }) {
  const find = (id: string | null) => accounts.find((account) => account.id === id);
  const account = find(row.accountId)!;
  const other = find(row.counterAccountId);
  const fromOther = other !== undefined && viewedFrom === other.id;

  const incoming = fromOther ? row.direction === "out" : row.direction === "in";
  const amount = fromOther ? row.counterAmount! : row.amount;
  const currency = fromOther ? other.currency : row.currency;

  const isMove = row.kind === "transfer" && !viewedFrom;
  const [from, to] = row.direction === "out" ? [account, other] : [other, account];
  const name = row.kind === "transfer" && other ? `${from!.name} to ${to!.name}` : row.merchant || "No name";

  const icon = row.kind === "transfer" ? "move" : row.kind === "adjustment" ? "wallet"
    : row.kind === "income" ? "person" : categoryIcon(row.category);
  // Money coming in needs no words for it: the amount is green and starts with a plus.
  const what = row.kind === "transfer" ? "Transfer" : row.kind === "adjustment" ? "Balance only" : row.category;
  const where = !viewedFrom && !(row.kind === "transfer" && other) ? account.name : null;
  const needsCategory = row.kind === "spending" && !row.category;

  return (
    <Link className="row" href={`/tx/${row.id}`}>
      <span className="glyph"><Icon name={icon} /></span>
      <div className="what">
        <p className="name">{name}</p>
        <p className="meta">
          {needsCategory && <span className="todo">Pick a category</span>}
          {needsCategory && where && " · "}
          {[what, where].filter(Boolean).join(" · ")}
        </p>
      </div>
      <div className="figures">
        <p className={`sum ${isMove ? "moved" : incoming ? "in" : ""}`}>
          {isMove ? "" : incoming ? "+" : "\u2212"}
          {formatMoney(amount, currency)}
        </p>
        {row.time && <p className="meta">{row.time}</p>}
      </div>
    </Link>
  );
}
