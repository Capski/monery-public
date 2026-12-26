import { parseAmount, type Currency } from "./money";

export interface TypedAmount {
  text: string;
  caret: number;
  /** The decimal point on show was typed as a comma, so it may turn out to be a thousands comma. */
  fromComma: boolean;
}

const group = (digits: string) => digits.replace(/\B(?=(\d{3})+$)/g, ",");

/**
 * Puts commas between the thousands after each key press and says where the caret belongs.
 * Some iPhone number pads have a comma instead of a dot, so a typed comma starts the
 * decimals. If a third digit follows it, it was a thousands comma after all: "1,234".
 * A dot typed in rupiah works the same way ("25.000"); in HKD a third decimal is dropped.
 */
export function typeAmount(before: TypedAmount, next: string, caret: number, currency: Currency): TypedAmount {
  let left = next.slice(0, caret);
  let right = next.slice(caret);
  let fromComma = before.fromComma;

  if (next.length === before.text.length + 1 && /[.,]$/.test(left)) {
    const typed = left.slice(-1);
    left = left.slice(0, -1);
    if (!(left + right).includes(".")) {
      left += ".";
      fromComma = typed === ",";
    }
  } else if (next.length === before.text.length - 1 && before.text === `${left},${right}`) {
    // Deleting a thousands comma deletes the digit in front of it.
    left = left.slice(0, -1);
  }

  const minus = /^\s*[-\u2212]/.test(next) ? "-" : "";
  const clean = (part: string) => part.replace(/[^\d.]/g, "");
  const afterCaret = clean(right).length;
  const [whole, ...rest] = clean(left + right).split(".");
  let digits = whole;
  let fraction = rest.length ? rest.join("") : null;
  if (fraction !== null && fraction.length > 2) {
    if (fraction.length === 3 && Number(whole) > 0 && (fromComma || currency === "IDR")) {
      digits += fraction;
      fraction = null;
    } else {
      fraction = fraction.slice(0, 2);
    }
  }
  digits = digits.replace(/^0+(?=\d)/, "");
  if (fraction !== null && digits === "") digits = "0";
  const text = minus + group(digits) + (fraction === null ? "" : `.${fraction}`);

  let position = text.length;
  for (let passed = 0; position > 0 && passed < afterCaret; position--) if (text[position - 1] !== ",") passed++;
  return { text, caret: position, fromComma: fraction !== null && fromComma };
}

/** Tidies an amount that arrived whole, such as a pasted "Rp1.250.000". Text that is not a clear amount stays as it is. */
export function pasteAmount(text: string, currency: Currency): TypedAmount {
  const minus = /^\s*[-\u2212]/.test(text) ? "-" : "";
  const amount = parseAmount(text.replace(/^\s*[-\u2212]\s*/, ""), currency);
  const tidy = amount === null ? text : minus + plainAmount(amount);
  return { text: tidy, caret: tidy.length, fromComma: false };
}

/** The number for an input box, such as "1,128.50" or "25,000". */
export function plainAmount(minor: number): string {
  const fraction = minor % 100;
  return group(String(Math.floor(minor / 100))) + (fraction ? `.${String(fraction).padStart(2, "0")}` : "");
}
