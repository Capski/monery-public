# Put monery online

Vercel runs the app and Neon keeps the data. Both have a free plan. Button names can differ a little from the ones here.

**Never paste the secrets from steps 2 and 3 into a chat.** That includes the database address, because it holds a password.

## 1. Get the code

Put your own copy of this repository on your GitHub account.

## 2. Make your secrets

On your Windows PC, open **PowerShell** from the Start menu, paste this and press Enter:

```powershell
function New-Secret($n) { $b = New-Object byte[] $n; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ([BitConverter]::ToString($b) -replace '-').ToLower() }
"APP_PASSWORD=$(New-Secret 8)`r`nSESSION_SECRET=$(New-Secret 32)`r`nINGEST_KEY=$(New-Secret 32)" | Set-Clipboard
```

It shows nothing, but three lines are now on your clipboard. Paste them into a secure note in your password manager right away.

- `APP_PASSWORD` is what you type to sign in. You can change it to a long password of your own.
- `INGEST_KEY` is the key for the bank email script and the iPhone Shortcut.
- `SESSION_SECRET` you never need to type.

## 3. Copy the database address

1. In the [Neon console](https://console.neon.tech), open your project and click **Connect**.
2. Keep **Connection pooling** on and copy the connection string. It starts with `postgresql://`.
3. In the secure note, add a fourth line: `DATABASE_URL=` followed directly by that address, without quotes or spaces. If Neon copied more than the address, such as `psql '...'`, keep only the part from `postgresql://` up to the closing quote.

## 4. Create the Vercel project

1. Sign in at [vercel.com](https://vercel.com) with GitHub. For a new account, choose **Hobby**, the free plan.
2. Open [vercel.com/new](https://vercel.com/new). If `monery` is not listed, use the link there to give Vercel access to that repository.
3. Click **Import** next to `monery`.
4. Open **Environment Variables**, copy all four lines from the note, click the first **Key** box and paste. If the rows do not fill in at once, add them one by one.
5. Click **Deploy**. This also creates the tables in the database.

Do not add a database under **Storage** on Vercel. That would create a second one.

## 5. Check it

1. On the project page, open the address under **Domains**. It is the short one, such as `monery-abc.vercel.app`. The longer addresses of single deployments ask for a Vercel sign-in.
2. Sign in with `APP_PASSWORD`. The balances start at zero, without sample data.
3. Open each account and use **Set the real balance**.
4. On the iPhone, open the same address in Safari, tap **Share** and then **Add to Home Screen**.

## 6. Connect the bank emails and Octopus

- **Bank email script:** `ENDPOINT_URL` is your address plus `/api/transactions`, and `INGEST_KEY` is the one from step 2.
- **Octopus:** follow [octopus-shortcut.md](octopus-shortcut.md).
- **Money coming in:** follow [incoming-money.md](incoming-money.md).

## If something goes wrong

| You see | Do this |
|---|---|
| An error page after you deploy | Check that **Environment Variables** lists `DATABASE_URL`, `APP_PASSWORD`, `SESSION_SECRET` and `INGEST_KEY`. Then open **Deployments**, click **…** on the newest one and choose **Redeploy** |
| A Vercel sign-in page instead of monery | Use the short address, and check that **Settings > Deployment Protection** does not cover the production domain |
| `Wrong or missing key` from the script or Shortcut | Compare its key with your saved `INGEST_KEY` |
