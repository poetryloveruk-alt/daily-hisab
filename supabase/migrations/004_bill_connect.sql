-- Daily Hisab — Step 1: connect bills to stock, udhaar, cash book and shop sales.
-- Run once in Supabase Dashboard -> SQL Editor, AFTER 001/002/003 and BEFORE
-- deploying the matching app code. Idempotent where practical: safe to re-run.
--
-- What this adds:
--   * Link columns on invoices / invoice_items and invoice_id back-links on
--     stock_movements, udhaar_transactions, cashbook_entries, shop_sales.
--   * public.save_bill(...)  — one atomic RPC: a bill is saved completely
--     (stock deducted, cash posted, balance to udhaar, sale+profit snapshot)
--     or not at all. Passing p_invoice_id edits that bill by first reversing
--     its old postings inside the same transaction.
--   * public.delete_bill(...) — atomically reverses a bill's postings and
--     deletes the bill.
-- Existing RLS is unchanged for direct table access. save_bill/delete_bill are
-- SECURITY DEFINER (so the internal reversal helper stays uncallable by
-- clients), therefore they check auth.uid() ownership explicitly on the
-- invoice, customer, shop and every product before touching anything, and
-- stamp owner_id = auth.uid() on every row they insert.

-- ============ new columns ============
alter table public.invoices
  add column if not exists customer_id uuid references public.customers(id) on delete set null,
  add column if not exists shop_id uuid references public.shops(id) on delete set null,
  add column if not exists amount_paid numeric(14,2) not null default 0 check (amount_paid >= 0),
  add column if not exists amount_received numeric(14,2) not null default 0 check (amount_received >= 0),
  add column if not exists payment_method text
    check (payment_method is null or payment_method in ('cash','jazzcash','easypaisa','bank','udhaar')),
  add column if not exists total_amount numeric(14,2) not null default 0 check (total_amount >= 0),
  add column if not exists profit_amount numeric(14,2) not null default 0;

alter table public.invoice_items
  add column if not exists product_id uuid references public.products(id) on delete set null,
  add column if not exists purchase_price numeric(14,2) not null default 0 check (purchase_price >= 0);

alter table public.stock_movements
  add column if not exists invoice_id uuid references public.invoices(id) on delete set null;
alter table public.udhaar_transactions
  add column if not exists invoice_id uuid references public.invoices(id) on delete set null;
alter table public.cashbook_entries
  add column if not exists invoice_id uuid references public.invoices(id) on delete set null;
alter table public.shop_sales
  add column if not exists invoice_id uuid references public.invoices(id) on delete set null,
  add column if not exists profit numeric(14,2) not null default 0;

create index if not exists idx_invoices_customer on public.invoices(customer_id);
create index if not exists idx_invoices_shop on public.invoices(shop_id);
create index if not exists idx_invoice_items_product on public.invoice_items(product_id);
create index if not exists idx_stock_movements_invoice on public.stock_movements(invoice_id);
create index if not exists idx_udhaar_invoice on public.udhaar_transactions(invoice_id);
create index if not exists idx_cashbook_invoice on public.cashbook_entries(invoice_id);
create index if not exists idx_shop_sales_invoice on public.shop_sales(invoice_id);

-- Backfill total_amount for old invoices from their items (old zero-total
-- invoices keep total 0; nothing else about them changes). Only fills rows
-- that have never been through save_bill (payment_method is null) and still
-- show 0, so re-running this migration cannot clobber live totals.
update public.invoices inv
set total_amount = greatest(0, coalesce((
      select sum(ii.qty * ii.unit_price) from public.invoice_items ii
      where ii.invoice_id = inv.id), 0) - inv.discount)
    * (1 + inv.tax_percent / 100)
where inv.payment_method is null and inv.total_amount = 0;

-- ============ internal: reverse one bill's postings ============
-- Restores stock from the bill's own stock movements and deletes the linked
-- udhaar / cash book / shop sale / movement rows. Caller must already have
-- verified ownership of the invoice. Not granted to clients directly;
-- auth.uid() inside still returns the original caller, so the stock restore
-- is additionally owner-checked.
create or replace function public.reverse_bill_postings(p_invoice_id uuid)
returns void
language plpgsql
security invoker set search_path = public
as $$
begin
  update public.products p
  set stock_qty = p.stock_qty + m.qty
  from (
    select product_id, sum(qty) as qty
    from public.stock_movements
    where invoice_id = p_invoice_id and type = 'out'
    group by product_id
  ) m
  where p.id = m.product_id and p.owner_id = auth.uid();

  delete from public.stock_movements where invoice_id = p_invoice_id;
  delete from public.udhaar_transactions where invoice_id = p_invoice_id;
  delete from public.cashbook_entries where invoice_id = p_invoice_id;
  delete from public.shop_sales where invoice_id = p_invoice_id;
end;
$$;

revoke all on function public.reverse_bill_postings(uuid) from public, anon, authenticated;

-- ============ save_bill: create or edit a connected bill, atomically ============
-- p_items: jsonb array of {product_id (nullable), description, qty, unit_price}.
-- Purchase price is snapshotted from the product row, never trusted from client.
-- Returns jsonb: invoice_id, total, amount_paid, amount_received, change,
-- balance, profit, status.
create or replace function public.save_bill(
  p_invoice_id uuid,
  p_customer_id uuid,
  p_shop_id uuid,
  p_customer_name text,
  p_phone text,
  p_invoice_date date,
  p_due_date date,
  p_discount numeric,
  p_tax_percent numeric,
  p_notes text,
  p_payment_method text,
  p_amount_received numeric,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_invoice_id uuid := p_invoice_id;
  v_subtotal numeric := 0;
  v_freetext_subtotal numeric := 0;
  v_product_cost numeric := 0;
  v_after_discount numeric;
  v_total numeric;
  v_received numeric := greatest(0, coalesce(p_amount_received, 0));
  v_paid numeric;
  v_balance numeric;
  v_change numeric;
  v_profit numeric;
  v_status text;
  v_item jsonb;
  v_product record;
  v_needed record;
begin
  if v_uid is null then
    raise exception 'NOT_SIGNED_IN';
  end if;
  if p_payment_method not in ('cash','jazzcash','easypaisa','bank','udhaar') then
    raise exception 'INVALID_PAYMENT_METHOD';
  end if;
  if coalesce(p_discount, 0) < 0 or coalesce(p_tax_percent, 0) < 0 then
    raise exception 'INVALID_DISCOUNT_OR_TAX';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'NO_ITEMS';
  end if;
  if p_customer_id is not null and not exists (
    select 1 from public.customers where id = p_customer_id and owner_id = v_uid) then
    raise exception 'CUSTOMER_NOT_FOUND';
  end if;
  if p_shop_id is not null and not exists (
    select 1 from public.shops where id = p_shop_id and owner_id = v_uid) then
    raise exception 'SHOP_NOT_FOUND';
  end if;

  -- Editing: lock the bill, verify ownership, reverse its old postings first
  -- (same transaction — if anything below fails, the reversal rolls back too).
  if v_invoice_id is not null then
    perform 1 from public.invoices
    where id = v_invoice_id and owner_id = v_uid
    for update;
    if not found then
      raise exception 'INVOICE_NOT_FOUND';
    end if;
    perform public.reverse_bill_postings(v_invoice_id);
    delete from public.invoice_items where invoice_id = v_invoice_id;
  end if;

  -- Validate items and totals.
  for v_item in select * from jsonb_array_elements(p_items) loop
    if coalesce((v_item ->> 'qty')::numeric, 0) <= 0
       or coalesce((v_item ->> 'unit_price')::numeric, -1) < 0 then
      raise exception 'INVALID_ITEM';
    end if;
    v_subtotal := v_subtotal
      + (v_item ->> 'qty')::numeric * (v_item ->> 'unit_price')::numeric;
    if nullif(v_item ->> 'product_id', '') is null then
      v_freetext_subtotal := v_freetext_subtotal
        + (v_item ->> 'qty')::numeric * (v_item ->> 'unit_price')::numeric;
    end if;
  end loop;
  if not exists (
    select 1 from jsonb_array_elements(p_items) e
    where (e ->> 'unit_price')::numeric > 0) then
    raise exception 'ZERO_TOTAL';
  end if;

  v_after_discount := greatest(0, v_subtotal - coalesce(p_discount, 0));
  v_total := round(v_after_discount * (1 + coalesce(p_tax_percent, 0) / 100), 2);
  if v_total <= 0 then
    raise exception 'ZERO_TOTAL';
  end if;

  -- Payment maths. 'udhaar' means nothing received now.
  if p_payment_method = 'udhaar' then
    v_received := 0;
  end if;
  v_paid := least(v_received, v_total);
  v_balance := v_total - v_paid;
  v_change := v_received - v_paid;
  if v_balance > 0 and p_customer_id is null then
    raise exception 'CUSTOMER_REQUIRED_FOR_UDHAAR';
  end if;
  v_status := case when v_balance <= 0 then 'paid' else 'unpaid' end;

  -- Lock every referenced product (ordered, to avoid deadlocks), verify
  -- ownership and stock, and snapshot purchase cost. No negative stock:
  -- the whole bill is refused and the available quantity is reported.
  for v_needed in
    select (e ->> 'product_id')::uuid as product_id,
           sum((e ->> 'qty')::numeric) as qty
    from jsonb_array_elements(p_items) e
    where nullif(e ->> 'product_id', '') is not null
    group by 1
    order by 1
  loop
    select id, name, unit, stock_qty, purchase_price into v_product
    from public.products
    where id = v_needed.product_id and owner_id = v_uid
    for update;
    if not found then
      raise exception 'PRODUCT_NOT_FOUND';
    end if;
    if v_product.stock_qty < v_needed.qty then
      raise exception 'INSUFFICIENT_STOCK: % — available % %',
        v_product.name, v_product.stock_qty, v_product.unit;
    end if;
    v_product_cost := v_product_cost + v_needed.qty * v_product.purchase_price;
  end loop;

  -- Profit snapshot: discounted sale value minus product cost; free-text
  -- lines count at zero profit (their cost is unknown). Tax is excluded.
  v_profit := round(v_after_discount - v_product_cost - v_freetext_subtotal, 2);

  -- Insert or update the invoice itself.
  if v_invoice_id is null then
    insert into public.invoices (
      owner_id, customer_id, shop_id, customer_name, phone, invoice_date,
      due_date, status, discount, tax_percent, notes,
      amount_paid, amount_received, payment_method, total_amount, profit_amount)
    values (
      v_uid, p_customer_id, p_shop_id,
      coalesce(nullif(trim(p_customer_name), ''), 'Walk-in'),
      coalesce(p_phone, ''), coalesce(p_invoice_date, current_date),
      p_due_date, v_status, coalesce(p_discount, 0), coalesce(p_tax_percent, 0),
      coalesce(p_notes, ''), v_paid, v_received, p_payment_method, v_total, v_profit)
    returning id into v_invoice_id;
  else
    update public.invoices set
      customer_id = p_customer_id, shop_id = p_shop_id,
      customer_name = coalesce(nullif(trim(p_customer_name), ''), 'Walk-in'),
      phone = coalesce(p_phone, ''),
      invoice_date = coalesce(p_invoice_date, current_date),
      due_date = p_due_date, status = v_status,
      discount = coalesce(p_discount, 0), tax_percent = coalesce(p_tax_percent, 0),
      notes = coalesce(p_notes, ''),
      amount_paid = v_paid, amount_received = v_received,
      payment_method = p_payment_method, total_amount = v_total,
      profit_amount = v_profit
    where id = v_invoice_id and owner_id = v_uid;
  end if;

  -- Items, with purchase-price snapshot from the product row.
  insert into public.invoice_items (
    owner_id, invoice_id, product_id, description, qty, unit_price, purchase_price)
  select v_uid, v_invoice_id,
         nullif(e ->> 'product_id', '')::uuid,
         coalesce(nullif(trim(e ->> 'description'), ''), 'Item'),
         (e ->> 'qty')::numeric,
         (e ->> 'unit_price')::numeric,
         coalesce(pr.purchase_price, 0)
  from jsonb_array_elements(p_items) e
  left join public.products pr
    on pr.id = nullif(e ->> 'product_id', '')::uuid and pr.owner_id = v_uid;

  -- Deduct stock + movement rows (aggregated per product).
  for v_needed in
    select (e ->> 'product_id')::uuid as product_id,
           sum((e ->> 'qty')::numeric) as qty
    from jsonb_array_elements(p_items) e
    where nullif(e ->> 'product_id', '') is not null
    group by 1
  loop
    update public.products
    set stock_qty = stock_qty - v_needed.qty
    where id = v_needed.product_id and owner_id = v_uid;

    insert into public.stock_movements (
      owner_id, product_id, invoice_id, type, qty, movement_date, notes)
    values (
      v_uid, v_needed.product_id, v_invoice_id, 'out', v_needed.qty,
      coalesce(p_invoice_date, current_date), 'Bill');
  end loop;

  -- Money actually received goes to the cash book (galla).
  if v_paid > 0 then
    insert into public.cashbook_entries (
      owner_id, invoice_id, entry_date, type, category, description, amount, method)
    values (
      v_uid, v_invoice_id, coalesce(p_invoice_date, current_date),
      'cash_in', 'Sale',
      'Bill — ' || coalesce(nullif(trim(p_customer_name), ''), 'Walk-in'),
      v_paid, p_payment_method);
  end if;

  -- Unpaid balance goes to the selected customer's udhaar ledger.
  if v_balance > 0 then
    insert into public.udhaar_transactions (
      owner_id, customer_id, invoice_id, type, amount, txn_date, due_date, method, notes)
    values (
      v_uid, p_customer_id, v_invoice_id, 'given', v_balance,
      coalesce(p_invoice_date, current_date), p_due_date,
      case when p_payment_method = 'udhaar' then 'other' else p_payment_method end,
      'Bill balance');
  end if;

  -- Sale + profit snapshot for shop reporting (only when a shop is chosen;
  -- shop_sales.shop_id is NOT NULL in 002). Full bill total is the sale,
  -- even when part of it is still udhaar.
  if p_shop_id is not null then
    insert into public.shop_sales (
      owner_id, shop_id, invoice_id, sale_date, amount, method, notes, profit)
    values (
      v_uid, p_shop_id, v_invoice_id, coalesce(p_invoice_date, current_date),
      v_total,
      case when p_payment_method = 'udhaar' then 'other' else p_payment_method end,
      'Bill', v_profit);
  end if;

  return jsonb_build_object(
    'invoice_id', v_invoice_id,
    'total', v_total,
    'amount_paid', v_paid,
    'amount_received', v_received,
    'change', v_change,
    'balance', v_balance,
    'profit', v_profit,
    'status', v_status);
end;
$$;

-- ============ delete_bill: reverse postings + delete, atomically ============
create or replace function public.delete_bill(p_invoice_id uuid)
returns boolean
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'NOT_SIGNED_IN';
  end if;
  perform 1 from public.invoices
  where id = p_invoice_id and owner_id = auth.uid()
  for update;
  if not found then
    raise exception 'INVOICE_NOT_FOUND';
  end if;
  perform public.reverse_bill_postings(p_invoice_id);
  delete from public.invoices where id = p_invoice_id and owner_id = auth.uid();
  return true;
end;
$$;

revoke all on function public.save_bill(uuid, uuid, uuid, text, text, date, date, numeric, numeric, text, text, numeric, jsonb) from public, anon;
revoke all on function public.delete_bill(uuid) from public, anon;
grant execute on function public.save_bill(uuid, uuid, uuid, text, text, date, date, numeric, numeric, text, text, numeric, jsonb) to authenticated;
grant execute on function public.delete_bill(uuid) to authenticated;
