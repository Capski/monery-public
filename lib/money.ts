export type Currency = "HKD" | "IDR";
export const CURRENCIES: Currency[] = ["HKD", "IDR"];
export const CURRENCY_NAMES: Record<Currency, string> = { HKD: "HKD", IDR: "Rupiah" };

export function isCurrency(value: unknown): value is Currency {
  return value === "HKD" || value === "IDR";
}

const MAX_MINOR = 1e14;

/**
 * Reads an amount in major units and returns hundredths, or null if it is not clear.
 * Handles "HK$1,234.50", "Rp25.000", "Rp1.250.000,00" and "25000.00".
 * A single separator followed by exactly three digits groups thousands ("25.000" is
 * twenty-five thousand), except a dot in HKD, which is refused as ambiguous.
 */
export function parseAmount(value: unknown, currency: Currency): number | null {
  let major: number;
  if (typeof value === "number") {
    major = value;
  } else if (typeof value === "string") {
    const text = value.replace(/HKD|HK\$|IDR|Rp\.?|\$|\s/gi, "");
    if (!/^\d[\d.,]*$/.test(text)) return null;
    const normal = normaliseSeparators(text, currency);
    if (normal === null) return null;
    major = Number(normal);
  } else {
    return null;
  }
  if (!Number.isFinite(major) || major <= 0) return null;
  const minor = Math.round(major * 100);
  return minor > 0 && minor <= MAX_MINOR ? minor : null;
}

function normaliseSeparators(text: string, currency: Currency): string | null {
  const dots = text.split(".").length - 1;
  const commas = text.split(",").length - 1;
  if (dots === 0 && commas === 0) return text;

  let group: string;
  let decimal: string | null;
  if (dots > 0 && commas > 0) {
    decimal = text.lastIndexOf(".") > text.lastIndexOf(",") ? "." : ",";
    group = decimal === "." ? "," : ".";
  } else {
    const separator = dots > 0 ? "." : ",";
    const tail = text.length - text.lastIndexOf(separator) - 1;
    const repeated = dots + commas > 1;
    if (!repeated && tail === 3 && separator === "." && currency === "HKD") return null;
    if (repeated || tail === 3) {
      group = separator;
      decimal = null;
    } else {
      group = separator === "." ? "," : ".";
      decimal = separator;
    }
  }

  const [whole, fraction = "", ...rest] = decimal ? text.split(decimal) : [text];
  if (rest.length || fraction.length > 2) return null;
  const groups = whole.split(group);
  if (groups.length > 1 && (groups[0].length > 3 || groups.slice(1).some((g) => g.length !== 3))) return null;
  return `${groups.join("")}.${fraction || "0"}`;
}

export function formatMoney(minor: number, currency: Currency): string {
  const sign = minor < 0 ? "\u2212" : "";
  const abs = Math.abs(minor) / 100;
  const digits = currency === "IDR" && minor % 100 === 0 ? 0 : 2;
  const number = abs.toLocaleString("en-HK", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${sign}${currency === "HKD" ? "HK$" : "Rp"}${number}`;
}

/**
 * Reads what was typed as an account's balance: zero is allowed, and so is a minus on a
 * credit card. An iPhone's number pad has no minus, so on a card the form also asks
 * whether the amount is owed.
 */
export function parseBalance(text: string, account: { currency: Currency; isCredit: boolean }, owed: boolean): number | null {
  const minus = /^\s*[-\u2212]/.test(text);
  if (minus && !account.isCredit) return null;
  const plain = text.replace(/^\s*[-\u2212]\s*/, "");
  const size = /^0+([.,]0+)?$/.test(plain) ? 0 : parseAmount(plain, account.currency);
  return size && account.isCredit && (minus || owed) ? -size : size;
}
