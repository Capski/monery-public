import { parseAmount, type Currency } from "./money";

export type Bank = "hsbc_hk" | "bca" | "jago";

export type BankReading =
  /** `name` is who sent the money, or what a fee is for. */
  | { ok: true; direction: "in" | "out"; amount: number; currency: Currency; name: string }
  /** `unread` means that money may have come in, but the app cannot tell how much or whether it did. */
  | { ok: false; reason: string; unread?: boolean };

/** The bank whose app sent the notification, from the app's name on the iPhone. */
export function bankForApp(app: string): Bank | null {
  if (/payme/i.test(app)) return null;
  if (/hsbc|滙豐|汇丰/i.test(app)) return "hsbc_hk";
  if (/bca/i.test(app)) return "bca";
  if (/jago/i.test(app)) return "jago";
  return null;
}

const SECRET = /\b(otp|one[- ]time|passcode|(verification|security|activation) code|kode (verifikasi|otp|rahasia|aktivasi))\b|驗證碼|验证码|密碼/i;
const FAILED = /\b(declined|unsuccessful|failed|rejected|gagal|ditolak|dibatalkan|cancelled)\b|拒絕|失敗/i;
const OWN_POCKETS = /\b(moved|dipindah(kan)?|pindah)\b.*\b(pocket|kantong)\b/is;

const IN = new RegExp([
  String.raw`\b(you(['’]ve| have)?( just)? received|received (from|a (transfer|payment)|money)|credited|(incoming|inward) (transfer|payment|fund|money)|(sent|transferred|paid) (you|[^\n]{1,30} to you)|money in)\b`,
  String.raw`\b(menerima|diterima|terima (uang|dana|transfer)|(dana|uang|transfer|transaksi|saldo) masuk|masuk ke (rekening|kantong|saldo)|dikreditkan)\b`,
  "收到|存入|轉入|入賬|入帳",
].join("|"), "i");
const OUT = new RegExp([
  String.raw`\b(you(['’]ve| have)?( just)? (paid|sent|spent|transferred)|debited|payment (to|of|at)|your (payment|transfer|purchase)|(sent|transfer(red)?) to(?! (your|you)\b))\b`,
  String.raw`\b(pembayaran|membayar|kamu (telah |baru saja |berhasil )?(kirim|mengirim|transfer)|transfer ke(?! (rekening )?(kamu|anda)\b)|didebit|keluar|qris|belanja|penarikan)\b`,
  "支付|付款|轉出|扣賬",
].join("|"), "i");
/** myBCA reports the fee of a transfer on its own, and no bank email is known to. */
const FEE = /^you spent [^\n]+ at admin fee\.?$/im;
const NOT_YET = /\b(will be|akan|pending|scheduled|terjadwal|up to|hingga|promo|voucher|win|menangkan)\b|優惠/i;
const CARD = /\b(credit card|kartu kredit|visa)\b|信用卡/i;

const MONEY = /(HK\$|\bHKD|港幣|\bRp\.?|\bIDR)\s*(\d(?:[\d.,]*\d)?)/gi;
/** A stated balance, which is not the amount that came in. It must stand before its number. */
const BALANCE = /\b(?:balance|saldo(?! masuk)(?: (?:kamu|anda|akhir|terkini|saat ini))?)\b[^\n\d]{0,25}\d(?:[\d.,]*\d)?|(?:結餘|餘額)[^\n\d]{0,15}\d(?:[\d.,]*\d)?/gi;

const STOP = String.raw`(?=\s+(?:via|through|by|using|on|at|to|into|in|has|have|was|is|with|ref|pada|ke|melalui|lewat|sebesar|senilai|telah|sudah|di)\b|\.(?:\s|$)|[,;:!\n(]|$)`;
const SENDERS = [
  new RegExp(String.raw`\b(?:from|dari)\s+((?:PT\.?\s+)?.+?)` + STOP, "i"),
  // The amount is already cut out, so "NAME sent HKD1.00 to your account" ends its line after "sent".
  /^(.+?)\s+(?:has |just )?(?:sent|transferred|paid)(?: you\b|$)/im,
];

/**
 * Reads a notification from a bank's own app and accepts it only when it clearly says that money came in.
 * Outgoing payments are skipped, because the bank emails already report them. BCA's admin fee is the
 * exception, because the bank email script does not send it.
 *
 * CONFIRMED (December 2026) for HSBC: "You've received a payment", then "NAME sent HKD1.00 to your
 * account 123-456XXX-XXX. Tap to view the details.", where HSBC masks part of the name with asterisks.
 * CONFIRMED for BCA (title "Financial Diary"): "You received IDR 1,000.00 from NAME at Account Transfer category.",
 * where asterisks hide letters of the name, "You spent IDR 2,500.00 at Admin Fee." and "You spent IDR 50,000.00 at Account Transfer.".
 * CONFIRMED for Jago: "NAME has sent Rp50.000 to you. Need help? ...", where a long name is cut short.
 * GUESS: every other wording. Anything with an amount
 * that is not clearly one or the other is reported as unread, so that it can be kept and shown.
 */
export function readBankNotification(title: string, subtitle: string, body: string): BankReading {
  const all = [title, subtitle, body].map((part) => part.trim()).filter(Boolean).join("\n");
  const unread = (reason: string): BankReading => ({ ok: false, reason, unread: true });

  // First, so that a code is never kept.
  if (SECRET.test(all)) return { ok: false, reason: "This is about a security code." };
  if (FAILED.test(all)) return { ok: false, reason: "No money moved." };
  if (OWN_POCKETS.test(all)) return { ok: false, reason: "Money moved between your own pockets." };

  const rest = all.replace(BALANCE, "");
  const found = [...rest.matchAll(MONEY)];
  const comesIn = IN.test(rest);
  const goesOut = OUT.test(rest);
  const isFee = FEE.test(rest);

  if (!comesIn && !isFee) {
    if (goesOut) return { ok: false, reason: "Not incoming money. Payments arrive through the bank emails." };
    if (NOT_YET.test(rest) || !found.length) return { ok: false, reason: "Not about incoming money." };
    return unread("The app does not know this wording yet, so it kept the text.");
  }
  if (goesOut && !isFee || NOT_YET.test(rest)) return unread("It is not clear that money came in, so the app kept the text.");
  if (CARD.test(rest)) return unread("This is about a credit card, so the app kept the text.");
  if (!found.length) return unread("Money came in, but the notification shows no amount in HKD or IDR.");

  const amounts = found.map(([, sign, number]) => {
    const currency: Currency = /^(rp|idr)/i.test(sign) ? "IDR" : "HKD";
    return { currency, amount: parseAmount(number, currency) };
  });
  const [first] = amounts;
  if (first.amount === null || amounts.some((other) => other.amount !== first.amount || other.currency !== first.currency)) {
    return unread("The amount is not clear, so the app kept the text.");
  }

  if (isFee) return { ok: true, direction: "out", ...first, amount: first.amount, name: "Admin fee" };

  const words = rest.replace(MONEY, "\n").replace(/[ \t]+$/gm, "");
  const sender = SENDERS.map((pattern) => pattern.exec(words)?.[1].trim()).find(Boolean) ?? "";
  return { ok: true, direction: "in", ...first, amount: first.amount, name: sender };
}
