# Log incoming money from your iPhone

The tracker reads money coming into HSBC, BCA and Jago from the notifications of their apps, not from emails. On iOS 27 a shortcut can pass that notification to the tracker. You need your `INGEST_KEY`. Treat it like a password, and do not share the shortcut with it inside.

**Not every wording has been tried.** Some are still guesses. Money that the tracker cannot read for certain waits on the Balances page, so you can add it by hand. Button names can differ a little on your phone.

## 1. Turn on the notifications

1. In the iPhone's **Settings > Notifications**, allow notifications for your HSBC, BCA and Jago apps.
2. In each bank app, turn on notifications for transactions:
   - **HSBC:** your profile > **Communication preferences** > **Notification preferences**. HSBC lists one for payments received by FPS.
   - **BCA mobile:** **m-Admin** > **Atur Notifikasi Transaksi**.
   - **Jago:** **More** > the wheel icon > **Notification Settings**.
3. If you have both BCA mobile and myBCA, use only one of them below. Otherwise the same money can be added twice.

A notification must show the amount. If a bank only says that something happened, the shortcut cannot read more than that.

## 2. Make the automation

1. Open **Shortcuts > Automation**, tap **+** and choose **Notification**.
2. Choose your HSBC, BCA and Jago apps, and **Reminders** for the test. Add no filter.
3. Choose **Run Immediately**, then create a new blank automation.
4. Add the action **Format Date**. Set the date to **Current Date**, the format to **ISO 8601**, and turn on **Include ISO 8601 Time**.
5. Add the action **Get Contents of URL**. Set the URL to `https://YOUR-APP.vercel.app/api/bank-notification` and open its details:
   - **Method:** POST
   - **Headers:** add `Authorization` with the value `Bearer YOUR-INGEST-KEY` (keep the space after Bearer)
   - **Request Body:** JSON, with these five **Text** fields:

   | Key | Value |
   |---|---|
   | `date` | Formatted Date |
   | `app` | Notification > App (its name) |
   | `title` | Notification > Title |
   | `subtitle` | Notification > Subtitle |
   | `body` | Notification > Body (or Message) |

6. Add the action **Show Notification** and let it show **Contents of URL**. Remove it once everything works.
7. Tap **Done**.

## 3. Test it

1. In Reminders, make a reminder named `You have received HKD5.00 from TEST` that is due in a minute, and wait for it. If the iPhone asks whether the shortcut may connect to the tracker, choose **Always Allow**.
2. The result should say `Test only` and `HK$5.00 in from TEST`. Nothing is saved.
3. Edit the automation and take **Reminders** out of its apps.
4. Move a small amount between two of your own banks, such as BCA to Jago, or ask someone to send you some, and see what the result says.

| The result says | Meaning |
|---|---|
| `added` | The money is in the tracker |
| `duplicate` | It was already there |
| `kept` | The app is not sure. The text waits on the Balances page |
| `ignored` | Not incoming money, and `reason` says why. The text is not saved |
| `app is empty` | Check the `app` field |
| `Wrong or missing key` | Check the `Authorization` header |

## Good to know

- **Payments are skipped here,** because the bank emails already report them.
- **Between your own banks:** the tracker makes it a transfer when both banks show the same name and amount. If only the amounts match, the Balances page asks you, and **Make it a transfer** joins the two.
- **BCA's admin fee** comes from its own myBCA notification and counts as spending. Other payments in the notifications are still skipped.
- **A transfer fee** that a bank includes in the payment itself makes the amounts differ, so those are not tied together.
- **No signal, no log.** If the phone is offline when the notification arrives, the money is not sent later. Add it by hand.
- **The notification's text is saved** as the note of the transaction, so you can check it.
