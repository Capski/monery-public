import type { Metadata } from "next";
import { addAction } from "@/app/actions";
import { Tabs } from "@/components/Tabs";
import { TransactionForm } from "@/components/TransactionForm";
import { requireUser } from "@/lib/auth";
import { listAccounts } from "@/lib/ledger";
import { viewerToday } from "@/lib/viewer";

export const metadata: Metadata = { title: "Add" };

export default async function AddPage() {
  await requireUser();
  const accounts = await listAccounts();
  return (
    <main className="page">
      <h1>Add a transaction</h1>
      <TransactionForm
        accounts={accounts}
        action={addAction}
        // A double tap on Save sends the same id twice, and the second one adds nothing.
        hidden={{ formId: crypto.randomUUID() }}
        values={{
          kind: "spending", direction: "out", accountId: accounts[0].id, amount: "", merchant: "",
          category: "", day: await viewerToday(), note: "", counterAccountId: "", counterAmount: "",
        }}
      />
      <Tabs />
    </main>
  );
}
