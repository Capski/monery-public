import type { Currency } from "./money";

const ZONES: Record<Currency, string> = { HKD: "Asia/Hong_Kong", IDR: "Asia/Jakarta" };

export function localParts(instant: Date, zone: string): { day: string; time: string } {
  const text = instant.toLocaleString("sv-SE", { timeZone: zone });
  return { day: text.slice(0, 10), time: text.slice(11, 16) };
}

/** The date and time now in Hong Kong. */
export function hongKongNow(): { day: string; time: string } {
  return localParts(new Date(), ZONES.HKD);
}

export function isTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

/**
 * Keeps the clock time of the place where the payment happened: a time with an offset
 * is taken as written, and a UTC time is moved to Hong Kong (HKD) or Jakarta (IDR).
 */
export function parseWhen(value: unknown, currency: Currency): { day: string; time: string | null } | null {
  if (isDay(value)) return { day: value, time: null };
  if (typeof value !== "string") return null;
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i.exec(value.trim());
  if (!match || !isDay(match[1]) || match[2] > "23:59" || match[2].slice(3) > "59") return null;
  if (match[3]?.toUpperCase() === "Z") return localParts(new Date(`${match[1]}T${match[2]}:00Z`), ZONES[currency]);
  return { day: match[1], time: match[2] };
}

export function addDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export function isMonth(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function shiftMonth(month: string, count: number): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
}

export function monthName(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** `now` is today's date for the person looking. */
export function dayName(day: string, now: string): string {
  if (day === now) return "Today";
  if (day === addDays(now, -1)) return "Yesterday";
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
    ...(day.slice(0, 4) === now.slice(0, 4) ? {} : { year: "numeric" }),
  });
}
