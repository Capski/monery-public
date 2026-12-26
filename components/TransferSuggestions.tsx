import { acceptTransferAction, refuseTransferAction } from "@/app/actions";
import { dayName } from "@/lib/dates";
import type { Account, Transaction, TransferSuggestion } from "@/lib/ledger";
import { formatMoney } from "@/lib/money";
import { viewerToday } from "@/lib/viewer";

/** Asks about pairs of entries that look like one transfer between own accounts. */
export async function TransferSuggestions({ suggestions, accounts }: { suggestions: TransferSuggestion[]; accounts: Account[] }) {
  if (!suggestions.length) return null;
  const now = await viewerToday();
  const name = (id: string | null) => accounts.find((account) => account.id === id)?.name;
  const line = (row: Transaction) => [row.merchant || "No name", dayName(row.day, now), row.time].filter(Boolean).join(" · ");
  return (
    <section className="group">
      <h2>{suggestions.length === 1 ? "Is this a transfer?" : "Are these transfers?"}</h2>
      <ul className="list">
        {suggestions.map(({ payment, other }) => {
          const byHand = other.kind === "transfer";
          const from = name(payment.accountId);
          const to = name(byHand ? other.counterAccountId : other.accountId);
          return (
            <li className="suggestion" key={`${payment.id}-${other.id}`}>
              <p className="title"><span>{from} to {to}</span><span>{formatMoney(payment.amount, payment.currency)}</span></p>
              {byHand ? (
                <>
                  <p className="soft small">Is this payment the transfer you added? If so, it is counted twice now.</p>
                  <p className="small">Payment: {line(payment)}</p>
                  <p className="small">You added: {line({ ...other, merchant: other.merchant || "Transfer" })}</p>
                </>
              ) : (
                <>
                  <p className="small">Out of {from}: {line(payment)}</p>
                  <p className="small">Into {to}: {line(other)}</p>
                </>
              )}
              <form>
                <input type="hidden" name="payment" value={payment.id} />
                <input type="hidden" name="other" value={other.id} />
                <button className="button" formAction={acceptTransferAction}>{byHand ? "Yes, count it once" : "Make it a transfer"}</button>
                <button className="quiet" formAction={refuseTransferAction}>No, keep both</button>
              </form>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
