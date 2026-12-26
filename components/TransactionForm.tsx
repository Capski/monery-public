"use client";

import { startTransition, useActionState, useState } from "react";
import type { FormState } from "@/app/actions";
import { AmountInput } from "@/components/AmountInput";
import { categoriesFor } from "@/lib/categories";
import type { Account, Direction, Kind } from "@/lib/ledger";
import type { Currency } from "@/lib/money";

export interface FormValues {
  kind: Exclude<Kind, "adjustment">;
  direction: Direction;
  accountId: string;
  /** Set for a transaction that a bank or the iPhone reported: its currency does not follow the account. */
  paidIn?: Currency;
  amount: string;
  merchant: string;
  category: string;
  day: string;
  /** Left out for a new entry, which gets the time at which it is saved. */
  time?: string;
  note: string;
  counterAccountId: string;
  counterAmount: string;
}

const KINDS = [["spending", "Spending"], ["income", "Income"], ["transfer", "Transfer"]] as const;

export function TransactionForm({ accounts, values, hidden, action }: {
  accounts: Account[];
  values: FormValues;
  hidden: Record<string, string>;
  action: (state: FormState, data: FormData) => Promise<FormState>;
}) {
  const [state, submit, pending] = useActionState(action, {});
  // A refresh brings a new formId. The first one stays, so that a second try of a save adds nothing.
  const [fixed] = useState(hidden);
  const [kind, setKind] = useState(values.kind);
  const [accountId, setAccountId] = useState(values.accountId);
  const [counterId, setCounterId] = useState(values.counterAccountId);

  const account = accounts.find((item) => item.id === accountId)!;
  const counter = accounts.find((item) => item.id === counterId && item.id !== accountId);
  const currency = values.paidIn ?? account.currency;
  const incoming = kind === "transfer" && values.paidIn !== undefined && values.direction === "in";

  return (
    <form
      className="stack"
      // Submitting this way keeps what was typed when there is something to correct.
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => submit(data));
      }}
    >
      {Object.entries(fixed).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <fieldset className="choice">
        <legend hidden>Type</legend>
        {KINDS.map(([value, label]) => (
          <label key={value}>
            <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>

      <label className="field amount">
        <span>Amount in {currency}</span>
        <AmountInput name="amount" currency={currency} placeholder="0" defaultValue={values.amount} />
      </label>

      <label className="field">
        <span>{kind !== "transfer" ? "Account" : incoming ? "To" : "From"}</span>
        <select name="account" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
          {accounts.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.currency})</option>)}
        </select>
      </label>

      {kind === "transfer" && (
        <label className="field">
          <span>{incoming ? "From" : "To"}</span>
          <select name="counter" value={counter?.id ?? ""} onChange={(event) => setCounterId(event.target.value)}>
            <option value="">An account not tracked here</option>
            {accounts.filter((item) => item.id !== accountId).map((item) => (
              <option key={item.id} value={item.id}>{item.name} ({item.currency})</option>
            ))}
          </select>
        </label>
      )}
      {kind === "transfer" && counter && counter.currency !== currency && (
        <label className="field">
          <span>Amount that {incoming ? "left" : "arrived in"} {counter.name}, in {counter.currency}</span>
          <AmountInput name="counterAmount" currency={counter.currency} defaultValue={values.counterAmount} />
        </label>
      )}

      {kind !== "transfer" && (
        <label className="field">
          <span>{kind === "income" ? "Received from" : "Paid to"}</span>
          <input name="merchant" maxLength={200} autoComplete="off" defaultValue={values.merchant} />
        </label>
      )}
      {kind === "transfer" && <input type="hidden" name="merchant" value={values.merchant} />}

      {kind !== "transfer" && (
        <label className="field">
          <span>Category</span>
          <select name="category" key={kind} defaultValue={categoriesFor(kind).includes(values.category) ? values.category : ""}>
            <option value="">{kind === "spending" && "formId" in hidden ? "Choose from the name" : "Not set"}</option>
            {categoriesFor(kind).map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
      )}

      <div className={values.time === undefined ? undefined : "pair"}>
        <label className="field">
          <span>Date</span>
          <input name="day" type="date" required defaultValue={values.day} />
        </label>
        {values.time !== undefined && (
          <label className="field">
            <span>Time</span>
            <input name="time" type="time" defaultValue={values.time} />
          </label>
        )}
      </div>
      <label className="field">
        <span>Note (optional)</span>
        <textarea name="note" maxLength={500} defaultValue={values.note} />
      </label>

      {state.error && <p className="error" role="alert">{state.error}</p>}
      <button className="button" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
    </form>
  );
}
