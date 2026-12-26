"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { requireUser, signIn, signOut } from "@/lib/auth";
import { categoriesFor } from "@/lib/categories";
import { isDay, isTime } from "@/lib/dates";
import {
  acceptTransfer, addManual, correctBalance, deleteTransaction, dismissUnread, getTransaction, listAccounts, refuseTransfer, splitTransfer, updateTransaction,
  type EditableFields,
} from "@/lib/ledger";
import { parseAmount, parseBalance, type Currency } from "@/lib/money";
import { viewerNow } from "@/lib/viewer";

export interface FormState {
  error?: string;
}

const field = (data: FormData, name: string) => String(data.get(name) ?? "").trim();

/** Goes to a page without leaving the form behind for the Back button. */
function finish(path: string): never {
  revalidatePath("/", "layout");
  redirect(path, RedirectType.replace);
}

export async function signInAction(_: FormState, data: FormData): Promise<FormState> {
  const result = await signIn(String(data.get("password") ?? ""));
  if (result === "wait") return { error: "Too many tries. Wait 15 minutes, then try again." };
  if (result === "wrong") return { error: "That password is not right." };
  finish("/");
}

export async function signOutAction(): Promise<void> {
  await signOut();
  finish("/login");
}

/** `paidIn` is the currency of a transaction that a bank or the iPhone reported. It does not follow the account. */
async function readFields(
  data: FormData,
  paidIn?: Currency,
): Promise<{ fields: EditableFields; currency: Currency } | { error: string }> {
  const accounts = await listAccounts();
  const account = accounts.find((item) => item.id === field(data, "account"));
  if (!account) return { error: "Choose an account." };
  const currency = paidIn ?? account.currency;

  const kind = field(data, "kind");
  if (kind !== "spending" && kind !== "income" && kind !== "transfer") return { error: "Choose a type." };
  const amount = parseAmount(field(data, "amount"), currency);
  if (amount === null) return { error: `Enter the amount as a number, such as ${currency === "HKD" ? "128.50" : "25.000"}.` };
  const day = field(data, "day");
  if (!isDay(day)) return { error: "Choose a date." };
  const time = field(data, "time").slice(0, 5);
  if (time && !isTime(time)) return { error: "Enter the time as hours and minutes, such as 18:05." };

  let counterAccountId: string | null = null;
  let counterAmount: number | null = null;
  const counterId = kind === "transfer" ? field(data, "counter") : "";
  if (counterId) {
    const counter = accounts.find((item) => item.id === counterId);
    if (!counter || counter.id === account.id) return { error: "Choose two different accounts." };
    counterAccountId = counter.id;
    counterAmount = counter.currency === currency ? amount : parseAmount(field(data, "counterAmount"), counter.currency);
    if (counterAmount === null) return { error: `Enter the ${counter.currency} amount as a number.` };
  }

  const category = field(data, "category");
  return {
    currency,
    fields: {
      accountId: account.id, day, time: time || null, amount, kind,
      category: categoriesFor(kind).includes(category) ? category : null,
      merchant: field(data, "merchant").slice(0, 200), note: field(data, "note").slice(0, 500), counterAccountId, counterAmount,
    },
  };
}

export async function addAction(_: FormState, data: FormData): Promise<FormState> {
  await requireUser();
  const read = await readFields(data);
  if ("error" in read) return read;
  const now = await viewerNow();
  if (read.fields.day === now.day) read.fields.time ??= now.time;
  await addManual(field(data, "formId").slice(0, 100) || crypto.randomUUID(), read.fields, read.currency);
  finish(`/history?month=${read.fields.day.slice(0, 7)}`);
}

export async function updateAction(_: FormState, data: FormData): Promise<FormState> {
  await requireUser();
  const current = await getTransaction(Number(field(data, "id")));
  if (!current || current.kind === "adjustment") return { error: "This transaction no longer exists." };
  const read = await readFields(data, current.source === "manual" ? undefined : current.currency);
  if ("error" in read) return read;
  const { kind } = read.fields;
  const direction = kind === "spending" ? "out" : kind === "income" ? "in" : current.source === "manual" ? "out" : current.direction;
  await updateTransaction(current.id, read.fields, read.currency, direction);
  finish(`/history?month=${read.fields.day.slice(0, 7)}`);
}

export async function deleteAction(data: FormData): Promise<void> {
  await requireUser();
  await deleteTransaction(Number(field(data, "id")));
  finish("/history");
}

export async function correctBalanceAction(_: FormState, data: FormData): Promise<FormState> {
  await requireUser();
  const account = (await listAccounts()).find((item) => item.id === field(data, "account"));
  if (!account) return { error: "This account does not exist." };
  const target = parseBalance(field(data, "balance"), account, field(data, "side") !== "extra");
  if (target === null) return { error: "Enter the amount as a number." };
  await correctBalance(account.id, target, await viewerNow());
  finish(`/account/${account.id}`);
}

export async function dismissUnreadAction(data: FormData): Promise<void> {
  await requireUser();
  await dismissUnread(Number(field(data, "id")));
  finish("/");
}

export async function acceptTransferAction(data: FormData): Promise<void> {
  await requireUser();
  await acceptTransfer(Number(field(data, "payment")), Number(field(data, "other")));
  finish("/");
}

export async function refuseTransferAction(data: FormData): Promise<void> {
  await requireUser();
  await refuseTransfer(Number(field(data, "payment")), Number(field(data, "other")));
  finish("/");
}

export async function splitTransferAction(data: FormData): Promise<void> {
  await requireUser();
  await splitTransfer(Number(field(data, "id")));
  finish("/");
}
