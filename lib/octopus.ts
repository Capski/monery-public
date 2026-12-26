import { parseAmount } from "./money";

export type OctopusReading =
  | { ok: true; amount: string; merchant: string; direction: "in" | "out"; balance: number | null }
  /** `unread` means that it may well be a payment, but the wording is new to this file. */
  | { ok: false; reason: string; unread?: boolean };

export const MENTIONS_OCTOPUS = /octopus|八達通|八达通/i;

const MONEY = /HK(?:\$|D)\s*(\d[\d,]*(?:\.\d{1,2})?)/i;
const BALANCE = /(?:(?:your|new|current|remaining)\s+)*(?:balance|餘額|余额)([^\n\d]*)(\d[\d,]*(?:\.\d{1,2})?)[^\n]*/i;
/** An Octopus card can go below zero: "-HK$7.90". */
const BELOW_ZERO = /[-\u2212](?:HK\$|HKD|\$)?\s*$/i;

/** The name given to a payment when the notification says only "Purchase". */
export const UNNAMED_PAYMENT = "Octopus payment";

/**
 * Reads a Wallet notification about Octopus.
 *
 * The wordings are "HK$7.20 for Train", "HK$45.00 Purchase" and
 * "+HK$150.00 Credit", each with "Your new balance is HK$37.10." The app assumes that a credit is a
 * top-up. GUESS: the other wordings come from other people's published shortcuts.
 * Apple does not document any of this and can change it.
 * Anything unknown is reported as unread, so that it can be kept and shown.
 */
export function readOctopusNotification(title: string, subtitle: string, body: string): OctopusReading {
  const all = [title, subtitle, body].map((part) => part.trim()).filter(Boolean).join("\n");
  if (!MENTIONS_OCTOPUS.test(all)) return { ok: false, reason: "This is not an Octopus notification." };
  if (/trip in progress|行程進行中|declined|拒絕|unsuccessful|failed/i.test(all)) {
    return { ok: false, reason: "No money moved." };
  }

  const balanceMatch = BALANCE.exec(all);
  const balance = balanceMatch ? readBalance(balanceMatch[1], balanceMatch[2]) : null;
  const rest = all.replace(BALANCE, "");
  const money = MONEY.exec(rest);
  if (!money || parseAmount(money[1], "HKD") === null) {
    if (money && Number(money[1].replaceAll(",", "")) === 0) return { ok: false, reason: "No money moved." };
    // A message about nothing but the balance is no payment.
    if (balance !== null && !/\d/.test(rest)) return { ok: false, reason: "Only a balance, no payment." };
    return { ok: false, reason: "The app does not know this wording yet, so it kept the text.", unread: true };
  }

  const line = rest.split("\n").find((part) => MONEY.test(part)) ?? "";
  const [before, after] = line.split(MONEY.exec(line)![0]);
  const place =
    /^\s*(?:for|at|to|from|-|–|於|在)\s*(.+)$/i.exec(after ?? "")?.[1] ??
    /在\s*(.+?)\s*(?:支付|付款|消費)\s*$/.exec(before ?? "")?.[1] ??
    /^(.+?)\s*[:：\-–]\s*$/.exec(before ?? "")?.[1] ??
    "";
  const merchant = place.replace(/[.。]\s*$/, "").trim();
  const isCredit = /\+\s*$/.test(before ?? "") || /^\s*credit\b/i.test(after ?? "");
  const topUp = isCredit || /top[\s-]?up|topped up|reload|add(?:ed)?[\s-]value|value added|增值|充值/i.test(rest);

  return {
    ok: true,
    amount: money[1],
    merchant: topUp ? "Octopus top-up" : MENTIONS_OCTOPUS.test(merchant) ? "" : merchant,
    direction: topUp ? "in" : "out",
    balance,
  };
}

function readBalance(before: string, digits: string): number | null {
  const size = Number(digits.replaceAll(",", "")) === 0 ? 0 : parseAmount(digits, "HKD");
  return size && BELOW_ZERO.test(before) ? -size : size;
}
