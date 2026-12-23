-- Daily Hisab — product barcodes: generate/print a label per product,
-- scan it at billing to add the product to the bill automatically.
-- Run once in Supabase Dashboard -> SQL Editor, AFTER 001-004 and BEFORE
-- deploying the matching app code. Idempotent: safe to re-run.
--
-- barcode is nullable (products without a label yet keep working) and
-- unique per owner, so one scanned code can never match two products of
-- the same shop. Different owners may use the same manufacturer barcode.

alter table public.products
  add column if not exists barcode text;

-- Treat blank strings as "no barcode" so they never collide.
update public.products set barcode = null where barcode is not null and trim(barcode) = '';

create unique index if not exists idx_products_owner_barcode
  on public.products(owner_id, barcode)
  where barcode is not null;
