# Log Octopus payments from your iPhone

You need iOS 27, the app's address and your `INGEST_KEY`. Treat the key like a password, and do not share the shortcut with it inside.

**Why not the Wallet automation?** It runs when you tap Octopus, but it gives no amount and no shop, only the word "Octopus". Credit cards do give them. The notification that Wallet shows after a payment does contain the Octopus amount, and iOS 27 can start a shortcut from it.

**What the app reads.** It follows the wording of Octopus notifications such as `HK$7.20 for Train`, `HK$45.00 Purchase` and `+HK$150.00 Credit`. The shortcut itself has not run on a real iPhone yet, so button names can differ a little on your phone.

## 1. Check that the notification shows an amount

1. Look in **Settings > General > About**. If **iOS Version** is below 27, update first.
2. In **Settings > Notifications > Wallet**, allow notifications. In **Wallet**, open Octopus, tap the **…** button and turn on its notifications.
3. After an Octopus payment, a Wallet notification such as `HK$7.20 for Train` should appear. If yours shows no amount, stop here, because the shortcut cannot read it either.

## 2. Make the automation

1. Open **Shortcuts > Automation**, tap **+** and choose **Notification**.
2. Choose **Wallet** as the app, not the Octopus app. Add no filter. The tracker skips your other cards.
3. Choose **Run Immediately**, then create a new blank automation.
4. Add the action **Format Date**. Set the date to **Current Date**, the format to **ISO 8601**, and turn on **Include ISO 8601 Time**.
5. Add the action **Get Contents of URL**. Set the URL to `https://YOUR-APP.vercel.app/api/octopus` and open its details:
   - **Method:** POST
   - **Headers:** add `Authorization` with the value `Bearer YOUR-INGEST-KEY` (keep the space after Bearer)
   - **Request Body:** JSON, with these four **Text** fields:

   | Key | Value |
   |---|---|
   | `date` | Formatted Date |
   | `title` | Notification > Title |
   | `subtitle` | Notification > Subtitle |
   | `body` | Notification > Body |

6. Add the action **Show Notification** and let it show **Contents of URL**, so you can see what happened. Remove it once everything works.
7. Tap **Done**.

Then turn Octopus off in your old Wallet test automation, or delete that automation.

## 3. Test it without paying

1. In the automation, change the app from **Wallet** to **Reminders**.
2. In Reminders, make a reminder named `Octopus HK$4.90 for Train` that is due in a minute, and wait for it. The iPhone may ask whether the shortcut may connect to the tracker. Choose **Always Allow**.
3. The result should say `added`, and History should show Train with HK$4.90. Open that payment and delete it.
4. **Change the app back to Wallet.**

| The result says | Meaning |
|---|---|
| `added` | It worked |
| `duplicate` | This payment was already there |
| `kept` | The wording is new to the app. The text waits on the Balances page, so nothing is lost |
| `ignored` | It was not an Octopus payment, and `reason` says why |
| `Wrong or missing key` | Check the `Authorization` header |

## If you cannot use iOS 27

Make a **Wallet** automation (called **Transaction** on older iOS) for Octopus only, set to **Run Immediately**. Add **Ask for Input** (type **Number**, question "Octopus amount?") as the first action. Then do steps 4 and 5 above with two fields: `date` as above, and `amount` set to **Provided Input**. You type the amount after each tap.

## Good to know

- **No signal, no log.** If the phone is offline when you pay, that payment is not sent later. Add it by hand, or open Octopus in the tracker and use **Set the real balance**.
- **Balance check.** If the notification includes the new balance, the Octopus page shows it, so you can see whether a payment is missing.
- **Purchases have no shop name.** A train or bus is named, but everything else says only "Purchase", so the app shows "Octopus payment". Open it to add the shop and a category.
- **A "Credit" is a top-up.** It is a transfer from the Visa Gold Card to Octopus, not spending. If you paid another way, open it and change **From**. When the bank's email about the same top-up arrives, it is counted once.
