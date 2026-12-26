import { createHash } from "node:crypto";
import { bankForApp, readBankNotification } from "./bank-notification";
import { parseWhen } from "./dates";
import type { PostedTransaction, UnreadMessage } from "./ledger";
import { formatMoney, isCurrency, parseAmount } from "./money";
import { readOctopusNotification } from "./octopus";
import { UNNAMED_PAYMENT } from "./octopus";

export type Checked = { ok: true; value: PostedTransaction } | { ok: false; error: string } | { ok: "ignored"; reason: string }
  | { ok: "unread"; reason: string; message: UnreadMessage };

const SOURCES = ["hsbc_hk", "hsbc_visa", "bca", "jago", "octopus", "bca_valas"];
const MAX_ID = 200;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const idFor = (parts: unknown[]) => createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 40);
const bad = (error: string): Checked => ({ ok: false, error });

/** Checks a body sent to /api/transactions. */
export function checkTransaction(body: Record<string, unknown>): Checked {
  const id = typeof body.id === "number" ? String(body.id) : typeof body.id === "string" ? body.id.trim() : "";
  if (!id || id.length > MAX_ID) return bad(`id must be 1 to ${MAX_ID} characters.`);
  if (typeof body.source !== "string" || !SOURCES.includes(body.source)) return bad(`source must be one of ${SOURCES.join(", ")}.`);
  if (!isCurrency(body.currency)) return bad("currency must be HKD or IDR.");
  if (body.direction !== "in" && body.direction !== "out") return bad('direction must be "in" or "out".');
  const amount = parseAmount(body.amount, body.currency);
  if (amount === null) return bad("amount must be a positive number, such as 128.50.");
  const when = parseWhen(body.date, body.currency);
  if (!when) return bad("date must look like 2026-12-24 or 2026-12-24T18:05:00+08:00.");
  return {
    ok: true,
    value: {
      source: body.source, externalId: id, ...when, amount, currency: body.currency,
      merchant: text(body.merchant, 200), direction: body.direction, note: text(body.note, 500),
    },
  };
}

/**
 * Checks a body sent to /api/octopus by the iPhone. It holds either the notification's
 * title, subtitle and body, or an amount that was typed in when the Shortcut asked for it.
 */
export function checkOctopus(body: Record<string, unknown>): Checked {
  const when = parseWhen(body.date, "HKD");
  if (!when) return bad("date must be the current date in ISO 8601 format with the time included.");

  const parts = [text(body.title, 300), text(body.subtitle, 300), text(body.body, 1000)] as const;
  let amountText: unknown = body.amount;
  let merchant = text(body.merchant, 200);
  let direction: "in" | "out" = body.direction === "in" ? "in" : "out";
  let balance: number | null = null;
  let identity: unknown[];

  if (parts.some(Boolean)) {
    const reading = readOctopusNotification(...parts);
    if (!reading.ok && reading.unread) {
      const body = parts.filter(Boolean).join("\n");
      return { ok: "unread", reason: reading.reason, message: { externalId: idFor([when.day, when.time, body]), body, ...when } };
    }
    if (!reading.ok) return { ok: "ignored", reason: reading.reason };
    ({ amount: amountText, merchant, direction, balance } = reading);
    // The new balance makes a day's notification unique. Without it, the minute has to.
    identity = [when.day, balance === null ? when.time : "", ...parts];
  } else {
    identity = [body.date, body.amount, merchant];
  }

  const amount = parseAmount(amountText, "HKD");
  if (amount === null) return bad("No amount arrived. The Wallet automation gives no amount for Octopus, so use the Notification automation instead.");
  return {
    ok: true,
    value: {
      source: "octopus",
      externalId: text(body.id, MAX_ID) || idFor(identity),
      ...when, amount, currency: "HKD", merchant: merchant || UNNAMED_PAYMENT, direction, reportedBalance: balance,
    },
  };
}

/** Checks a notification from a bank's own app, sent to /api/bank-notification by the iPhone. */
export function checkBankNotification(body: Record<string, unknown>): Checked {
  const app = text(body.app, 100);
  if (!app) return bad("app is empty. Set it to the name of the app that sent the notification.");
  const source = bankForApp(app);
  const when = parseWhen(body.date, source === "bca" || source === "jago" ? "IDR" : "HKD");
  if (!when) return bad("date must be the current date in ISO 8601 format with the time included.");

  const parts = [text(body.title, 300), text(body.subtitle, 300), text(body.body, 1000)] as const;
  if (!parts.some(Boolean)) return bad("The notification's title, subtitle and body are all empty.");
  const message = parts.filter(Boolean).join("\n");
  const externalId = "push:" + idFor([source, when.day, when.time, message]);

  const reading = readBankNotification(...parts);
  // Lets the iPhone steps be tried with a reminder, without adding made-up money.
  if (!source) {
    const result = reading.ok ? `It reads as ${formatMoney(reading.amount, reading.currency)} ${reading.direction === "in" ? "in from" : "out for"} ${reading.name || "an unnamed sender"}.` : reading.reason;
    return { ok: "ignored", reason: `Test only, because "${app}" is not HSBC, BCA or Jago. ${result}` };
  }
  if (!reading.ok) {
    return reading.unread
      ? { ok: "unread", reason: reading.reason, message: { externalId, body: `${app}\n${message}`, ...when } }
      : { ok: "ignored", reason: reading.reason };
  }
  if (reading.currency === "IDR" && source === "hsbc_hk" || reading.currency === "HKD" && source === "jago") {
    return { ok: "unread", reason: "This account does not hold that currency, so the app kept the text.",
      message: { externalId, body: `${app}\n${message}`, ...when } };
  }
  return {
    ok: true,
    value: {
      source, externalId, ...when, amount: reading.amount, currency: reading.currency,
      merchant: reading.name.slice(0, 200) || "Money received", direction: reading.direction, note: message.slice(0, 500),
    },
  };
}
