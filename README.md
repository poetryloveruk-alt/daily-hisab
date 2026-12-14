# Daily Hisab

**Your Money. Your Records. One Place.**

A bilingual (Urdu / English) multi-user web app for committee management, udhaar (credit) records, cash book, expenses, reminders, shop sales, stock, invoices, loans, rent, bill commission and CRM. Every user has their own private account and data. Daily Hisab by Muhammad Adeel Ubaid.

## Stack

- **Frontend:** React + TypeScript + Vite + Tailwind CSS
- **Backend:** Supabase (PostgreSQL, Auth, Storage) with Row Level Security
- **Hosting:** Netlify (free plan)
- **Source:** GitHub

## Phase 1 modules

1. **Dashboard** — receivable, cash balance, monthly expenses, reminders, committees, recent activity, overdue lists.
2. **Committee Manager** — committees, members with photos, monthly installments, pending list per month, manual + automatic draw, winner history, printable receipts, report summary.
3. **Udhaar Manager** — customers with photos, given/received transactions, automatic remaining balance, due dates, overdue highlighting, printable/shareable receipts (WhatsApp).
4. **Cash Book** — cash in/out, opening/closing and running balance, daily + monthly reports.
5. **Expense Manager** — personal/business expenses, categories, monthly summary by category.
6. **Reminder Manager** — payment/committee/udhaar/custom reminders, overdue & due-today highlighting, in-app notification badge. Udhaar with a due date creates a reminder automatically.
7. **Profile/Settings** — name, phone, currency, language (Urdu RTL / English), opening cash balance.

## Phase 2 modules

8. **Shop Management** — multiple shops with daily sales records and daily/monthly totals.
9. **Stock & Inventory** — products with photos, stock in/out movements, low-stock alerts, inventory value.
10. **Invoice & Receipt Maker** — line items, discount/tax, auto totals, printable/shareable invoice.
11. **Loan & Installment Manager** — loans taken/given, installment payments, remaining balance, overdue highlighting.
12. **Rent Management** — tenants/properties, monthly rent payments, pending list, printable rent receipt.
13. **Bill Payment & Commission** — utility bill entries with commission totals (daily/monthly).
14. **CRM** — contacts (customer/supplier/lead) with follow-ups and due highlighting.

## Setup

### 1. Create the Supabase project

1. Sign in at [supabase.com](https://supabase.com) and create a new project (free plan) in your organization.
2. Open **SQL Editor**, paste the contents of `supabase/migrations/001_init.sql`, run it, then do the same with `supabase/migrations/002_phase2.sql` (Phase 2 tables). This creates all tables, enables Row Level Security with per-user policies, adds the profile trigger, and creates the private `photos` storage bucket with owner-only policies. The script is safe to re-run.
3. In **Authentication → URL Configuration**, set the Site URL to your Netlify URL (and add `http://localhost:5173` as a redirect URL for local development).
4. Go to **Project Settings → API** and copy the **Project URL** and the **anon / publishable key**. Never use the `service_role` key in the frontend.

### 2. Run locally

```bash
npm install
cp .env.example .env   # then fill in the two values
npm run dev
```

`.env`:

```
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-publishable-key
```

If these variables are missing, the app shows a setup screen explaining what to set — it never shows fake data.

### 3. Deploy on Netlify

1. Push this repository to GitHub.
2. In Netlify: **Add new site → Import an existing project → GitHub**, and pick the repository.
3. Build settings (also in `netlify.toml`):
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
4. In **Site configuration → Environment variables**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. Deploy. The SPA fallback is handled by `public/_redirects` and the redirect rule in `netlify.toml`.
6. After the first deploy, update the Supabase Auth **Site URL** to the Netlify URL.

## Security notes

- Every table has `owner_id` (profiles use `id`) and RLS policies so a user can only select/insert/update/delete their own rows.
- Photos live in the private `photos` bucket under `<user-id>/…`; storage policies restrict access to the owner, and the app displays them via short-lived signed URLs.
- The anon key is safe to expose in the browser because RLS enforces access. Keep the `service_role` key and database password secret — never commit them.

## Project structure

```
src/
  lib/         supabase client, i18n (en/ur), formatting, app context type
  components/  shared UI (buttons, cards, modals, receipts, avatar)
  pages/       Auth, Dashboard, Committees, Udhaar, CashBook, Expenses, Reminders,
               Shop, Stock, Invoices, Loans, Rent, Bills, Crm, Settings
  types.ts     TypeScript types matching the SQL schema
supabase/
  migrations/001_init.sql, 002_phase2.sql
```
