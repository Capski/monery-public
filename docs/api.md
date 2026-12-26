# Sending transactions in

Every request is a `POST` with the header `Authorization: Bearer <INGEST_KEY>` and one JSON object. The key can add transactions but cannot read anything.

## `/api/transactions`

| Field | Value |
|---|---|
| `id` | Text that stays the same if the same payment is sent again, up to 200 characters, unique per source |
| `source` | `hsbc_hk` (HSBC One), `hsbc_visa` (Visa Gold credit card), `bca`, `jago`, `octopus` or `bca_valas` (the HKD pocket at BCA) |
| `date` | `2026-12-24T18:05:00+08:00`, or `2026-12-24` if there is no time |
| `amount` | Positive number or text, such as `128.50` |
| `currency` | `HKD` or `IDR` |
| `merchant` | Text, may be empty |
| `direction` | `out` or `in` |
| `note` | Optional text |

## `/api/octopus`

For the iPhone. Send `date` with the time, and either `title`, `subtitle` and `body` from the Wallet notification, or an `amount` that you typed in. An `id` is optional, because the app makes one from the contents.

## `/api/bank-notification`

For money coming in, from the iPhone. Send `date` with the time, `app` (the name of the app that sent the notification) and its `title`, `subtitle` and `body`. HSBC goes to HSBC One. BCA's admin fee is added as spending. Other payments, security codes and adverts are ignored and not kept. With any other app name nothing is saved, and `reason` says how the text would be read.

## Answers

| Code | Meaning |
|---|---|
| 201 | Added |
| 200 | Already there (`duplicate`), or not a payment (`ignored`) |
| 202 | An Octopus or bank message that the app cannot read for certain. It is `kept` and shown on the Balances page |
| 400, 422 | Something in the data is wrong, and `error` says what. Sending it again will not help |
| 401 | Wrong key |
| 500 and up | Try again later |
