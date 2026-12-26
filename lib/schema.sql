create table if not exists accounts (
  id text primary key,
  name text not null,
  currency text not null check (currency in ('HKD', 'IDR')),
  opening_minor bigint not null default 0,
  sort int not null default 0
);

-- On a credit card the balance is below zero by what is owed.
alter table accounts add column if not exists is_credit boolean not null default false;

insert into accounts (id, name, currency, sort, is_credit) values
  ('hsbc_hk', 'HSBC One', 'HKD', 1, false),
  ('hsbc_visa', 'Visa Gold Card', 'HKD', 2, true),
  ('octopus', 'Octopus', 'HKD', 3, false),
  ('bca', 'BCA', 'IDR', 4, false),
  ('jago', 'Bank Jago', 'IDR', 6, false),
  -- The foreign currency pocket (Poket Valas) inside the BCA account.
  ('bca_valas', 'BCA Poket Valas', 'HKD', 5, false)
on conflict (id) do update set name = excluded.name, sort = excluded.sort, is_credit = excluded.is_credit;

-- Amounts are whole numbers of 1/100 of the currency (cents, sen).
create table if not exists transactions (
  id bigserial primary key,
  source text not null,
  external_id text not null,
  account_id text not null references accounts (id),
  occurred_on date not null,
  occurred_time text,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency in ('HKD', 'IDR')),
  direction text not null check (direction in ('in', 'out')),
  kind text not null check (kind in ('spending', 'income', 'transfer', 'adjustment')),
  category text,
  category_by_user boolean not null default false,
  merchant text not null default '',
  note text not null default '',
  -- For a transfer between own accounts: the other account and what it received or gave.
  counter_account_id text references accounts (id),
  counter_amount_minor bigint check (counter_amount_minor > 0),
  -- Set when this row reports a transfer that another row already covers.
  matched_to bigint references transactions (id),
  reported_balance_minor bigint,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  -- This is what makes a repeated post harmless.
  unique (source, external_id)
);

-- Entries added by hand had no time until 25 December 2026. They were all added in Jakarta,
-- so those dated on the day they were added get the time of that moment.
update transactions set occurred_time = to_char(created_at at time zone 'Asia/Jakarta', 'HH24:MI')
  where source in ('manual', 'correction') and occurred_time is null and created_at < '2026-12-28T00:00:00+07:00'
    and occurred_on = (created_at at time zone 'Asia/Jakarta')::date;

create index if not exists transactions_day on transactions (occurred_on desc, id desc);

-- Octopus and bank notifications that the app could not read, kept so that no payment is lost.
create table if not exists unread_messages (
  id bigserial primary key,
  external_id text not null unique,
  body text not null,
  occurred_on date not null,
  occurred_time text,
  dismissed_at timestamptz
);

-- Pairs that the app suggested as one transfer and the person wants to keep apart.
create table if not exists transfer_refusals (
  payment_id bigint not null references transactions (id) on delete cascade,
  other_id bigint not null references transactions (id) on delete cascade,
  primary key (payment_id, other_id)
);

create table if not exists login_failures (
  ip_hash text not null,
  at timestamptz not null default now()
);
