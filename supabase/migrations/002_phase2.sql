-- Daily Hisab — Phase 2 schema
-- Run once in Supabase Dashboard -> SQL Editor (or `supabase db push`), after 001_init.sql.
-- Idempotent where practical: safe to re-run.

-- ============ shop management ============
create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  phone text not null default '',
  address text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.shop_sales (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  sale_date date not null default current_date,
  amount numeric(14,2) not null check (amount > 0),
  method text not null default 'cash' check (method in ('cash','jazzcash','easypaisa','bank','other')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ============ stock & inventory ============
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  sku text not null default '',
  category text not null default '',
  purchase_price numeric(14,2) not null default 0 check (purchase_price >= 0),
  sale_price numeric(14,2) not null default 0 check (sale_price >= 0),
  stock_qty numeric(14,2) not null default 0 check (stock_qty >= 0),
  low_stock_alert numeric(14,2) not null default 5 check (low_stock_alert >= 0),
  unit text not null default 'pcs',
  photo_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  type text not null check (type in ('in','out')),
  qty numeric(14,2) not null check (qty > 0),
  movement_date date not null default current_date,
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ============ invoices ============
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  customer_name text not null,
  phone text not null default '',
  invoice_date date not null default current_date,
  due_date date,
  status text not null default 'unpaid' check (status in ('draft','paid','unpaid','overdue')),
  discount numeric(14,2) not null default 0 check (discount >= 0),
  tax_percent numeric(6,2) not null default 0 check (tax_percent >= 0),
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  description text not null,
  qty numeric(14,2) not null default 1 check (qty > 0),
  unit_price numeric(14,2) not null default 0 check (unit_price >= 0),
  created_at timestamptz not null default now()
);

-- ============ loans & installments ============
create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  person_name text not null,
  phone text not null default '',
  direction text not null default 'given' check (direction in ('taken','given')),
  principal numeric(14,2) not null check (principal > 0),
  start_date date not null default current_date,
  installment_amount numeric(14,2) not null default 0 check (installment_amount >= 0),
  total_installments int not null default 0 check (total_installments >= 0),
  due_day int not null default 1 check (due_day between 1 and 31),
  status text not null default 'active' check (status in ('active','completed')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.loan_payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  loan_id uuid not null references public.loans(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  paid_date date not null default current_date,
  method text not null default 'cash' check (method in ('cash','jazzcash','easypaisa','bank','other')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ============ rent management ============
create table if not exists public.rents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tenant_name text not null,
  phone text not null default '',
  property_name text not null default '',
  address text not null default '',
  monthly_rent numeric(14,2) not null default 0 check (monthly_rent >= 0),
  due_day int not null default 1 check (due_day between 1 and 31),
  start_date date not null default current_date,
  status text not null default 'active' check (status in ('active','vacated')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.rent_payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  rent_id uuid not null references public.rents(id) on delete cascade,
  month_key text not null check (month_key ~ '^\d{4}-\d{2}$'),
  amount numeric(14,2) not null check (amount > 0),
  paid_date date not null default current_date,
  method text not null default 'cash' check (method in ('cash','jazzcash','easypaisa','bank','other')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ============ bill payment & commission ============
create table if not exists public.bill_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  bill_type text not null default 'electricity'
    check (bill_type in ('electricity','gas','water','internet','mobile','other')),
  provider text not null default '',
  consumer_name text not null default '',
  consumer_number text not null default '',
  bill_amount numeric(14,2) not null check (bill_amount > 0),
  commission numeric(14,2) not null default 0 check (commission >= 0),
  entry_date date not null default current_date,
  status text not null default 'pending' check (status in ('pending','paid')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ============ CRM ============
create table if not exists public.crm_contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  phone text not null default '',
  email text not null default '',
  company text not null default '',
  category text not null default 'customer'
    check (category in ('customer','supplier','lead','other')),
  address text not null default '',
  notes text not null default '',
  photo_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.crm_followups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  contact_id uuid not null references public.crm_contacts(id) on delete cascade,
  followup_date date not null default current_date,
  note text not null default '',
  status text not null default 'pending' check (status in ('pending','done')),
  created_at timestamptz not null default now()
);

-- ============ indexes ============
create index if not exists idx_shops_owner on public.shops(owner_id);
create index if not exists idx_shop_sales_owner on public.shop_sales(owner_id);
create index if not exists idx_shop_sales_shop on public.shop_sales(shop_id);
create index if not exists idx_shop_sales_date on public.shop_sales(owner_id, sale_date);
create index if not exists idx_products_owner on public.products(owner_id);
create index if not exists idx_stock_movements_owner on public.stock_movements(owner_id);
create index if not exists idx_stock_movements_product on public.stock_movements(product_id);
create index if not exists idx_invoices_owner on public.invoices(owner_id);
create index if not exists idx_invoices_status on public.invoices(owner_id, status, due_date);
create index if not exists idx_invoice_items_owner on public.invoice_items(owner_id);
create index if not exists idx_invoice_items_invoice on public.invoice_items(invoice_id);
create index if not exists idx_loans_owner on public.loans(owner_id);
create index if not exists idx_loan_payments_owner on public.loan_payments(owner_id);
create index if not exists idx_loan_payments_loan on public.loan_payments(loan_id);
create index if not exists idx_rents_owner on public.rents(owner_id);
create index if not exists idx_rent_payments_owner on public.rent_payments(owner_id);
create index if not exists idx_rent_payments_rent on public.rent_payments(rent_id);
create index if not exists idx_rent_payments_month on public.rent_payments(owner_id, month_key);
create index if not exists idx_bill_entries_owner on public.bill_entries(owner_id);
create index if not exists idx_bill_entries_date on public.bill_entries(owner_id, entry_date);
create index if not exists idx_crm_contacts_owner on public.crm_contacts(owner_id);
create index if not exists idx_crm_followups_owner on public.crm_followups(owner_id);
create index if not exists idx_crm_followups_contact on public.crm_followups(contact_id);
create index if not exists idx_crm_followups_due on public.crm_followups(owner_id, status, followup_date);

-- ============ row level security ============
alter table public.shops enable row level security;
alter table public.shop_sales enable row level security;
alter table public.products enable row level security;
alter table public.stock_movements enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.loans enable row level security;
alter table public.loan_payments enable row level security;
alter table public.rents enable row level security;
alter table public.rent_payments enable row level security;
alter table public.bill_entries enable row level security;
alter table public.crm_contacts enable row level security;
alter table public.crm_followups enable row level security;

-- owner-scoped policies for every Phase 2 table
do $$
declare t text;
begin
  foreach t in array array['shops','shop_sales','products','stock_movements',
                           'invoices','invoice_items','loans','loan_payments',
                           'rents','rent_payments','bill_entries',
                           'crm_contacts','crm_followups']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_select_own', t);
    execute format('create policy %I on public.%I for select using (owner_id = auth.uid())', t || '_select_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert_own', t);
    execute format('create policy %I on public.%I for insert with check (owner_id = auth.uid())', t || '_insert_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_update_own', t);
    execute format('create policy %I on public.%I for update using (owner_id = auth.uid()) with check (owner_id = auth.uid())', t || '_update_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete_own', t);
    execute format('create policy %I on public.%I for delete using (owner_id = auth.uid())', t || '_delete_own', t);
  end loop;
end $$;

-- ============ grants (RLS still restricts rows to the owner) ============
grant select, insert, update, delete on
  public.shops, public.shop_sales, public.products, public.stock_movements,
  public.invoices, public.invoice_items, public.loans, public.loan_payments,
  public.rents, public.rent_payments, public.bill_entries,
  public.crm_contacts, public.crm_followups
to authenticated;
