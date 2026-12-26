import { guessCategory, NO_CATEGORY_VALUE } from "./categories";
import { addDays } from "./dates";
import { db, type Sql } from "./db";
import type { Currency } from "./money";
import { MENTIONS_OCTOPUS, UNNAMED_PAYMENT } from "./octopus";

export type Direction = "in" | "out";
export type Kind = "spending" | "income" | "transfer" | "adjustment";

export interface Account {
  id: string;
  name: string;
  currency: Currency;
  /** On a credit card the balance is below zero by what is owed. */
  isCredit: boolean;
  balance: number;
}

export interface Transaction {
  id: number;
  source: string;
  accountId: string;
  day: string;
  time: string | null;
  amount: number;
  currency: Currency;
  direction: Direction;
  kind: Kind;
  category: string | null;
  merchant: string;
  note: string;
  counterAccountId: string | null;
  counterAmount: number | null;
  /** The receiving account reported this transfer too. */
  confirmed: boolean;
  /** Another row is counted as part of this one. */
  tied: boolean;
}

export interface PostedTransaction {
  source: string;
  externalId: string;
  day: string;
  time: string | null;
  amount: number;
  currency: Currency;
  merchant: string;
  direction: Direction;
  note?: string;
  reportedBalance?: number | null;
}

/** A notification from Octopus or a bank that the app could not read. */
export interface UnreadMessage {
  externalId: string;
  body: string;
  day: string;
  time: string | null;
}

export interface EditableFields {
  accountId: string;
  day: string;
  /** When left out, an entry keeps the time it had, unless its day changes. */
  time?: string | null;
  amount: number;
  kind: Exclude<Kind, "adjustment">;
  category: string | null;
  merchant: string;
  note: string;
  counterAccountId: string | null;
  counterAmount: number | null;
}

/** A payment from HSBC One to the credit card, but not to another bank's card. GUESS: no real email about one has been seen yet. */
const PAYS_CARD_BILL = /visa gold|(?=.*hsbc).*credit card|滙豐.*信用卡/i;
/** The same payment as the card reports it. Other money in on a card is a refund. */
const CARD_BILL_PAID = /payment|autopay|thank you|繳款|付款|還款/i;

/**
 * Octopus does not say who paid for a top-up. A credit card is the assumed payer, so a
 * top-up is taken from it until a bank reports the payment or another account is chosen.
 */
const USUAL_TOP_UP_ACCOUNT = "hsbc_visa";

/** How far apart two accounts may date the same transfer. */
const MATCH_DAYS = 3;

/** The accounts that can receive a transfer from another own account and report it themselves, by email or notification. */
const BANKS = ["hsbc_hk", "bca", "jago", "bca_valas"];

// One writer at a time, so that a bank email and an Octopus post for the same top-up
// arriving together still find each other.
const lock = (sql: Sql) => sql.query("select pg_advisory_xact_lock(620114)");

/** Adds a transaction from the bank email script or the iPhone. A repeat of the same id adds nothing. */
export async function ingest(input: PostedTransaction): Promise<{ status: "added" | "duplicate"; id: number }> {
  return (await db()).transaction((sql) => ingestWith(sql, input));
}

export async function ingestWith(sql: Sql, input: PostedTransaction): Promise<{ status: "added" | "duplicate"; id: number }> {
  await lock(sql);
  const [existing] = await sql.query<{ id: number }>(
    "select id from transactions where source = $1 and external_id = $2",
    [input.source, input.externalId],
  );
  if (existing) return { status: "duplicate", id: Number(existing.id) };

  // BCA takes a card payment in Hong Kong dollars from the HKD pocket when that has money.
  const accountId = input.source === "bca" && input.currency === "HKD" ? "bca_valas" : input.source;
  let kind = kindOf(input);
  let paidInto = kind === "transfer" && input.direction === "out" && input.currency === "HKD"
    ? MENTIONS_OCTOPUS.test(input.merchant) ? "octopus" : "hsbc_visa"
    : null;
  if (kind === "income" && BANKS.includes(input.source)) {
    if (await cameFromOwnAccount(sql, input, accountId)) kind = "transfer";
  } else if (kind === "spending") {
    paidInto = await receivedByOwnAccount(sql, input, accountId);
    if (paidInto) kind = "transfer";
  }
  const category = kind === "spending" ? await suggestCategory(sql, input.merchant)
    : kind === "income" && input.source === "hsbc_visa" ? "Refund" : null;

  const [row] = await sql.query<{ id: number }>(
    `insert into transactions (source, external_id, account_id, occurred_on, occurred_time, amount_minor, currency,
       direction, kind, category, merchant, note, counter_account_id, counter_amount_minor, reported_balance_minor)
     values ($1, $2, $15, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) returning id`,
    [
      input.source, input.externalId, input.day, input.time, input.amount, input.currency, input.direction, kind,
      category, input.merchant, input.note ?? "", paidInto, paidInto ? input.amount : null,
      input.reportedBalance ?? null, accountId,
    ],
  );
  await matchReports(sql, Number(row.id));
  if (input.source === "octopus" && kind === "transfer") {
    await sql.query(
      "update transactions set counter_account_id = $2, counter_amount_minor = amount_minor where id = $1 and matched_to is null",
      [Number(row.id), USUAL_TOP_UP_ACCOUNT],
    );
  }
  return { status: "added", id: Number(row.id) };
}

function kindOf({ source, direction, merchant }: PostedTransaction): Kind {
  if (direction === "out") {
    const toOwnAccount = source !== "octopus" && MENTIONS_OCTOPUS.test(merchant) || source === "hsbc_hk" && PAYS_CARD_BILL.test(merchant);
    return toOwnAccount ? "transfer" : "spending";
  }
  return source === "octopus" || source === "hsbc_visa" && CARD_BILL_PAID.test(merchant) ? "transfer" : "income";
}

const plainName = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}*]/gu, "");

/** Whether two banks name the same person or company. One may cut a long name short, and either may hide letters behind asterisks. */
function sameName(one: string, other: string): boolean {
  const [short, long] = [plainName(one), plainName(other)].sort((a, b) => a.length - b.length);
  const pairs = [...short].map((letter, i) => [letter, long[i]]);
  const visible = pairs.filter(([a, b]) => a !== "*" && b !== "*");
  if (visible.some(([a, b]) => a !== b)) return false;
  const complete = short.length === long.length && visible.length === short.length;
  return visible.length > 0 && complete || visible.length >= 8;
}

/**
 * Whether incoming money left another own account. Either that transfer is already known, or
 * the other bank reported a payment of the same amount to the name that this money came from,
 * and that payment then becomes the transfer.
 */
async function cameFromOwnAccount(sql: Sql, input: PostedTransaction, accountId: string): Promise<boolean> {
  const range = [addDays(input.day, -MATCH_DAYS), addDays(input.day, MATCH_DAYS)];
  const [known] = await sql.query(
    `select 1 from transactions b join accounts a on a.id = b.counter_account_id
     where b.counter_account_id = $1 and a.currency = $2 and b.counter_amount_minor = $3 and b.kind = 'transfer' and b.direction = 'out'
       and b.deleted_at is null and b.matched_to is null and b.occurred_on between $4::date and $5::date
       and not exists (select 1 from transactions o where o.matched_to = b.id and o.direction = 'in') limit 1`,
    [accountId, input.currency, input.amount, ...range],
  );
  if (known) return true;

  const payments = await sql.query<{ id: number; merchant: string }>(
    `select id, merchant from transactions
     where kind = 'spending' and account_id <> $1 and currency = $2 and amount_minor = $3 and not category_by_user
       and deleted_at is null and occurred_on between $4::date and $5::date
     order by abs(occurred_on - $6::date), id`,
    [accountId, input.currency, input.amount, ...range, input.day],
  );
  const payment = payments.find((row) => sameName(row.merchant, input.merchant));
  if (!payment) return false;
  await sql.query(
    "update transactions set kind = 'transfer', category = null, counter_account_id = $2, counter_amount_minor = amount_minor where id = $1",
    [payment.id, accountId],
  );
  return true;
}

/** The own account whose bank already reported this payment as incoming money, from the same name. */
async function receivedByOwnAccount(sql: Sql, input: PostedTransaction, accountId: string): Promise<string | null> {
  const receipts = await sql.query<{ account_id: string; merchant: string }>(
    `select account_id, merchant from transactions
     where kind = 'income' and source = any($1) and account_id <> $2 and currency = $3 and amount_minor = $4 and category is null
       and deleted_at is null and occurred_on between $5::date and $6::date
     order by abs(occurred_on - $7::date), id`,
    [BANKS, accountId, input.currency, input.amount, addDays(input.day, -MATCH_DAYS), addDays(input.day, MATCH_DAYS), input.day],
  );
  return receipts.find((row) => sameName(row.merchant, input.merchant))?.account_id ?? null;
}

/** What the person last chose for this merchant, or else a guess from its name. */
async function suggestCategory(sql: Sql, merchant: string): Promise<string | null> {
  // Payments without a shop name have nothing in common, so one's category says nothing about the next.
  if (!merchant || merchant === UNNAMED_PAYMENT) return null;
  const [chosen] = await sql.query<{ category: string }>(
    `select category from transactions
     where lower(merchant) = lower($1) and category_by_user and category is not null and kind = 'spending' and deleted_at is null
     order by id desc limit 1`,
    [merchant],
  );
  return chosen?.category ?? guessCategory(merchant);
}

/**
 * A transfer between own accounts can be reported twice: by the account that pays and by the
 * one that is paid. The payer's row already moves the money, so the other row is tied to it
 * and counts for nothing.
 */
async function matchReports(sql: Sql, id: number): Promise<void> {
  await sql.query("update transactions set matched_to = null where id = $1", [id]);
  await release(sql, id, "keep those that still fit");
  const [row] = await sql.query<{
    account_id: string; kind: Kind; direction: Direction; day: string; amount: string;
    counter_account_id: string | null; counter_amount: string | null; own_currency: boolean;
  }>(
    `select t.account_id, t.kind, t.direction, t.occurred_on::text as day, t.amount_minor as amount, t.counter_account_id,
       t.counter_amount_minor as counter_amount, t.currency = a.currency as own_currency
     from transactions t join accounts a on a.id = t.account_id where t.id = $1 and t.deleted_at is null`,
    [id],
  );
  if (row?.kind !== "transfer") return;
  if (row.direction === "out" && row.counter_account_id === "octopus") await openTopUp(sql, row);

  if (row.direction === "in" && !row.counter_account_id && row.own_currency) {
    await sql.query(
      `update transactions set matched_to = (
         select b.id from transactions b
         where b.counter_account_id = $6 and b.kind = 'transfer' and b.direction = 'out' and b.deleted_at is null
           and b.matched_to is null and b.counter_amount_minor = $2 and b.occurred_on between $3::date and $4::date
           and not exists (select 1 from transactions o where o.matched_to = b.id and o.direction = 'in')
         order by abs(b.occurred_on - $5::date), b.id limit 1)
       where id = $1`,
      [id, row.amount, addDays(row.day, -MATCH_DAYS), addDays(row.day, MATCH_DAYS), row.day, row.account_id],
    );
  } else if (row.direction === "out" && row.counter_account_id) {
    await sql.query(
      `update transactions set matched_to = $1, kind = 'transfer' where id = (
         select o.id from transactions o join accounts a on a.id = o.account_id and a.currency = o.currency
         where o.account_id = $6 and o.direction = 'in' and o.deleted_at is null
           and not exists (select 1 from transactions m where m.matched_to = $1 and m.direction = 'in')
           and (o.kind = 'transfer' or o.kind = 'income' and o.category is null and o.source = any($7))
           and o.counter_account_id is null and o.matched_to is null
           and o.amount_minor = $2 and o.occurred_on between $3::date and $4::date
         order by abs(o.occurred_on - $5::date), o.id limit 1)`,
      [id, row.counter_amount, addDays(row.day, -MATCH_DAYS), addDays(row.day, MATCH_DAYS), row.day, row.counter_account_id, BANKS],
    );
  }
}

/**
 * Lets a bank's report of a top-up be tied to Octopus's own report of it, by taking back the
 * payer that report was given. A payer that was chosen by hand stays, unless it is this bank.
 */
async function openTopUp(sql: Sql, payment: { account_id: string; day: string; counter_amount: string | null }): Promise<void> {
  const same = `account_id = 'octopus' and kind = 'transfer' and direction = 'in' and matched_to is null and deleted_at is null
    and amount_minor = $1 and occurred_on between $2::date and $3::date`;
  await sql.query(
    `update transactions set counter_account_id = null, counter_amount_minor = null where id = (
       select id from transactions where ${same} and counter_account_id in ($4, $5)
         and not exists (select 1 from transactions where ${same} and counter_account_id is null)
       order by counter_account_id = $4 desc, abs(occurred_on - $6::date), id limit 1)`,
    [
      payment.counter_amount, addDays(payment.day, -MATCH_DAYS), addDays(payment.day, MATCH_DAYS),
      payment.account_id, USUAL_TOP_UP_ACCOUNT, payment.day,
    ],
  );
}

/** Unties the rows that were counted as part of this one. Money that a bank reported coming in is income again. */
async function release(sql: Sql, id: number, which: "all" | "keep those that still fit"): Promise<void> {
  await sql.query(
    `update transactions o set matched_to = null, kind = case when o.direction = 'in' and o.account_id = any($2) then 'income' else o.kind end
     from transactions t
     where o.matched_to = t.id and t.id = $1 and ($3 or not (
       t.kind = 'transfer' and t.direction = 'out' and t.deleted_at is null and t.counter_account_id is not null
       and case when o.direction = 'in' then o.account_id = t.counter_account_id and o.amount_minor = t.counter_amount_minor
           else o.account_id = t.account_id and o.amount_minor = t.amount_minor and o.counter_account_id = t.counter_account_id end))`,
    [id, BANKS, which === "all"],
  );
}

/** How far apart the two sides of a suggested transfer may be. The hours count when both times are known. */
const SUGGEST_DAYS = 1;
const SUGGEST_HOURS = 3;

export interface TransferSuggestion {
  /** The payment that a bank or the person recorded as spending. */
  payment: Transaction;
  /** Either the same amount coming into another own account, or a transfer added by hand for the same payment. */
  other: Transaction;
}

/**
 * Payments that look like a transfer between own accounts, when the names were not alike enough
 * to be sure. An equal amount alone is no sign: a shop can cost the same as a transfer that day.
 */
export async function listTransferSuggestions(): Promise<TransferSuggestion[]> {
  return suggestions(await db());
}

async function suggestions(sql: Sql): Promise<TransferSuggestion[]> {
  const pairs = await sql.query<{ payment: number; other: number }>(
    `select p.id as payment, o.id as other
     from transactions p
     join accounts pa on pa.id = p.account_id and pa.currency = p.currency and not pa.is_credit
     join transactions o on o.currency = p.currency and o.amount_minor = p.amount_minor and o.id <> p.id
       and abs(o.occurred_on - p.occurred_on) <= $1 and o.deleted_at is null and o.matched_to is null
     join accounts oa on oa.id = o.account_id and oa.currency = o.currency and not oa.is_credit
     where p.kind = 'spending' and p.deleted_at is null and p.matched_to is null
       and (o.kind = 'income' and o.account_id <> p.account_id
         or o.kind = 'transfer' and o.direction = 'out' and o.source = 'manual' and p.source <> 'manual'
           and o.account_id = p.account_id and o.counter_account_id is not null)
       and not exists (select 1 from transfer_refusals r where r.payment_id = p.id and r.other_id = o.id)`,
    [SUGGEST_DAYS],
  );
  if (!pairs.length) return [];

  const rows = await sql.query<Transaction>(`select ${COLUMNS} from transactions t where t.id = any($1)`,
    [[...new Set(pairs.flatMap((pair) => [pair.payment, pair.other]))]]);
  const byId = new Map(rows.map((row) => [Number(row.id), toTransaction(row)]));
  const minute = ({ day, time }: Transaction) => Date.parse(`${day}T${time ?? "12:00"}Z`);
  const ranked = pairs
    .map((pair) => ({ payment: byId.get(Number(pair.payment))!, other: byId.get(Number(pair.other))! }))
    .map((pair) => ({
      pair,
      // A transfer added by hand is the surest sign, then the same name, then how close in time they are.
      rank: pair.other.kind === "transfer" ? 0 : sameName(pair.payment.merchant, pair.other.merchant) ? 1 : 2,
      apart: Math.abs(minute(pair.payment) - minute(pair.other)),
    }))
    .filter(({ pair: { payment, other }, apart }) => sameName(payment.merchant, other.merchant)
      || payment.category === null && (!payment.time || !other.time || apart <= SUGGEST_HOURS * 3_600_000))
    .sort((a, b) => a.rank - b.rank || a.apart - b.apart || b.pair.payment.id - a.pair.payment.id);
  const used = new Set<number>();
  return ranked.flatMap(({ pair }) => {
    if (used.has(pair.payment.id) || used.has(pair.other.id)) return [];
    used.add(pair.payment.id).add(pair.other.id);
    return [pair];
  });
}

/** Turns a suggested pair into one transfer. Does nothing if the pair is no longer suggested. */
export async function acceptTransfer(paymentId: number, otherId: number): Promise<boolean> {
  return (await db()).transaction(async (sql) => {
    await lock(sql);
    const { other } = (await suggestions(sql)).find((pair) => pair.payment.id === paymentId && pair.other.id === otherId) ?? {};
    if (!other) return false;
    const byHand = other.kind === "transfer";
    await sql.query(
      `update transactions set kind = 'transfer', category = null, category_by_user = false,
         counter_account_id = $2, counter_amount_minor = $3 where id = $1`,
      [paymentId, byHand ? other.counterAccountId : other.accountId, byHand ? other.counterAmount : other.amount],
    );
    // What the other account reported about the transfer added by hand now belongs to the payment.
    if (byHand) await sql.query("update transactions set matched_to = $1 where matched_to = $2", [paymentId, otherId]);
    await sql.query("update transactions set kind = 'transfer', category = null, category_by_user = false, matched_to = $1 where id = $2", [paymentId, otherId]);
    await matchReports(sql, paymentId);
    return true;
  });
}

export async function refuseTransfer(paymentId: number, otherId: number): Promise<void> {
  await (await db()).query(
    `insert into transfer_refusals (payment_id, other_id)
     select p.id, o.id from transactions p, transactions o where p.id = $1 and o.id = $2 on conflict do nothing`,
    [paymentId, otherId],
  );
}

/** Whether a transfer can be split again into the entries it was made from. */
export const canSplit = (row: Transaction) => row.kind === "transfer" && row.tied && BANKS.includes(row.counterAccountId ?? "");

/** Undoes a transfer that was made from two entries, and does not suggest them again. */
export async function splitTransfer(id: number): Promise<void> {
  await (await db()).transaction(async (sql) => {
    await lock(sql);
    const [row] = (await sql.query<Transaction>(`select ${COLUMNS} from transactions t where t.id = $1 and t.deleted_at is null`, [id])).map(toTransaction);
    if (!row || !canSplit(row)) return;
    const tied = await sql.query<{ id: number; direction: Direction }>("select id, direction from transactions where matched_to = $1", [id]);
    await sql.query(
      "insert into transfer_refusals (payment_id, other_id) select $1, unnest($2::bigint[]) on conflict do nothing",
      [id, tied.map((other) => other.id)],
    );
    await release(sql, id, "all");
    await sql.query(
      "update transactions set kind = 'spending', category = $2, counter_account_id = null, counter_amount_minor = null where id = $1",
      [id, await suggestCategory(sql, row.merchant)],
    );
    // A transfer added by hand stands on its own again, together with what the other account reported.
    for (const other of tied) if (other.direction === "out") await matchReports(sql, Number(other.id));
  });
}

const BALANCES = `
  select a.id, a.name, a.currency, a.is_credit as "isCredit", (a.opening_minor
    + coalesce((select sum(case when t.direction = 'in' then t.amount_minor else -t.amount_minor end) from transactions t
        where t.account_id = a.id and t.currency = a.currency and t.matched_to is null and t.deleted_at is null), 0)
    + coalesce((select sum(case when t.direction = 'out' then t.counter_amount_minor else -t.counter_amount_minor end) from transactions t
        where t.counter_account_id = a.id and t.matched_to is null and t.deleted_at is null), 0))::bigint as balance
  from accounts a order by a.sort`;

export async function listAccounts(sql?: Sql): Promise<Account[]> {
  const rows = await (sql ?? (await db())).query<Account>(BALANCES);
  return rows.map((row) => ({ ...row, balance: Number(row.balance) }));
}

/** The clock time at which an entry reached the app, if that was on its own day. Some bank emails give no time, and this puts them in order. */
const ARRIVED = `(select case when at::date = t.occurred_on then to_char(at, 'HH24:MI') end
  from (select t.created_at at time zone case t.currency when 'HKD' then 'Asia/Hong_Kong' else 'Asia/Jakarta' end as at) arrival)`;

const COLUMNS = `t.id, t.source, t.account_id as "accountId", t.occurred_on::text as day, t.occurred_time as time,
  t.amount_minor as amount, t.currency, t.direction, t.kind, t.category, t.merchant, t.note,
  t.counter_account_id as "counterAccountId", t.counter_amount_minor as "counterAmount",
  exists (select 1 from transactions m where m.matched_to = t.id and m.direction = 'in') as confirmed,
  exists (select 1 from transactions m where m.matched_to = t.id) as tied`;

function toTransaction(row: Transaction): Transaction {
  return {
    ...row,
    id: Number(row.id),
    amount: Number(row.amount),
    counterAmount: row.counterAmount === null ? null : Number(row.counterAmount),
  };
}

export interface HistoryFilter {
  account?: string;
  currency?: Currency;
  /** Only what moved money in an account of this currency. */
  holds?: Currency;
  /** Money in is income and money out is spending. Transfers are neither. */
  way?: Direction;
  month?: string;
  category?: string;
  search?: string;
  limit: number;
}

export async function listTransactions(filter: HistoryFilter): Promise<{ rows: Transaction[]; more: boolean }> {
  const where = ["t.deleted_at is null", "t.matched_to is null"];
  const params: unknown[] = [];
  const bind = (value: unknown) => `$${params.push(value)}`;
  if (filter.account) {
    const p = bind(filter.account);
    where.push(`(t.account_id = ${p} or t.counter_account_id = ${p})`);
  }
  if (filter.currency) where.push(`t.currency = ${bind(filter.currency)}`);
  if (filter.holds) {
    where.push(`exists (select 1 from accounts a where a.id in (t.account_id, t.counter_account_id) and a.currency = ${bind(filter.holds)})`);
  }
  if (filter.way) where.push(`t.kind = ${bind(filter.way === "in" ? "income" : "spending")}`);
  if (filter.month) {
    const p = bind(`${filter.month}-01`);
    where.push(`t.occurred_on >= ${p}::date and t.occurred_on < ${p}::date + interval '1 month'`);
  }
  if (filter.category === NO_CATEGORY_VALUE) where.push("t.kind = 'spending' and t.category is null");
  else if (filter.category) where.push(`t.category = ${bind(filter.category)}`);
  if (filter.search) {
    const p = bind(`%${filter.search.replace(/[\\%_]/g, "\\$&")}%`);
    where.push(`(t.merchant ilike ${p} or t.note ilike ${p})`);
  }
  const rows = await (await db()).query<Transaction>(
    `select ${COLUMNS} from transactions t where ${where.join(" and ")}
     order by t.occurred_on desc, coalesce(t.occurred_time, ${ARRIVED}) desc nulls last, t.id desc limit ${bind(filter.limit + 1)}`,
    params,
  );
  return { rows: rows.slice(0, filter.limit).map(toTransaction), more: rows.length > filter.limit };
}

export async function getTransaction(id: number): Promise<Transaction | null> {
  const [row] = await (await db()).query<Transaction>(
    `select ${COLUMNS} from transactions t where t.id = $1 and t.deleted_at is null`, [id]);
  return row ? toTransaction(row) : null;
}

export interface CategoryTotal {
  currency: Currency;
  category: string | null;
  total: number;
  count: number;
}

/** Spending only: transfers between own accounts and balance corrections are left out. */
export async function spendingByCategory(month: string): Promise<CategoryTotal[]> {
  const rows = await (await db()).query<CategoryTotal>(
    `select currency, category, sum(amount_minor)::bigint as total, count(*)::int as count from transactions
     where kind = 'spending' and deleted_at is null
       and occurred_on >= $1::date and occurred_on < $1::date + interval '1 month'
     group by currency, category order by total desc`,
    [`${month}-01`],
  );
  return rows.map((row) => ({ ...row, total: Number(row.total) }));
}

export interface MonthTotal {
  currency: Currency;
  in: number;
  out: number;
}

/** A month's income and spending in each currency. Transfers between own accounts are neither. */
export async function monthTotals(month: string): Promise<MonthTotal[]> {
  const rows = await (await db()).query<MonthTotal>(
    `select currency,
       coalesce(sum(amount_minor) filter (where kind = 'income'), 0)::bigint as "in",
       coalesce(sum(amount_minor) filter (where kind = 'spending'), 0)::bigint as "out"
     from transactions
     where deleted_at is null and matched_to is null
       and occurred_on >= $1::date and occurred_on < $1::date + interval '1 month'
     group by currency`,
    [`${month}-01`],
  );
  return rows.map((row) => ({ currency: row.currency, in: Number(row.in), out: Number(row.out) }));
}

export async function countUncategorised(): Promise<number> {
  const [row] = await (await db()).query<{ count: number }>(
    "select count(*)::int as count from transactions where kind = 'spending' and category is null and deleted_at is null");
  return row.count;
}

export async function addManual(externalId: string, fields: EditableFields, currency: Currency): Promise<number> {
  return (await db()).transaction(async (sql) => {
    await lock(sql);
    const category = fields.category ?? (fields.kind === "spending" ? await suggestCategory(sql, fields.merchant) : null);
    const [row] = await sql.query<{ id: number }>(
      `insert into transactions (source, external_id, account_id, occurred_on, amount_minor, currency, direction, kind,
         category, category_by_user, merchant, note, counter_account_id, counter_amount_minor, occurred_time)
       values ('manual', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       on conflict (source, external_id) do update set external_id = excluded.external_id returning id`,
      [
        externalId, fields.accountId, fields.day, fields.amount, currency, fields.kind === "income" ? "in" : "out", fields.kind,
        category, fields.category !== null, fields.merchant, fields.note, fields.counterAccountId, fields.counterAmount, fields.time ?? null,
      ],
    );
    await matchReports(sql, Number(row.id));
    return Number(row.id);
  });
}

export async function updateTransaction(
  id: number,
  fields: EditableFields,
  currency: Currency,
  direction: Direction,
): Promise<void> {
  await (await db()).transaction(async (sql) => {
    await lock(sql);
    await sql.query(
      `update transactions set account_id = $2, amount_minor = $4, currency = $5, direction = $6, kind = $7,
         occurred_time = case when $13 then $14 when occurred_on = $3::date then occurred_time end, occurred_on = $3::date,
         category_by_user = $8::text is not null and (category_by_user or category is distinct from $8::text), category = $8::text,
         merchant = $9, note = $10, counter_account_id = $11, counter_amount_minor = $12
       where id = $1 and deleted_at is null and kind <> 'adjustment'`,
      [
        id, fields.accountId, fields.day, fields.amount, currency, direction, fields.kind, fields.category, fields.merchant,
        fields.note, fields.counterAccountId, fields.counterAmount, fields.time !== undefined, fields.time ?? null,
      ],
    );
    await matchReports(sql, id);
  });
}

/** The row stays behind, hidden, so that a repeated post of the same id cannot bring it back. */
export async function deleteTransaction(id: number): Promise<void> {
  await (await db()).transaction(async (sql) => {
    await lock(sql);
    await sql.query("update transactions set deleted_at = now() where id = $1", [id]);
    await matchReports(sql, id);
  });
}

/** Records the difference between the app's balance and the real one as a visible correction. */
export async function correctBalance(accountId: string, target: number, { day, time }: { day: string; time: string | null }): Promise<void> {
  await (await db()).transaction(async (sql) => {
    await lock(sql);
    const account = (await listAccounts(sql)).find((a) => a.id === accountId);
    if (!account || account.balance === target) return;
    const difference = target - account.balance;
    await sql.query(
      `insert into transactions (source, external_id, account_id, occurred_on, occurred_time, amount_minor, currency, direction, kind, merchant)
       values ('correction', $1, $2, $3, $7, $4, $5, $6, 'adjustment', 'Balance correction')`,
      [crypto.randomUUID(), accountId, day, Math.abs(difference), account.currency, difference > 0 ? "in" : "out", time],
    );
  });
}

/** The balance Octopus last showed in a notification, to compare with the app's own. */
export async function lastReportedBalance(accountId: string): Promise<{ balance: number; day: string; time: string | null } | null> {
  const [row] = await (await db()).query<{ balance: string; day: string; time: string | null }>(
    `select reported_balance_minor as balance, occurred_on::text as day, occurred_time as time from transactions
     where account_id = $1 and reported_balance_minor is not null
     order by occurred_on desc, occurred_time desc nulls last, id desc limit 1`,
    [accountId],
  );
  return row ? { ...row, balance: Number(row.balance) } : null;
}

export async function keepUnread(message: UnreadMessage): Promise<void> {
  await (await db()).query(
    `insert into unread_messages (external_id, body, occurred_on, occurred_time) values ($1, $2, $3, $4)
     on conflict (external_id) do nothing`,
    [message.externalId, message.body, message.day, message.time],
  );
}

export async function listUnread(): Promise<{ id: number; body: string; day: string; time: string | null }[]> {
  const rows = await (await db()).query<{ id: number; body: string; day: string; time: string | null }>(
    `select id, body, occurred_on::text as day, occurred_time as time from unread_messages
     where dismissed_at is null order by id desc limit 20`);
  return rows.map((row) => ({ ...row, id: Number(row.id) }));
}

export async function dismissUnread(id: number): Promise<void> {
  await (await db()).query("update unread_messages set dismissed_at = now() where id = $1", [id]);
}
