# Cloth Financing

One shop app for web and Android, with one Neon (Postgres) database.

## 1. Put the code on GitHub
Make a **private** repository and upload this folder (GitHub Desktop: Add local repository, then Publish).
Check that `.github/workflows/android.yml` is there.

## 2. Database (Neon)
Sign up at neon.tech, create a project, press **Connect** and copy the **pooled** connection string.
The app creates its own tables.
To wipe an old database first: open **SQL Editor** in Neon, paste all of `database/reset.sql` and press **Run**.
This deletes everything in that database's `public` schema. Choose the Singapore region for speed.

## 3. Website (Vercel)
At vercel.com choose **Add New > Project**, pick the repository, and add two Environment Variables:

| Name | Value |
| --- | --- |
| `DATABASE_URL` | the Neon connection string |
| `SETUP_CODE` | a long secret of your own, used once to create the shop |

Press Deploy. Open the website, create your shop with the setup code.

## 4. Android app
Every push to `main` tests, builds, signs and publishes `Cloth-Financing-1.0.N.apk` under **Releases** (tag `v1.0.N`).
If any step fails, nothing is released. It needs two repository secrets, `KEYSTORE_BASE64` and `KEYSTORE_PASSWORD`
(**Settings > Secrets and variables > Actions**). Keep a private backup of the key file and password: without them,
installed apps cannot be updated. To update a phone easily, add this repository's address in the Obtainium app.
The app opens https://saaq-cloth.vercel.app. To use another address, add the Actions variable `API_URL`
under **Settings > Secrets and variables > Actions > Variables** and run the workflow again.

## Customers
Add a name and number. Then in the customer's account:
- **Share link** opens their account in a browser, no login.
- **Share login** is for the app: name = their name, password = their phone number (they can change it).

## Correcting mistakes

The owner can edit an order (**Edit order**), a payment or money return (**Edit** in the statement), a previous balance, a customer, a cloth item and a category.

## Old balances and records

On a customer's account, **Add old balance** records money owed from before the app. It is not counted as a sale, and payments clear it first. **Reports > Download all records** saves every bill and payment as a CSV file for Excel. It is a copy to keep, not something the app can load back.

## User manual

`docs/Cloth-Financing-User-Manual.pdf` covers the shop owner and the customer, with pictures.

## Receipts
On a sale, a payment or a customer's statement you can send a WhatsApp message, or download/share a PDF or picture.

## Run on your own computer
`npm install`, copy `.env.example` to `.env`, fill it, `npm start`, open http://localhost:3000

## Security notes
- Keep the database string only in Vercel (or `.env`). Never commit it or send it in chat.
- Anyone who has a customer's private link can see that account. Use **New link** or **Turn off** to stop it.
- A phone number is an easy password to guess for people who know the customer. Ask customers to change it.
- Never commit a signing key or its password.
