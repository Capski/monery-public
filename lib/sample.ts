import { addDays, hongKongNow } from "./dates";
import type { Sql } from "./db";
import { ingestWith } from "./ledger";

// Everything here is made up.
const OPENING = { hsbc_hk: 1_842_350, hsbc_visa: -86_000, octopus: 21_480, bca: 1_265_000_000, jago: 384_500_000, bca_valas: 65_000 };

type Line = [daysAgo: number, time: string, source: keyof typeof OPENING, amount: number, merchant: string, direction?: "in"];

const LINES: Line[] = [
  [0, "08:42", "octopus", 1240, "Train"],
  [0, "12:55", "octopus", 5800, "Fairwood"],
  [1, "19:20", "hsbc_visa", 31860, "PARKNSHOP"],
  [1, "18:31", "octopus", 1240, "Train"],
  [2, "20:05", "jago", 18_500_000, "Tokopedia"],
  [2, "13:10", "octopus", 1650, "7-Eleven"],
  [3, "09:00", "hsbc_hk", 50000, "OCTOPUS CARDS LTD"],
  [3, "09:01", "octopus", 50000, "Octopus top-up", "in"],
  [4, "21:12", "hsbc_visa", 9800, "Netflix"],
  [5, "11:46", "bca", 7_250_000, "Indomaret"],
  [6, "15:30", "hsbc_visa", 46800, "UNIQLO"],
  [7, "10:00", "bca", 65_000_000, "PLN"],
  [8, "18:44", "octopus", 1980, "Citybus"],
  [9, "14:22", "jago", 9_600_000, "Gojek"],
  [10, "16:08", "hsbc_hk", 12500, "Kwong Fat Trading"],
  [12, "19:40", "bca", 34_000_000, "Warung Bu Sri"],
  [14, "08:51", "octopus", 1240, "Train"],
  [16, "09:30", "hsbc_hk", 1_250_000, "Monthly allowance", "in"],
  [17, "10:00", "hsbc_hk", 86000, "Visa Gold credit card payment"],
  [18, "13:00", "hsbc_visa", 23400, "Watsons"],
  [21, "20:15", "jago", 42_500_000, "Shopee"],
  [23, "10:00", "bca", 500_000_000, "Transfer from family", "in"],
  [26, "12:35", "octopus", 4650, "McDonald's"],
  [29, "17:20", "hsbc_hk", 68000, "Cathay Cineplex"],
  [33, "18:00", "hsbc_hk", 28750, "Wellcome"],
  [35, "09:12", "octopus", 1240, "Train"],
  [38, "10:00", "bca", 61_200_000, "PLN"],
  [41, "12:05", "jago", 5_400_000, "Kopi Kenangan"],
  [46, "09:30", "hsbc_hk", 1_250_000, "Monthly allowance", "in"],
  [48, "21:00", "hsbc_hk", 154000, "Klook"],
];

export async function addSampleData(database: Sql & { transaction<T>(work: (sql: Sql) => Promise<T>): Promise<T> }): Promise<void> {
  await database.transaction(async (sql) => {
    const [{ count }] = await sql.query<{ count: number }>("select count(*)::int as count from transactions");
    if (count > 0) return;
    for (const [id, opening] of Object.entries(OPENING)) {
      await sql.query("update accounts set opening_minor = $2 where id = $1", [id, opening]);
    }
    const now = hongKongNow().day;
    for (const [index, [daysAgo, time, source, amount, merchant, direction]] of [...LINES.entries()].reverse()) {
      await ingestWith(sql, {
        source, externalId: `sample-${index}`, day: addDays(now, -daysAgo), time, amount,
        currency: source === "bca" || source === "jago" ? "IDR" : "HKD", merchant, direction: direction ?? "out",
      });
    }
  });
}
