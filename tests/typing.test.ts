import { expect, it } from "vitest";
import { parseAmount, type Currency } from "@/lib/money";
import { pasteAmount, plainAmount, typeAmount, type TypedAmount } from "@/lib/typing";

/** Presses keys one at a time at the caret; "<" is delete. */
function press(keys: string, currency: Currency, start = "", caret = start.length): TypedAmount {
  let now: TypedAmount = { text: start, caret, fromComma: false };
  for (const key of keys) {
    const left = now.text.slice(0, now.caret);
    const kept = key === "<" ? left.slice(0, -1) : left + key;
    now = typeAmount(now, kept + now.text.slice(now.caret), kept.length, currency);
  }
  return now;
}

it.each([
  ["18275", "IDR", "18,275", 1827500], ["1250000", "IDR", "1,250,000", 125000000], ["1,250,000", "IDR", "1,250,000", 125000000],
  ["1.250.000", "IDR", "1,250,000", 125000000], ["25.000", "IDR", "25,000", 2500000], ["1234.50", "HKD", "1,234.50", 123450],
  ["1234,50", "HKD", "1,234.50", 123450], ["12,5", "HKD", "12.5", 1250], ["1,234", "HKD", "1,234", 123400],
  ["1,234,567.89", "HKD", "1,234,567.89", 123456789], ["12.345", "HKD", "12.34", 1234], [".5", "HKD", "0.5", 50],
  ["5.", "HKD", "5.", 500], ["1234<", "HKD", "123", 12300], ["12345<<", "IDR", "123", 12300], ["007", "HKD", "7", 700],
  ["1.2.3", "HKD", "1.23", 123], ["12a3", "HKD", "123", 12300],
] as const)("typing %s in %s shows %s", (keys, currency, text, minor) => {
  expect(press(keys, currency).text).toBe(text);
  expect(parseAmount(text, currency)).toBe(minor);
});

it("keeps the caret in place when a digit in the middle changes", () => {
  expect(press("9", "IDR", "1,234", 1)).toMatchObject({ text: "19,234", caret: 3 });
  expect(press("<", "IDR", "12,345", 2)).toMatchObject({ text: "1,345", caret: 2 });
  expect(press("<", "IDR", "12,345", 3)).toMatchObject({ text: "1,345", caret: 2 });
  expect(press("<<", "IDR", "12,345", 3)).toMatchObject({ text: "345", caret: 0 });
});

it("keeps a minus and tidies a pasted amount", () => {
  expect(press("-1500", "HKD").text).toBe("-1,500");
  expect(pasteAmount("Rp1.250.000", "IDR").text).toBe("1,250,000");
  expect(pasteAmount("-2000", "HKD").text).toBe("-2,000");
  expect(pasteAmount("abc", "HKD").text).toBe("abc");
});

it("reads every amount it fills in back as the same number", () => {
  for (const currency of ["HKD", "IDR"] as const)
    for (const minor of [1, 5, 10, 99, 100, 105, 99999, 100000, 100001, 1827500, 12345678, 99999999, 123456789012])
      expect(parseAmount(plainAmount(minor), currency)).toBe(minor);
});
