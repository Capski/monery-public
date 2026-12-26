import { describe, expect, it } from "vitest";
import { bankForApp, readBankNotification } from "@/lib/bank-notification";
import { guessCategory } from "@/lib/categories";
import { dayName, parseWhen } from "@/lib/dates";
import { checkBankNotification, checkOctopus, checkTransaction } from "@/lib/ingest";
import { formatMoney, parseAmount, parseBalance } from "@/lib/money";
import { readOctopusNotification } from "@/lib/octopus";

describe("amounts", () => {
  it.each([
    ["HK$1,234.50", "HKD", 123450], ["12.5", "HKD", 1250], [128.5, "HKD", 12850], ["1,234", "HKD", 123400],
    ["Rp25.000", "IDR", 2500000], ["Rp 1.250.000,00", "IDR", 125000000], ["25000.00", "IDR", 2500000],
    ["1,500,000", "IDR", 150000000], [25000, "IDR", 2500000], ["IDR 25,000.00", "IDR", 2500000],
  ] as const)("reads %s %s", (text, currency, minor) => expect(parseAmount(text, currency)).toBe(minor));

  it.each([["12.500", "HKD"], ["", "HKD"], ["-5", "HKD"], [0, "HKD"], ["1.2.3", "IDR"], ["abc", "IDR"], [null, "IDR"], [NaN, "HKD"]] as const)(
    "refuses %s %s", (text, currency) => expect(parseAmount(text, currency)).toBeNull());

  it("shows amounts with commas for the thousands", () => {
    expect(formatMoney(123450, "HKD")).toBe("HK$1,234.50");
    expect(formatMoney(-2500000, "IDR")).toBe("\u2212Rp25,000");
  });
});

describe("dates", () => {
  it("keeps the local clock time and moves UTC times", () => {
    expect(parseWhen("2026-12-24T23:30:00+07:00", "IDR")).toEqual({ day: "2026-12-24", time: "23:30" });
    expect(parseWhen("2026-12-24T17:30:00Z", "HKD")).toEqual({ day: "2026-12-25", time: "01:30" });
    expect(parseWhen("2026-02-30", "HKD")).toBeNull();
  });
});

it("names days as seen from the person's own date", () => {
  expect(dayName("2026-12-25", "2026-12-25")).toBe("Today");
  expect(dayName("2026-12-25", "2026-12-26")).toBe("Yesterday");
});

describe("Octopus notifications", () => {
  it("reads a fare and the new balance", () => {
    expect(readOctopusNotification("Octopus", "HK$4.90 for Train", "Your new balance is HK$206.80.")).toEqual({
      ok: true, amount: "4.90", merchant: "Train", direction: "out", balance: 20680,
    });
  });
  it.each([
    ["HK$7.20 for Train", "HK$37.10", { amount: "7.20", merchant: "Train", direction: "out", balance: 3710 }],
    ["HK$45.00 Purchase", "-HK$7.90", { amount: "45.00", merchant: "", direction: "out", balance: -790 }],
    ["+HK$150.00 Credit", "HK$142.10", { amount: "150.00", merchant: "Octopus top-up", direction: "in", balance: 14210 }],
    ["HK$5.00 Purchase", "HK$0.00", { amount: "5.00", merchant: "", direction: "out", balance: 0 }],
  ])("reads %s with a balance of %s, however the iPhone splits it", (line, left, expected) => {
    const last = `Your new balance is ${left}.`;
    for (const parts of [["Octopus", line, last], ["Octopus", "", `${line}\n${last}`], ["Octopus", "", `${line} ${last}`], [`Octopus\n${line}\n${last}`, "", ""]])
      expect(readOctopusNotification(parts[0], parts[1], parts[2])).toEqual({ ok: true, ...expected });
  });
  it("tells apart two equal payments in the same minute", () => {
    const ids = ["HK$53.50", "HK$51.50"].map((left) => {
      const result = checkOctopus({ date: "2026-12-24T09:56:00+08:00", title: "Octopus", subtitle: "HK$2.00 Purchase", body: `Your new balance is ${left}.` });
      return result.ok === true && result.value.externalId;
    });
    expect(ids[0]).toBeTruthy();
    expect(ids[0]).not.toBe(ids[1]);
  });
  it("reads other wordings", () => {
    expect(readOctopusNotification("八達通", "鐵路：HK$7.90", "餘額 HK$100.00")).toMatchObject({ amount: "7.90", merchant: "鐵路", balance: 10000 });
    expect(readOctopusNotification("Octopus", "", "HK$12.50 at Starbucks")).toMatchObject({ amount: "12.50", merchant: "Starbucks" });
    expect(readOctopusNotification("八達通: 在 九巴 / 龍運 支付 HKD 11.0。 餘額: HKD 80.3", "", "")).toMatchObject({
      amount: "11.0", merchant: "九巴 / 龍運", balance: 8030,
    });
    expect(readOctopusNotification("Octopus HK$4.90 for Train", "", "")).toMatchObject({ amount: "4.90", merchant: "Train" });
    expect(readOctopusNotification("Octopus", "Added value HK$500.00", "")).toMatchObject({ amount: "500.00", direction: "in" });
  });
  it("skips other cards, trips in progress and balance-only messages", () => {
    expect(readOctopusNotification("HSBC Visa", "HK$50.00 at Starbucks", "").ok).toBe(false);
    expect(readOctopusNotification("Octopus", "Trip in Progress", "").ok).toBe(false);
    expect(readOctopusNotification("Octopus", "", "Your balance is HK$20.00").ok).toBe(false);
  });
  it("keeps an Octopus message with unknown wording, but not one from another card", () => {
    const send = (title: string, body: string) => checkOctopus({ date: "2026-12-24T08:00:00+08:00", title, subtitle: "", body }).ok;
    expect(send("Octopus", "You paid 4.90 dollars")).toBe("unread");
    expect(send("Octopus", "Your balance is HK$20.00")).toBe("ignored");
    expect(send("Octopus", "HK$0.00 for Train")).toBe("ignored");
    expect(send("Visa Gold", "City Express 22.00")).toBe("ignored");
  });
  it("refuses the empty fields that the Wallet automation sends for Octopus", () => {
    expect(checkOctopus({ date: "2026-12-24T08:00:00+08:00", amount: "", merchant: "" }).ok).toBe(false);
    expect(checkOctopus({ date: "2026-12-24T08:00:00+08:00", amount: "4.9" }).ok).toBe(true);
  });
  it("gives a repeat the same id and a later identical fare another one", () => {
    const send = (date: string, body: string) => {
      const result = checkOctopus({ date, title: "Octopus", subtitle: "HK$4.90 for Train", body });
      return result.ok === true ? result.value.externalId : null;
    };
    const first = send("2026-12-24T08:00:00+08:00", "Your new balance is HK$206.80.");
    expect(send("2026-12-24T08:01:00+08:00", "Your new balance is HK$206.80.")).toBe(first);
    expect(send("2026-12-24T18:00:00+08:00", "Your new balance is HK$201.90.")).not.toBe(first);
  });
});

// The first two tests use made-up details. The other wordings are guesses.
describe("bank notifications", () => {
  it("reads HSBC's notification about a payment received", () => {
    expect(readBankNotification("You've received a payment", "", "MR ALEXA E*** S***** sent HKD1.00 to your account 123-456XXX-XXX. Tap to view the details."))
      .toEqual({ ok: true, direction: "in", amount: 100, currency: "HKD", name: "MR ALEXA E*** S*****" });
  });
  it("reads the wordings of BCA and Jago, and skips the payment that BCA's email reports", () => {
    const bca = (body: string) => readBankNotification("Financial Diary", "", body);
    expect(bca("You received IDR 1,000.00 from ALEX***PLE ***TOR A at Account Transfer category."))
      .toEqual({ ok: true, direction: "in", amount: 100000, currency: "IDR", name: "ALEX***PLE ***TOR A" });
    expect(bca("You spent IDR 2,500.00 at Admin Fee.")).toEqual({ ok: true, direction: "out", amount: 250000, currency: "IDR", name: "Admin fee" });
    const skipped = bca("You spent IDR 50,000.00 at Account Transfer.");
    expect(skipped.ok).toBe(false);
    expect(skipped).not.toHaveProperty("unread");
    expect(readBankNotification("Jago", "", "ALEXA EXAMPLE LONGNA has sent Rp50.000 to you. Need help? Contact Tanya Jago at 1500 746."))
      .toEqual({ ok: true, direction: "in", amount: 5000000, currency: "IDR", name: "ALEXA EXAMPLE LONGNA" });
  });

  it.each([
    ["You've received HKD1,000.00 from CHAN TAI MAN via FPS.", 100000, "HKD", "CHAN TAI MAN"],
    ["HK$500.00 has been credited to your account ***123. Available balance: HK$9,500.00", 50000, "HKD", ""],
    ["CHAN TAI MAN sent you HKD 80", 8000, "HKD", "CHAN TAI MAN"],
    ["你已收到 HKD250.00", 25000, "HKD", ""],
    ["Dana masuk Rp1.500.000,00 dari BUDI SANTOSO ke rekening 123xxx", 150000000, "IDR", "BUDI SANTOSO"],
    ["Transfer masuk IDR 50,000.00 dari PT. MAJU JAYA. Saldo Rp2.000.000", 5000000, "IDR", "PT. MAJU JAYA"],
    ["Kamu menerima Rp18.275 dari SITI di Kantong Utama", 1827500, "IDR", "SITI"],
    ["You have received Rp100.000 from BUDI SANTOSO", 10000000, "IDR", "BUDI SANTOSO"],
  ] as const)("reads %s", (body, amount, currency, name) =>
    expect(readBankNotification("", "", body)).toEqual({ ok: true, direction: "in", amount, currency, name }));

  it.each([
    ["You paid HKD50.00 to SHOP", undefined], ["Pembayaran QRIS Rp20.000 berhasil", undefined], ["Transfer ke BUDI Rp50.000 berhasil", undefined],
    ["Your OTP is 123456 to confirm you received HKD500", undefined], ["Kode verifikasi 123456", undefined],
    ["Transfer masuk Rp50.000 gagal", undefined], ["Promo! Cashback hingga Rp50.000", undefined], ["You moved Rp50.000 to your Holiday Pocket", undefined],
    ["Kamu masuk dari perangkat baru", undefined],
    ["Uang masuk ke rekening kamu", true], ["You have received USD100.00 from JOHN", true], ["Rp50.000 for something new", true],
    ["Pembayaran Rp50.000 sudah diterima", true], ["HKD500 will be credited to your account", true],
    ["We have received a payment of HKD800.00 for your credit card", true], ["You received HKD100 and HKD200", true],
  ])("does not add %s", (body, unread) => expect(readBankNotification("", "", body)).toMatchObject({ ok: false, ...(unread && { unread }) }));

  it("knows the banks' apps", () => {
    expect(["HSBC HK", "BCA mobile", "myBCA", "Jago", "PayMe by HSBC", "Reminders"].map(bankForApp)).toEqual(["hsbc_hk", "bca", "bca", "jago", null, null]);
  });

  const send = (app: string, body: string) => checkBankNotification({ date: "2026-12-26T08:00:00+08:00", app, title: "", subtitle: "", body });
  it("adds money to the bank's account, and keeps what does not fit it", () => {
    expect(send("HSBC HK", "You've received HKD5.00 from A")).toMatchObject({ ok: true, value: { source: "hsbc_hk", direction: "in", amount: 500 } });
    expect(send("Jago", "You've received HKD5.00 from A").ok).toBe("unread");
    expect(send("BCA mobile", "Uang masuk")).toMatchObject({ ok: "unread", message: { body: "BCA mobile\nUang masuk" } });
    expect(send("", "x").ok).toBe(false);
  });
  it("saves nothing from other apps but says how it reads them", () => {
    expect(send("Reminders", "You have received HKD5.00 from TEST")).toMatchObject({ ok: "ignored", reason: expect.stringContaining("HK$5.00 in from TEST") });
  });
});

it("explains what is wrong with a posted transaction", () => {
  const good = { id: "a", source: "bca", date: "2026-12-24", amount: 5, currency: "IDR", merchant: "x", direction: "out" };
  expect(checkTransaction(good).ok).toBe(true);
  for (const change of [{ id: "" }, { source: "dbs" }, { currency: "USD" }, { direction: "up" }, { amount: "-1" }, { date: "24/12/2026" }]) {
    expect(checkTransaction({ ...good, ...change }).ok).toBe(false);
  }
});

it("guesses categories", () => {
  expect(guessCategory("Admin fee")).toBe("Other");
  expect(guessCategory("MTR Central")).toBe("Transport");
  expect(guessCategory("INDOMARET 123")).toBe("Groceries");
  expect(guessCategory("Kwong Fat Trading")).toBeNull();
  expect(guessCategory("Hong Kong Disneyland Hotel")).toBe("Travel");
  expect(guessCategory("AMAZON.COM")).toBe("Shopping");
  for (const name of ["CLAUDE.AI SUBSCRIPTION", "ANTHROPIC* CLAUDE", "OPENAI *CHATGPT SUBSCR", "PERPLEXITY AI", "Netflix", "GOOGLE*YOUTUBEPREMIUM", "Disney+", "Amazon Prime"])
    expect(guessCategory(name), name).toBe("Subscriptions");
});

it.each([
  ["1,500", true, true, -150000], ["-1,500", true, true, -150000], ["\u22121500", true, false, -150000],
  ["200", true, false, 20000], ["0", true, true, 0], ["1500", false, true, 150000], ["0", false, true, 0],
  ["-5", false, true, null], ["-", true, true, null],
] as const)("reads the balance %s (card %s, owed %s)", (text, isCredit, owed, minor) =>
  expect(parseBalance(text, { currency: "HKD", isCredit }, owed)).toBe(minor));
