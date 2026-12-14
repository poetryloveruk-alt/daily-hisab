-- Daily Hisab — Phase 1 schema
-- Run once in Supabase Dashboard -> SQL Editor (or `supabase db push`).
-- Idempotent where practical: safe to re-run.

create extension if not exists pgcrypto;

-- ============ profiles ============
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text not null default '',
  language text not null default 'ur' check (language in ('ur','en')),
  currency text not null default 'PKR',
  opening_balance numeric(14,2) not null default 0,
  avatar_url text,
  created_at timestamptz not null default now()
);

-- ============ committees ============
create table if not exists public.committees (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  monthly_amount numeric(14,2) not null default 0 check (monthly_amount >= 0),
  start_date date not null default current_date,
  total_months int not null default 12 check (total_months > 0),
  status text not null default 'active' check (status in ('active','completed','paused')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.committee_members (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  committee_id uuid not null references public.committees(id) on delete cascade,
  name text not null,
  phone text not null default '',
  photo_url text,
  turn_number int,
  joined_date date not null default current_date,
  status text not null default 'active' check (status in ('active','left','completed')),
  created_at timestamptz not null default now()
);

create table if not exists public.committee_payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  committee_id uuid not null references public.committees(id) on delete cascade,
  member_id uuid not null references public.committee_members(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  month_key text not null check (month_key ~ '^\d{4}-\d{2}$'),
  paid_date date not null default current_date,
  method text not null default 'cash' check (method in ('cash','jazzcash','easypaisa','bank','other')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.committee_draws (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  committee_id uuid not null references public.committees(id) on delete cascade,
  member_id uuid not null references public.committee_members(id) on delete cascade,
  draw_date date not null default current_date,
  month_key text not null check (month_key ~ '^\d{4}-\d{2}$'),
  method text not null default 'manual' check (method in ('manual','automatic')),
  amount numeric(14,2) not null default 0 check (amount >= 0),
  created_at timestamptz not null default now()
);

-- ============ udhaar ============
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  phone text not null default '',
  photo_url text,
  address text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.udhaar_transactions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  type text not null check (type in ('given','received')),
  amount numeric(14,2) not null check (amount > 0),
  txn_date date not null default current_date,
  due_date date,
  method text not null default 'cash' check (method in ('cash','jazzcash','easypaisa','bank','other')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ============ cash book ============
create table if not exists public.cashbook_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entry_date date not null default current_date,
  type text not null check (type in ('cash_in','cash_out')),
  category text not null default '',
  description text not null default '',
  amount numeric(14,2) not null check (amount > 0),
  method text not null default 'cash' check (method in ('cash','jazzcash','easypaisa','bank','other')),
  created_at timestamptz not null default now()
);

-- ============ expenses ============
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  expense_date date not null default current_date,
  scope text not null default 'personal' check (scope in ('personal','business')),
  category text not null default '',
  description text not null default '',
  amount numeric(14,2) not null check (amount > 0),
  method text not null default 'cash' check (method in ('cash','jazzcash','easypaisa','bank','other')),
  created_at timestamptz not null default now()
);

-- ============ reminders ============
create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  reminder_type text not null default 'custom' check (reminder_type in ('payment','committee','udhaar','custom')),
  due_date date not null default current_date,
  amount numeric(14,2) check (amount is null or amount >= 0),
  related_name text not null default '',
  notes text not null default '',
  status text not null default 'pending' check (status in ('pending','done')),
  created_at timestamptz not null default now()
);

-- ============ indexes ============
create index if not exists idx_committees_owner on public.committees(owner_id);
create index if not exists idx_committee_members_owner on public.committee_members(owner_id);
create index if not exists idx_committee_members_committee on public.committee_members(committee_id);
create index if not exists idx_committee_payments_owner on public.committee_payments(owner_id);
create index if not exists idx_committee_payments_committee on public.committee_payments(committee_id);
create index if not exists idx_committee_payments_member on public.committee_payments(member_id);
create index if not exists idx_committee_draws_owner on public.committee_draws(owner_id);
create index if not exists idx_committee_draws_committee on public.committee_draws(committee_id);
create index if not exists idx_customers_owner on public.customers(owner_id);
create index if not exists idx_udhaar_owner on public.udhaar_transactions(owner_id);
create index if not exists idx_udhaar_customer on public.udhaar_transactions(customer_id);
create index if not exists idx_cashbook_owner on public.cashbook_entries(owner_id);
create index if not exists idx_cashbook_date on public.cashbook_entries(owner_id, entry_date);
create index if not exists idx_expenses_owner on public.expenses(owner_id);
create index if not exists idx_expenses_date on public.expenses(owner_id, expense_date);
create index if not exists idx_reminders_owner on public.reminders(owner_id);
create index if not exists idx_reminders_due on public.reminders(owner_id, status, due_date);

-- ============ row level security ============
alter table public.profiles enable row level security;
alter table public.committees enable row level security;
alter table public.committee_members enable row level security;
alter table public.committee_payments enable row level security;
alter table public.committee_draws enable row level security;
alter table public.customers enable row level security;
alter table public.udhaar_transactions enable row level security;
alter table public.cashbook_entries enable row level security;
alter table public.expenses enable row level security;
alter table public.reminders enable row level security;

-- profiles: a user sees and edits only their own row
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles for select using (id = auth.uid());
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles for insert with check (id = auth.uid());
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists profiles_delete_own on public.profiles;
create policy profiles_delete_own on public.profiles for delete using (id = auth.uid());

-- owner-scoped policies for every data table
do $$
declare t text;
begin
  foreach t in array array['committees','committee_members','committee_payments','committee_draws',
                           'customers','udhaar_transactions','cashbook_entries','expenses','reminders']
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

-- ============ auto-create profile on sign up ============
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============ storage: private photos bucket ============
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do nothing;

-- Objects live under "<uid>/..."; only the owner can touch them.
drop policy if exists photos_select_own on storage.objects;
create policy photos_select_own on storage.objects for select
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists photos_insert_own on storage.objects;
create policy photos_insert_own on storage.objects for insert
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists photos_update_own on storage.objects;
create policy photos_update_own on storage.objects for update
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists photos_delete_own on storage.objects;
create policy photos_delete_own on storage.objects for delete
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ============ grants (RLS still restricts rows to the owner) ============
grant select, insert, update, delete on
  public.profiles, public.committees, public.committee_members,
  public.committee_payments, public.committee_draws, public.customers,
  public.udhaar_transactions, public.cashbook_entries, public.expenses,
  public.reminders
to authenticated;
