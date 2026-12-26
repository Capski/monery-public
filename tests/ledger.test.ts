import { beforeEach, expect, it } from "vitest";
import { db } from "@/lib/db";
import { checkOctopus } from "@/lib/ingest";
import {
  acceptTransfer, addManual, correctBalance, deleteTransaction, dismissUnread, getTransaction, ingest, keepUnread, lastReportedBalance, listAccounts, listTransactions, listTransferSuggestions, listUnread, monthTotals, refuseTransfer, splitTransfer, spendingByCategory,
  updateTransaction, type PostedTransaction,
} from "@/lib/ledger";

let next = 0;
const post = (change: Partial<PostedTransaction>) =>
  ingest({
    source: "hsbc_hk", externalId: `t${next++}`, day: "2026-12-10", time: "10:00", amount: 10000, currency: "HKD",
    merchant: "Shop", direction: "out", ...change,
  });
const balance = async (id: string) => (await listAccounts()).find((a) => a.id === id)!.balance;
const spent = async () => (await spendingByCategory("2026-12")).reduce((sum, row) => sum + row.total, 0);
const bankTopUp = { merchant: "OCTOPUS CARDS LTD", amount: 50000 };
const octopusTopUp = { source: "octopus", merchant: "Octopus top-up", amount: 50000, direction: "in" as const, day: "2026-12-11" };

beforeEach(async () => {
  await (await db()).query("truncate transactions restart identity cascade");
});

it("adds a repeated id only once, even when posted at the same time", async () => {
  const results = await Promise.all([1, 2, 3].map(() => post({ externalId: "same" })));
  expect(results.map((r) => r.status).sort()).toEqual(["added", "duplicate", "duplicate"]);
  expect(await balance("hsbc_hk")).toBe(-10000);
});

const cardBill = { merchant: "HSBC Visa Gold credit card", amount: 80000 };
const cardPaid = { source: "hsbc_visa", merchant: "PAYMENT - THANK YOU", amount: 80000, direction: "in" as const, day: "2026-12-11" };

it.each([["bank first", [cardBill, cardPaid]], ["card first", [cardPaid, cardBill]], ["bank only", [cardBill]]])(
  "counts a card purchase as spending and its bill as a transfer, %s", async (_name, posts) => {
    await post({ source: "hsbc_visa", amount: 80000 });
    expect([await balance("hsbc_hk"), await balance("hsbc_visa"), await spent()]).toEqual([0, -80000, 80000]);
    for (const p of posts) await post(p);
    expect([await balance("hsbc_hk"), await balance("hsbc_visa"), await spent()]).toEqual([-80000, 0, 80000]);
  });

it("counts a payment to another bank's card as spending", async () => {
  await post({ merchant: "Citibank credit card" });
  expect([await balance("hsbc_visa"), await spent()]).toEqual([0, 10000]);
});

it("treats a top-up charged to the card as a transfer, and a refund to the card as income", async () => {
  await post({ ...bankTopUp, source: "hsbc_visa" });
  expect([await balance("hsbc_visa"), await balance("octopus"), await spent()]).toEqual([-50000, 50000, 0]);
  const { id } = await post({ source: "hsbc_visa", direction: "in", merchant: "UNIQLO" });
  expect(await getTransaction(id)).toMatchObject({ kind: "income", category: "Refund" });
});

it("does not tie a top-up to a card bill of the same amount", async () => {
  await post({ ...cardBill, amount: 50000 });
  await post(octopusTopUp);
  // The bill paid the card 500, and the top-up took it out again.
  expect([await balance("hsbc_visa"), await balance("octopus")]).toEqual([0, 50000]);
});

it("moves a reported payment to another account and still skips its repeat", async () => {
  const { id } = await post({ externalId: "move" });
  await updateTransaction(id, {
    accountId: "hsbc_visa", day: "2026-12-10", amount: 10000, kind: "spending", category: null, merchant: "Shop", note: "",
    counterAccountId: null, counterAmount: null,
  }, "HKD", "out");
  expect((await post({ externalId: "move" })).status).toBe("duplicate");
  expect([await balance("hsbc_hk"), await balance("hsbc_visa")]).toEqual([0, -10000]);
});

const cardTopUp = { ...bankTopUp, source: "hsbc_visa" };
const topUpBalances = async () => [await balance("hsbc_visa"), await balance("hsbc_hk"), await balance("octopus"), await spent()];

it.each([["no email", []], ["email first", [cardTopUp]], ["email last", [cardTopUp]]])(
  "takes an Octopus top-up from the Visa Gold Card once, %s", async (order, emails) => {
    if (order === "email first") for (const email of emails) await post(email);
    await post(octopusTopUp);
    if (order === "email last") for (const email of emails) await post(email);
    expect(await topUpBalances()).toEqual([-50000, 0, 50000, 0]);
    expect((await listTransactions({ limit: 10 })).rows).toHaveLength(1);
  });

it("takes a top-up from HSBC One once its email says so", async () => {
  await post(octopusTopUp);
  await post(bankTopUp);
  expect(await topUpBalances()).toEqual([0, -50000, 50000, 0]);
});

it("ties two equal top-ups to their own payers, whichever email comes first", async () => {
  await post(octopusTopUp);
  await post(octopusTopUp);
  await post(bankTopUp);
  expect(await topUpBalances()).toEqual([-50000, -50000, 100000, 0]);
  await post(cardTopUp);
  expect(await topUpBalances()).toEqual([-50000, -50000, 100000, 0]);
});

it("keeps the account chosen by hand for a top-up, and still counts its email once", async () => {
  const { id } = await post(octopusTopUp);
  await updateTransaction(id, {
    accountId: "octopus", day: "2026-12-11", amount: 50000, kind: "transfer", category: null, merchant: "Octopus top-up", note: "",
    counterAccountId: "hsbc_hk", counterAmount: 50000,
  }, "HKD", "in");
  expect(await topUpBalances()).toEqual([0, -50000, 50000, 0]);
  await post(bankTopUp);
  expect(await topUpBalances()).toEqual([0, -50000, 50000, 0]);
});

it("keeps the Octopus balance in step with a run of notifications", async () => {
  await correctBalance("octopus", 6000, { day: "2026-12-02", time: null });
  const run = [
    ["03T08:10", "HK$4.50 Purchase", "HK$55.50"], ["03T09:20", "HK$2.00 Purchase", "HK$53.50"], ["03T09:20", "HK$2.00 Purchase", "HK$51.50"],
    ["04T13:15", "HK$7.20 for Train", "HK$44.30"], ["04T18:30", "HK$7.20 for Train", "HK$37.10"],
    ["05T12:00", "HK$45.00 Purchase", "-HK$7.90"], ["05T12:02", "+HK$150.00 Credit", "HK$142.10"], ["05T12:05", "HK$6.50 Purchase", "HK$135.60"],
  ];
  for (const [when, subtitle, left] of [...run, ...run]) {
    const checked = checkOctopus({ date: `2026-12-${when}:00+08:00`, title: "Octopus", subtitle, body: `Your new balance is ${left}.` });
    if (checked.ok !== true) throw new Error(subtitle);
    await ingest(checked.value);
  }
  expect([await balance("octopus"), (await lastReportedBalance("octopus"))?.balance, await spent()]).toEqual([13560, 13560, 7440]);
});

it("does not copy a category between payments that have no shop name", async () => {
  const unnamed = { source: "octopus", merchant: "Octopus payment" };
  const { id } = await post(unnamed);
  await updateTransaction(id, {
    accountId: "octopus", day: "2026-12-10", amount: 10000, kind: "spending", category: "Groceries", merchant: "Octopus payment", note: "",
    counterAccountId: null, counterAmount: null,
  }, "HKD", "out");
  expect((await getTransaction((await post(unnamed)).id))?.category).toBeNull();
});

it("allows the same id from two banks", async () => {
  await post({ externalId: "1" });
  expect((await post({ externalId: "1", source: "bca", currency: "IDR" })).status).toBe("added");
});

it("does not bring back a deleted transaction", async () => {
  const { id } = await post({ externalId: "gone" });
  await deleteTransaction(id);
  expect((await post({ externalId: "gone" })).status).toBe("duplicate");
  expect(await balance("hsbc_hk")).toBe(0);
});

it("counts a top-up as a transfer", async () => {
  await post(bankTopUp);
  expect([await balance("hsbc_hk"), await balance("octopus"), await spent()]).toEqual([-50000, 50000, 0]);
});

it.each([["bank first", [bankTopUp, octopusTopUp]], ["Octopus first", [octopusTopUp, bankTopUp]]])(
  "counts a top-up reported by both sides once, %s", async (_name, posts) => {
    for (const p of posts) await post(p);
    expect([await balance("hsbc_hk"), await balance("octopus"), await spent()]).toEqual([-50000, 50000, 0]);
    expect((await listTransactions({ limit: 10 })).rows).toMatchObject([{ confirmed: true }]);
  });

it("ties each Octopus top-up to its own bank payment", async () => {
  await post(bankTopUp);
  await post(octopusTopUp);
  await post(octopusTopUp);
  expect(await balance("octopus")).toBe(100000);
  await post(bankTopUp);
  expect(await balance("octopus")).toBe(100000);
});

it("counts Octopus's own report again once the bank's row is deleted", async () => {
  const { id } = await post(bankTopUp);
  await post(octopusTopUp);
  await deleteTransaction(id);
  expect([await balance("hsbc_hk"), await balance("octopus")]).toEqual([0, 50000]);
});

it("keeps rupiah spent from an HKD account out of that account's balance", async () => {
  await post({ source: "hsbc_hk", currency: "IDR" });
  expect(await balance("hsbc_hk")).toBe(0);
  expect(await spendingByCategory("2026-12")).toMatchObject([{ currency: "IDR", total: 10000 }]);
});

it("moves money between currencies with both amounts", async () => {
  await addManual("m1", {
    accountId: "hsbc_hk", day: "2026-12-10", amount: 100000, kind: "transfer", category: null, merchant: "", note: "",
    counterAccountId: "bca", counterAmount: 200_000_000,
  }, "HKD");
  expect([await balance("hsbc_hk"), await balance("bca")]).toEqual([-100000, 200_000_000]);
});

it("exchanges rupiah for the HKD pocket at BCA and spends from it", async () => {
  await addManual("m2", {
    accountId: "bca", day: "2026-12-10", amount: 210_000_000, kind: "transfer", category: null, merchant: "", note: "",
    counterAccountId: "bca_valas", counterAmount: 100_000,
  }, "IDR");
  await post({ source: "bca_valas", amount: 5000 });
  expect([await balance("bca"), await balance("bca_valas")]).toEqual([-210_000_000, 95_000]);
  expect(await spendingByCategory("2026-12")).toMatchObject([{ currency: "HKD", total: 5000 }]);
});

it("takes an HKD payment reported by BCA from the pocket, and still skips its repeat", async () => {
  await post({ externalId: "g1", source: "bca", currency: "HKD" });
  expect((await post({ externalId: "g1", source: "bca", currency: "HKD" })).status).toBe("duplicate");
  expect([await balance("bca"), await balance("bca_valas")]).toEqual([0, -10000]);
});

it("remembers the category chosen for a merchant", async () => {
  const { id } = await post({ merchant: "Kwong Fat" });
  expect((await getTransaction(id))!.category).toBeNull();
  await updateTransaction(id, {
    accountId: "hsbc_hk", day: "2026-12-10", amount: 10000, kind: "spending", category: "Home", merchant: "Kwong Fat", note: "",
    counterAccountId: null, counterAmount: null,
  }, "HKD", "out");
  expect((await getTransaction((await post({ merchant: "KWONG FAT" })).id))!.category).toBe("Home");
});

it("corrects a balance without counting it as spending", async () => {
  await post({});
  await correctBalance("hsbc_hk", 777, { day: "2026-12-11", time: null });
  expect([await balance("hsbc_hk"), await spent()]).toEqual([777, 10000]);
});

it("keeps an unread message once and lets it be removed for good", async () => {
  const message = { externalId: "u1", body: "Octopus\n?", day: "2026-12-10", time: "10:00" };
  await keepUnread(message);
  await keepUnread(message);
  const [row, ...others] = await listUnread();
  expect(others).toEqual([]);
  await dismissUnread(row.id);
  await keepUnread(message);
  expect(await listUnread()).toEqual([]);
});

const sentToSelf = { source: "bca", currency: "IDR" as const, amount: 5_000_000, merchant: "ALEXA EXAMPLE" };
const gotFromSelf = {
  source: "jago", currency: "IDR" as const, amount: 5_000_000, merchant: "Alexa Example W", direction: "in" as const, externalId: "gmail:self", day: "2026-12-11",
};
const kinds = async () => (await listTransactions({ limit: 10 })).rows.map((row) => row.kind);

it.each([["payment first", [sentToSelf, gotFromSelf]], ["receipt first", [gotFromSelf, sentToSelf]]])(
  "counts money between own banks once, as a transfer, %s", async (_name, posts) => {
    for (const p of posts) await post(p);
    expect([await balance("bca"), await balance("jago"), await spent()]).toEqual([-5_000_000, 5_000_000, 0]);
    expect((await listTransactions({ limit: 10 })).rows).toMatchObject([{ kind: "transfer", confirmed: true }]);
  });

it("keeps the same amount from another person as income", async () => {
  await post(sentToSelf);
  await post({ ...gotFromSelf, merchant: "BUDI" });
  await post({ ...gotFromSelf, merchant: "", externalId: "gmail:noname" });
  expect([await balance("bca"), await balance("jago"), await spent()]).toEqual([-5_000_000, 10_000_000, 5_000_000]);
  expect((await kinds()).sort()).toEqual(["income", "income", "spending"]);
});

it("ties incoming money to a transfer marked by hand, before or after it arrives", async () => {
  const transfer = { accountId: "hsbc_hk", day: "2026-12-10", amount: 2500, kind: "transfer" as const, category: null, merchant: "", note: "", counterAccountId: "jago", counterAmount: 5_000_000 };
  await addManual("before", transfer, "HKD");
  await post({ ...gotFromSelf, merchant: "WISE" });
  expect([await balance("jago"), await kinds()]).toEqual([5_000_000, ["transfer"]]);
  await post({ ...gotFromSelf, merchant: "WISE", externalId: "gmail:second" });
  expect(await balance("jago")).toBe(10_000_000);
  await addManual("after", transfer, "HKD");
  expect([await balance("jago"), await kinds()]).toEqual([10_000_000, ["transfer", "transfer"]]);
});

it("ties money that a BCA notification reports to the payment in Jago's email", async () => {
  await post({ ...gotFromSelf, source: "bca", externalId: "push:self" });
  await post({ ...sentToSelf, source: "jago" });
  expect([await balance("bca"), await balance("jago"), await kinds()]).toEqual([5_000_000, -5_000_000, ["transfer"]]);
});

it.each([
  ["ALEXA EXAMPLE LONGNAME", "ALEXA EXAMPLE LONGNA", true], ["ALEXA EXAMPLE LONGNAME", "ALE** EXA***E LONG***E", true], ["ALEXA EXAMPLE", "ALE** S***L", false],
  ["ALEXA EXAMPLE", "A**** *******", false], ["AN", "AN", true], ["ANNA", "AN", false],
])("for money sent to %s and received from %s, ties them: %s", async (to, from, tied) => {
  await post({ ...sentToSelf, merchant: to });
  await post({ ...gotFromSelf, merchant: from });
  expect(await kinds()).toEqual(tied ? ["transfer"] : ["income", "spending"]);
});

it("keeps the fee of a transfer as spending beside the transfer", async () => {
  await post(sentToSelf);
  await post({ source: "bca", currency: "IDR", amount: 250_000, merchant: "Admin fee" });
  await post(gotFromSelf);
  expect([await balance("bca"), await balance("jago"), await spent()]).toEqual([-5_250_000, 5_000_000, 250_000]);
  expect(await spendingByCategory("2026-12")).toMatchObject([{ category: "Other" }]);
});

const stranger = { ...gotFromSelf, merchant: "SOMEONE ELSE", externalId: "push:stranger", day: "2026-12-10", time: "10:02" };
const idr = async () => [await balance("bca"), await balance("jago"), await spent()];
const suggested = async () => (await listTransferSuggestions()).map(({ payment, other }) => [payment.id, other.id]);

it("suggests a transfer when only the amounts match, joins it and splits it again", async () => {
  const { id: payment } = await post(sentToSelf);
  const { id: other } = await post(stranger);
  await post({ source: "bca", currency: "IDR", amount: 250_000, merchant: "Admin fee" });
  expect(await suggested()).toEqual([[payment, other]]);
  expect(await idr()).toEqual([-5_250_000, 5_000_000, 5_250_000]);

  expect(await acceptTransfer(payment, other)).toBe(true);
  expect(await acceptTransfer(payment, other)).toBe(false);
  expect([await idr(), await suggested()]).toEqual([[-5_250_000, 5_000_000, 250_000], []]);
  expect((await kinds()).sort()).toEqual(["spending", "transfer"]);

  await splitTransfer(payment);
  expect([await idr(), await suggested()]).toEqual([[-5_250_000, 5_000_000, 5_250_000], []]);
  expect((await kinds()).sort()).toEqual(["income", "spending", "spending"]);
});

it("keeps a joined transfer together when it is edited, and separates it when it is turned back into spending", async () => {
  const { id } = await post(sentToSelf);
  const { id: other } = await addManual("cash", { accountId: "jago", day: "2026-12-10", amount: 5_000_000, kind: "income", category: null, merchant: "x", note: "", counterAccountId: null, counterAmount: null }, "IDR").then((id) => ({ id }));
  await acceptTransfer(id, other);
  const fields = { accountId: "bca", day: "2026-12-10", amount: 5_000_000, kind: "transfer" as const, category: null, merchant: "Me", note: "n", counterAccountId: "jago", counterAmount: 5_000_000 };
  await updateTransaction(id, fields, "IDR", "out");
  expect([await idr(), await kinds()]).toEqual([[-5_000_000, 5_000_000, 0], ["transfer"]]);
  await updateTransaction(id, { ...fields, kind: "spending", counterAccountId: null, counterAmount: null }, "IDR", "out");
  expect([await idr(), (await kinds()).sort()]).toEqual([[-5_000_000, 5_000_000, 5_000_000], ["income", "spending"]]);
});

it("does not ask again after a no, and leaves unlike pairs alone", async () => {
  const { id: payment } = await post(sentToSelf);
  await post({ ...stranger, day: "2026-12-13" });
  await post({ ...stranger, externalId: "push:other", amount: 4_999_900 });
  await post({ ...stranger, externalId: "push:same", source: "bca" });
  expect(await suggested()).toEqual([]);
  const { id: other } = await post({ ...stranger, externalId: "push:near" });
  expect(await suggested()).toEqual([[payment, other]]);
  await refuseTransfer(payment, other);
  expect(await suggested()).toEqual([]);
});

it.each([["with", true], ["without", false]])("finds a payment that was also added by hand as a transfer, %s the receiver's report", async (_name, reported) => {
  const { id: payment } = await post(sentToSelf);
  const byHand = await addManual("hand", { accountId: "bca", day: "2026-12-10", amount: 5_000_000, kind: "transfer", category: null, merchant: "", note: "", counterAccountId: "jago", counterAmount: 5_000_000 }, "IDR");
  if (reported) await post(stranger);
  expect([await idr(), await suggested()]).toEqual([[-10_000_000, 5_000_000, 5_000_000], [[payment, byHand]]]);
  await acceptTransfer(payment, byHand);
  expect([await idr(), await kinds()]).toEqual([[-5_000_000, 5_000_000, 0], ["transfer"]]);
  expect((await getTransaction(payment))!.confirmed).toBe(reported);
  if (!reported) {
    await post(stranger);
    expect([await idr(), await kinds()]).toEqual([[-5_000_000, 5_000_000, 0], ["transfer"]]);
  }
  await splitTransfer(payment);
  expect([await idr(), (await kinds()).sort(), await suggested()]).toEqual([[-10_000_000, 5_000_000, 5_000_000], ["spending", "transfer"], []]);
});

const fifty = 5_000_000;
const byHand = { accountId: "bca", day: "2026-12-10", time: "23:14", amount: fifty, kind: "transfer" as const, category: null, merchant: "", note: "", counterAccountId: "jago", counterAmount: fifty };

it("does not take a shop payment for a transfer because the amounts are equal", async () => {
  const shop = { source: "bca", currency: "IDR" as const, amount: fifty, time: "11:15" };
  await post({ ...shop, merchant: "PLN" });
  await post({ ...shop, merchant: "Kwong Fat Trading" });
  await addManual("hand", byHand, "IDR");
  await post({ ...stranger, day: "2026-12-10", time: "23:14" });
  expect(await suggested()).toEqual([]);
  expect([await idr(), (await kinds()).sort()]).toEqual([[-15_000_000, fifty, 10_000_000], ["spending", "spending", "transfer"]]);
});

it("puts a wrongly joined shop payment and the transfer added by hand back as they were", async () => {
  const { id } = await post({ source: "bca", currency: "IDR", amount: fifty, time: "11:15", merchant: "PLN" });
  const hand = await addManual("hand", byHand, "IDR");
  // How an earlier version left them.
  await (await db()).query("update transactions set kind = 'transfer', category = null, counter_account_id = 'jago', counter_amount_minor = amount_minor where id = $1", [id]);
  await (await db()).query("update transactions set matched_to = $1 where id = $2", [id, hand]);
  await splitTransfer(id);
  expect(await getTransaction(id)).toMatchObject({ kind: "spending", category: "Bills", time: "11:15" });
  expect(await getTransaction(hand)).toMatchObject({ kind: "transfer", counterAccountId: "jago", time: "23:14" });
  expect(await idr()).toEqual([-10_000_000, fifty, fifty]);
});

it("lists the newest first, with entries that have no time where they arrived", async () => {
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
  const entry = { source: "jago", currency: "IDR" as const, day: today };
  await post({ ...entry, time: null, merchant: "no time" });
  await post({ ...entry, time: "00:00", merchant: "first" });
  await post({ ...entry, time: "23:59", merchant: "last" });
  await post({ ...entry, day: "2026-12-10", time: null, merchant: "old, no time" });
  await post({ ...entry, day: "2026-12-10", time: "09:00", merchant: "old" });
  await (await db()).query("update transactions set created_at = (occurred_on + time '12:00') at time zone 'Asia/Jakarta' where merchant = 'no time'");
  expect((await listTransactions({ limit: 10 })).rows.map((row) => row.merchant)).toEqual(["last", "no time", "first", "old", "old, no time"]);
});

it("changes the time when asked, and otherwise keeps it while the day stays", async () => {
  const id = await addManual("timed", byHand, "IDR");
  const { time: _, ...rest } = byHand;
  await updateTransaction(id, rest, "IDR", "out");
  expect((await getTransaction(id))!.time).toBe("23:14");
  await updateTransaction(id, { ...rest, time: "08:05" }, "IDR", "out");
  expect((await getTransaction(id))!.time).toBe("08:05");
  await updateTransaction(id, { ...rest, day: "2026-12-09" }, "IDR", "out");
  expect((await getTransaction(id))!.time).toBeNull();
});

it("shows a month's money in and out without transfers, and filters history the same way", async () => {
  await post({ merchant: "Shop", amount: 3000 });
  await post({ merchant: "Allowance", amount: 9000, direction: "in" });
  await post(bankTopUp);
  await post({ source: "jago", currency: "IDR", merchant: "Warung", amount: 700 });
  expect((await monthTotals("2026-12")).sort((a, b) => a.currency.localeCompare(b.currency))).toEqual([
    { currency: "HKD", in: 9000, out: 3000 }, { currency: "IDR", in: 0, out: 700 },
  ]);
  const names = async (filter: { way?: "in" | "out"; holds?: "HKD" | "IDR" }) =>
    (await listTransactions({ ...filter, limit: 10 })).rows.map((row) => row.merchant).sort();
  expect(await names({ way: "in" })).toEqual(["Allowance"]);
  expect(await names({ way: "out" })).toEqual(["Shop", "Warung"]);
  expect(await names({ holds: "IDR" })).toEqual(["Warung"]);
});
