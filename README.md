# monery

A personal tracker for HSBC One, the HSBC Visa Gold credit card, BCA with its HKD pocket (Poket Valas), Bank Jago and Octopus. Hong Kong dollars and rupiah are never added together.

## Run it on your computer

You need Node.js 20.9 or newer.

```
npm install
npm run setup      # prints your sign-in password once
npm run dev        # then open http://localhost:3000
```

Without `DATABASE_URL` the app keeps its own database in `.data/` and fills it with made-up sample data. Delete `.data/` to start over. Set `SAMPLE_DATA=off` in `.env.local` to start empty.

`npm test` runs the tests.

## What counts as what

- A payment from a bank whose name mentions Octopus or 八達通 is a transfer to Octopus, not spending.
- If Octopus reports the same top-up within 3 days, the two are tied together and counted once.
- Money coming into HSBC One, BCA or Jago is read from the bank app's iPhone notification and counts as income. The bank email script only sends money going out.
- The admin fee of a BCA transfer comes from its notification too, and counts as spending.
- If one of your banks reports a payment and another reports the same amount coming in within 3 days, under the same name, it is a transfer between your own accounts. The same happens when you mark the payment as a transfer yourself.
- When the amounts match within a day but the names do not, the Balances page asks whether the two are one transfer. It also asks when a payment and a transfer added by hand look like the same one. **Make it a transfer** joins them, and **This is not a transfer** on the transfer's own page splits them again.
- A payment in a currency other than the account's own shows in spending but does not change that account's balance.
- The card's balance is negative while you owe money. A credit card purchase is spending on the day you buy. Paying the card bill from HSBC One is a transfer, so nothing counts twice.
- Money moved between BCA and its HKD pocket is a transfer with two amounts, the rupiah and the Hong Kong dollars.
- A payment in HKD that BCA reports is taken from the HKD pocket, because [BCA does that](https://www.bca.co.id/id/individu/layanan/e-banking/mybca/poket-valas) when the pocket has enough.
- Categories are guessed from the name (`lib/categories.ts`). Once you choose one for a name, new payments with that name follow it.
- **Set the real balance** on an account page adds a visible correction, which is neither spending nor income.

## Sending transactions in

See [docs/api.md](docs/api.md) for the private address and [docs/octopus-shortcut.md](docs/octopus-shortcut.md) and [docs/incoming-money.md](docs/incoming-money.md) for the iPhone steps.

## Putting it online

Follow [docs/go-online.md](docs/go-online.md) for Vercel with a Neon database. On any other host, set `DATABASE_URL`, `APP_PASSWORD` (or `APP_PASSWORD_HASH`), `SESSION_SECRET` and `INGEST_KEY`, and run `npm run db:setup` once.

An online copy never contains the sample data.
