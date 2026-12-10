# ThangamOS

Shop software for **Sree Narayana Jewellery**: billing, customers, reports and day book.
Runs in the browser, on a phone (add to home screen), as a Windows app, or from a pendrive.
Works offline and syncs to Supabase when online.

## Modules

| Module | What it does |
| --- | --- |
| **Home** | Today's figures, Orders (convert to bill) and held bills, Pending balances with promised dates and reminders, gold 22K / silver rate, Day book, full backup |
| **Sales** | POS billing with GST and A4 tax invoice, estimates, orders, sales register, client accounts, repairs, Day-End closing |
| **Customers** | Visits, follow-ups, campaigns, places, customer reports, import phone contacts (.vcf) |
| **Reports** | Sales, collections, outstanding, old gold, GST and more — each with View, Print A4 and Excel |
| **Settings** | Shop name, address, phone, GSTIN, billing options, full backup and restore |

## Folder layout

```
index.html, sales.html, crm.html, reports.html   one page per module (same template); reports.html also holds Settings
js/            app scripts
css/           styles
sw.js, manifest.json, *.png                                   offline cache and phone install
supabase/      SQL to run in the Supabase SQL Editor (01 → 07) and SETUP_GUIDE.md
desktop/       Windows installer and pendrive build (Electron)
docs/          older notes
```

## Run locally

Any static file server works, for example:

```
npx serve .
```

Then open the address it prints. Without Supabase keys the app runs on this device only.

## Connect Supabase

1. Create a Supabase project.
2. In the SQL Editor run, in order: `01_schema.sql`, `02_security_rls.sql`, `03_functions.sql`, `05_places.sql`, `06_rates.sql`, `07_followups.sql`.
3. Create the login users (Authentication → Users), then edit and run `04_add_shop_and_user.sql`.
4. Put the **Project URL** and **publishable (anon) key** in `js/supabase-config.js`.

Details: [`supabase/SETUP_GUIDE.md`](supabase/SETUP_GUIDE.md).

> **Never commit the `service_role` / secret key.** Only the publishable key belongs in the code;
> row-level security in the SQL files keeps each shop's data private.
> If this repository is public, leave `js/supabase-config.js` empty in Git and fill it in on the server or device.

## Sign-in and offline

- Web and phone: sign in again every 7 days.
- Windows app and pendrive: sign in once; works offline up to 7 days, then needs the internet once (no password).
- Changes made offline wait in an outbox and upload automatically.

## Windows app

See [`desktop/README - HOW TO BUILD.txt`](desktop/README%20-%20HOW%20TO%20BUILD.txt).
On a Windows PC with Node.js LTS: run `desktop\build-installer.bat` → `desktop\dist\ThangamOS-Setup-1.0.0.exe`.
`desktop\build-pendrive.bat` makes the pendrive version.

## Backups

Home → **Backup all data** (or Settings → Download full backup) saves every module in one file.
Restore merges: nothing is deleted, and a record is only replaced when the backup's copy is newer.
