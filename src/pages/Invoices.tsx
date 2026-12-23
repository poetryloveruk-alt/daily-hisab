import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Minus, Pencil, Plus, Printer, ScanBarcode, Search, Share2, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/ctx';
import { fmtDate, isOverdue, money, num, todayISO } from '../lib/format';
import { computeBill, DENOMINATIONS, type BillMethod } from '../lib/billMath';
import type { Customer, Invoice, InvoiceItem, Product, Shop } from '../types';
import { Badge, BluetoothPrintButton, Btn, Card, Empty, ErrorBox, Field, Loading, Modal, PrintSizeSelector, printWithSize, useBluetoothPrint, usePrintSize, useConfirmDelete } from '../components/ui';
import BarcodeScanner, { type ScanResult } from '../components/BarcodeScanner';
import { normalizeBarcode } from '../lib/barcode';

interface ItemDraft {
  product_id: string | null;
  description: string;
  qty: string;
  unit_price: string;
  purchase_price: number | null;
}

export function invoiceTotals(inv: Invoice, items: InvoiceItem[]) {
  const subtotal = items.reduce((s, i) => s + Number(i.qty) * Number(i.unit_price), 0);
  const afterDiscount = Math.max(0, subtotal - Number(inv.discount));
  const tax = afterDiscount * (Number(inv.tax_percent) / 100);
  return { subtotal, tax, total: afterDiscount + tax };
}

/** Unpaid remainder of a bill. Connected bills (004) may be part-paid;
 *  legacy bills owe their full total until marked paid. */
export function invoiceBalance(inv: Invoice, items: InvoiceItem[]): number {
  if (inv.status === 'paid' || inv.status === 'draft') return 0;
  const { total } = invoiceTotals(inv, items);
  return Math.max(0, total - Number(inv.amount_paid ?? 0));
}

const isConnected = (inv: Invoice | null) => Boolean(inv && inv.payment_method);

export default function Invoices({ ctx }: { ctx: Ctx }) {
  const { t, currency } = ctx;
  const { askDelete, confirmModal } = useConfirmDelete(t);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [shops, setShops] = useState<Shop[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | Invoice['status']>('all');
  const [busy, setBusy] = useState(false);
  const [printInv, setPrintInv] = useState<Invoice | null>(null);
  const [printSize, setPrintSize] = usePrintSize();
  const bluetooth = useBluetoothPrint(t);

  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [customer, setCustomer] = useState(''); const [phone, setPhone] = useState('');
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [shopId, setShopId] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<BillMethod>('cash');
  const [received, setReceived] = useState('');
  const [invDate, setInvDate] = useState(todayISO()); const [dueDate, setDueDate] = useState('');
  const [status, setStatus] = useState<Invoice['status']>('unpaid');
  const [discount, setDiscount] = useState('0'); const [taxPercent, setTaxPercent] = useState('0');
  const [notes, setNotes] = useState('');
  const [drafts, setDrafts] = useState<ItemDraft[]>([{ product_id: null, description: '', qty: '1', unit_price: '', purchase_price: null }]);
  const [formError, setFormError] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [wedge, setWedge] = useState('');
  const [scanMsg, setScanMsg] = useState<ScanResult | null>(null);

  // A bill is "connected" when it is new, or was saved through save_bill.
  // Legacy bills keep the old form and old save path, untouched.
  const connected = !editing || isConnected(editing);

  const load = useCallback(async () => {
    if (!supabase) return;
    const [inv, it, cu, pr, sh] = await Promise.all([
      supabase.from('invoices').select('*').order('invoice_date', { ascending: false }),
      supabase.from('invoice_items').select('*').order('created_at'),
      supabase.from('customers').select('*').order('name'),
      supabase.from('products').select('*').order('name'),
      supabase.from('shops').select('*').order('name'),
    ]);
    if (inv.error) throw inv.error;
    if (it.error) throw it.error;
    setInvoices((inv.data ?? []) as Invoice[]);
    setItems((it.data ?? []) as InvoiceItem[]);
    if (!cu.error) setCustomers((cu.data ?? []) as Customer[]);
    if (!pr.error) setProducts((pr.data ?? []) as Product[]);
    if (!sh.error) setShops((sh.data ?? []) as Shop[]);
  }, []);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : t.error)).finally(() => setLoading(false));
  }, [load, t.error]);

  const itemsOf = (id: string) => items.filter((i) => i.invoice_id === id);
  const effectiveStatus = (inv: Invoice): Invoice['status'] =>
    inv.status === 'unpaid' && inv.due_date && isOverdue(inv.due_date) ? 'overdue' : inv.status;
  const statusLabel = (s: Invoice['status']) =>
    ({ draft: t.draft, paid: t.paid, unpaid: t.unpaid, overdue: t.overdue }[s]);
  const statusTone = (s: Invoice['status']) =>
    s === 'paid' ? 'green' as const : s === 'overdue' ? 'red' as const : s === 'unpaid' ? 'amber' as const : 'slate' as const;
  const methodLabel = (m: BillMethod) =>
    ({ cash: t.cash, jazzcash: t.jazzcash, easypaisa: t.easypaisa, bank: t.bank, udhaar: t.udhaar }[m]);

  const unpaidTotal = invoices.reduce((s, i) => s + invoiceBalance(i, itemsOf(i.id)), 0);
  const filtered = invoices.filter((i) =>
    (filter === 'all' || effectiveStatus(i) === filter) &&
    (i.customer_name + i.phone).toLowerCase().includes(search.toLowerCase()));

  const bill = computeBill({
    lines: drafts.map((d) => ({
      qty: num(d.qty), unitPrice: num(d.unit_price), purchasePrice: d.purchase_price,
    })),
    discount: num(discount), taxPercent: num(taxPercent),
    method: payMethod, amountReceived: num(received),
  });

  // Stock still available for a product while editing: current stock plus
  // what this bill itself already took out.
  const availableFor = (productId: string): number => {
    const product = products.find((p) => p.id === productId);
    if (!product) return 0;
    const alreadyOnBill = editing && isConnected(editing)
      ? itemsOf(editing.id).filter((i) => i.product_id === productId)
        .reduce((s, i) => s + Number(i.qty), 0)
      : 0;
    return Number(product.stock_qty) + alreadyOnBill;
  };
  const draftQtyFor = (productId: string) =>
    drafts.filter((d) => d.product_id === productId).reduce((s, d) => s + num(d.qty), 0);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : t.error); }
    finally { setBusy(false); }
  };

  const open = (row: Invoice | null) => {
    setFormError('');
    setEditing(row);
    setCustomer(row?.customer_name ?? ''); setPhone(row?.phone ?? '');
    setCustomerId(row?.customer_id ?? null);
    setCustomerSearch(''); setProductSearch(''); setWedge(''); setScanMsg(null);
    setShopId(row?.shop_id ?? null);
    setPayMethod(row?.payment_method ?? 'cash');
    setReceived(row && isConnected(row) ? String(Number(row.amount_received)) : '');
    setInvDate(row?.invoice_date ?? todayISO()); setDueDate(row?.due_date ?? '');
    setStatus(row?.status ?? 'unpaid');
    setDiscount(row ? String(row.discount) : '0');
    setTaxPercent(row ? String(row.tax_percent) : '0');
    setNotes(row?.notes ?? '');
    const existing = row ? itemsOf(row.id) : [];
    setDrafts(existing.length
      ? existing.map((i) => ({
        product_id: i.product_id, description: i.description,
        qty: String(i.qty), unit_price: String(i.unit_price),
        purchase_price: i.product_id ? Number(i.purchase_price) : null,
      }))
      : [{ product_id: null, description: '', qty: '1', unit_price: '', purchase_price: null }]);
    setModal(true);
  };

  const pickCustomer = (c: Customer | null) => {
    setCustomerId(c?.id ?? null);
    setCustomer(c?.name ?? '');
    setPhone(c?.phone ?? '');
    setCustomerSearch('');
  };

  const addProduct = (p: Product) => {
    setDrafts((prev) => {
      const idx = prev.findIndex((d) => d.product_id === p.id);
      if (idx >= 0) {
        return prev.map((d, j) => j === idx ? { ...d, qty: String(num(d.qty) + 1) } : d);
      }
      const blank = prev.length === 1 && !prev[0].description.trim() && !prev[0].product_id;
      const line: ItemDraft = {
        product_id: p.id, description: p.name, qty: '1',
        unit_price: String(Number(p.sale_price)), purchase_price: Number(p.purchase_price),
      };
      return blank ? [line] : [...prev, line];
    });
    setProductSearch('');
  };

  // Scanned/typed barcode -> product goes straight onto the bill (+1 qty if
  // already there). Used by the camera scanner and the USB/Bluetooth wedge
  // input alike. SKU is accepted as a fallback for older labels.
  const handleBarcode = (raw: string): ScanResult => {
    const code = normalizeBarcode(raw);
    const product = products.find((p) => p.barcode && normalizeBarcode(p.barcode) === code)
      ?? products.find((p) => p.sku && normalizeBarcode(p.sku) === code);
    const result: ScanResult = product
      ? { ok: true, message: `${product.name} ${t.addedToBill}` }
      : { ok: false, message: `${t.productNotFound}: ${code}` };
    if (product) addProduct(product);
    setScanMsg(result);
    return result;
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    const clean = drafts.filter((d) => num(d.qty) > 0 && (d.description.trim() || num(d.unit_price) > 0));
    if (!clean.some((d) => num(d.unit_price) > 0)) { setFormError(t.invoiceAmountRequired); return; }
    if (connected && bill.balance > 0 && !customerId) {
      setFormError(t.customerRequiredUdhaar); return;
    }
    const short = clean.find((d) => d.product_id && draftQtyFor(d.product_id) > availableFor(d.product_id));
    if (connected && short?.product_id) {
      const p = products.find((x) => x.id === short.product_id);
      setFormError(`${t.notEnoughStock} ${p?.name ?? ''} — ${t.stockAvailable}: ${availableFor(short.product_id)} ${p?.unit ?? ''}`);
      return;
    }
    setFormError('');
    run(async () => {
      if (!supabase) return;
      if (connected) {
        // One atomic RPC: stock, cash book, udhaar and sale post together,
        // or nothing does. Editing reverses the old postings first.
        const { error: err } = await supabase.rpc('save_bill', {
          p_invoice_id: editing?.id ?? null,
          p_customer_id: customerId,
          p_shop_id: shopId,
          p_customer_name: customer.trim() || t.walkInCustomer,
          p_phone: phone.trim(),
          p_invoice_date: invDate,
          p_due_date: dueDate || null,
          p_discount: num(discount),
          p_tax_percent: num(taxPercent),
          p_notes: notes.trim(),
          p_payment_method: payMethod,
          p_amount_received: bill.received,
          p_items: clean.map((d) => ({
            product_id: d.product_id,
            description: d.description.trim() || t.items,
            qty: num(d.qty) || 1,
            unit_price: num(d.unit_price),
          })),
        });
        if (err) throw err;
      } else if (editing) {
        // Legacy bill: exactly the old save path, nothing else changes.
        const payload = {
          customer_name: customer.trim(), phone: phone.trim(), invoice_date: invDate,
          due_date: dueDate || null, status, discount: num(discount),
          tax_percent: num(taxPercent), notes: notes.trim(),
          total_amount: bill.total,
        };
        const { error: err } = await supabase.from('invoices').update(payload).eq('id', editing.id);
        if (err) throw err;
        const { error: delErr } = await supabase.from('invoice_items').delete().eq('invoice_id', editing.id);
        if (delErr) throw delErr;
        const { error: insErr } = await supabase.from('invoice_items').insert(
          clean.map((d) => ({
            invoice_id: editing.id, description: d.description.trim() || t.items,
            qty: num(d.qty) || 1, unit_price: num(d.unit_price),
          })));
        if (insErr) throw insErr;
      }
      setModal(false);
    });
  };

  const setInvStatus = (row: Invoice, s: Invoice['status']) => run(async () => {
    if (!supabase) return;
    const { error: err } = await supabase.from('invoices').update({ status: s }).eq('id', row.id);
    if (err) throw err;
  });

  const remove = (row: Invoice) =>
    askDelete(t.confirmDelete, async () => {
    run(async () => {
      if (!supabase) return;
      // delete_bill reverses stock/udhaar/cash book/shop sale, then deletes.
      const { error: err } = await supabase.rpc('delete_bill', { p_invoice_id: row.id });
      if (err) throw err;
    });
    }, `${row.customer_name} — ${row.invoice_date}`);

  const shareInvoice = async (inv: Invoice) => {
    const invItems = itemsOf(inv.id);
    const { total } = invoiceTotals(inv, invItems);
    const balance = invoiceBalance(inv, invItems);
    const text = [
      `Daily Hisab — ${t.invoice}`,
      `${t.customerName}: ${inv.customer_name}`,
      `${t.invoiceDate}: ${fmtDate(inv.invoice_date)}`,
      ...invItems.map((i) => `${i.description} × ${Number(i.qty)} = ${money(Number(i.qty) * Number(i.unit_price), currency)}`),
      `${t.grandTotal}: ${money(total, currency)}`,
      ...(isConnected(inv) ? [
        `${t.amountPaid}: ${money(Number(inv.amount_paid), currency)}`,
        ...(balance > 0 ? [`${t.remaining}: ${money(balance, currency)}`] : []),
      ] : []),
      'Daily Hisab by Muhammad Adeel Ubaid',
    ].join('\n');
    if (navigator.share) {
      try { await navigator.share({ title: t.invoice, text }); return; } catch { /* fall through */ }
    }
    const phoneDigits = inv.phone.replace(/[^\d]/g, '');
    window.open(phoneDigits
      ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  if (loading) return <Loading t={t} />;

  const customerMatches = customerSearch.trim()
    ? customers.filter((c) => (c.name + c.phone).toLowerCase().includes(customerSearch.toLowerCase())).slice(0, 8)
    : [];
  const productMatches = productSearch.trim()
    ? products.filter((p) => (p.name + p.sku + p.category + (p.barcode ?? '')).toLowerCase().includes(productSearch.toLowerCase())).slice(0, 8)
    : [];

  return (
    <div className="space-y-4">
      {confirmModal}
      {error && <ErrorBox message={error} />}
      <div className="grid grid-cols-3 gap-3">
        <Card><div className="text-lg font-extrabold">{invoices.length}</div><div className="text-xs text-slate-500">{t.invoices}</div></Card>
        <Card><div className="text-lg font-extrabold text-amber-600">{money(unpaidTotal, currency)}</div><div className="text-xs text-slate-500">{t.unpaidInvoices}</div></Card>
        <Card><div className="text-lg font-extrabold text-red-600">{invoices.filter((i) => effectiveStatus(i) === 'overdue').length}</div><div className="text-xs text-slate-500">{t.overdue}</div></Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={15} className="absolute top-2.5 text-slate-400 ltr:left-2 rtl:right-2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.search} className="!w-52 ltr:!pl-7 rtl:!pr-7" />
        </div>
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="!w-auto">
          <option value="all">{t.all}</option><option value="draft">{t.draft}</option>
          <option value="unpaid">{t.unpaid}</option><option value="paid">{t.paid}</option>
          <option value="overdue">{t.overdue}</option>
        </select>
        <Btn onClick={() => open(null)}><Plus size={16} />{t.addInvoice}</Btn>
      </div>

      {invoices.length === 0 ? <Empty text={t.noInvoices} /> : (
        <Card>
          {filtered.length === 0 ? <Empty text={t.nothingYet} /> : (
            <ul className="divide-y divide-slate-100">
              {filtered.map((inv) => {
                const st = effectiveStatus(inv);
                const { total } = invoiceTotals(inv, itemsOf(inv.id));
                const balance = invoiceBalance(inv, itemsOf(inv.id));
                return (
                  <li key={inv.id} className={`flex flex-col gap-1.5 rounded-lg px-2 py-2.5 text-sm ${st === 'overdue' ? 'bg-red-50' : ''}`}>
                    <span className="min-w-0">
                      <span className="block font-semibold">{inv.customer_name}</span>
                      <span className="block text-xs text-slate-400">
                        {fmtDate(inv.invoice_date)}
                        {inv.due_date && <> · {t.dueDate}: {fmtDate(inv.due_date)}</>}
                        {' · '}{itemsOf(inv.id).length} {t.items}
                        {isConnected(inv) && inv.payment_method && <> · {methodLabel(inv.payment_method)}</>}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      <b>{money(total, currency)}</b>
                      <Badge tone={statusTone(st)}>{statusLabel(st)}</Badge>
                      {isConnected(inv) && balance > 0 && (
                        <span className="text-xs font-semibold text-amber-700">
                          {t.remaining}: {money(balance, currency)}
                        </span>
                      )}
                      {!isConnected(inv) && (inv.status !== 'paid'
                        ? <Btn variant="soft" className="!px-2.5 !py-1.5" onClick={() => setInvStatus(inv, 'paid')}>{t.paid}</Btn>
                        : <Btn variant="ghost" className="!px-2.5 !py-1.5" onClick={() => setInvStatus(inv, 'unpaid')}>{t.unpaid}</Btn>)}
                      <button onClick={() => { bluetooth.reset(); setPrintInv(inv); }} className="text-green-700" aria-label={t.print}><Printer size={16} /></button>
                      <button onClick={() => shareInvoice(inv)} className="text-green-700" aria-label={t.share}><Share2 size={16} /></button>
                      <button onClick={() => open(inv)} className="text-slate-500" aria-label={t.edit}><Pencil size={15} /></button>
                      <button onClick={() => remove(inv)} className="text-red-500" aria-label={t.delete}><Trash2 size={15} /></button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {modal && (
        <Modal title={editing ? t.editInvoice : t.addInvoice} onClose={() => setModal(false)}>
          <form onSubmit={save} className="space-y-3">
            {!connected && <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">{t.legacyBillNote}</p>}

            {connected && (
              <div>
                <label>{t.customers}</label>
                <div className="flex flex-wrap gap-2">
                  <Btn variant={customerId === null ? 'primary' : 'soft'} className="!px-3 !py-1.5"
                    onClick={() => pickCustomer(null)}>{t.walkInCustomer}</Btn>
                  {customerId && (
                    <span className="inline-flex items-center rounded-lg bg-green-700 px-3 py-1.5 text-sm font-semibold text-white">
                      {customers.find((c) => c.id === customerId)?.name ?? customer}
                    </span>
                  )}
                </div>
                <input value={customerSearch} onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder={t.searchCustomer} className="mt-2 w-full" />
                {customerMatches.length > 0 && (
                  <ul className="mt-1 divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {customerMatches.map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => pickCustomer(c)}
                          className="flex w-full items-center justify-between px-3 py-2 text-start text-sm hover:bg-green-50">
                          <span className="font-semibold">{c.name}</span>
                          <span className="text-xs text-slate-400" dir="ltr">{c.phone}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Field label={t.customerName}>
                <input value={customer} onChange={(e) => setCustomer(e.target.value)}
                  placeholder={t.walkInCustomer} required={!connected} />
              </Field>
              <Field label={t.phone}><input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" /></Field>
              <Field label={t.invoiceDate}><input type="date" value={invDate} onChange={(e) => setInvDate(e.target.value)} required /></Field>
              <Field label={t.dueDate}><input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
              {!connected && (
                <Field label={t.status}>
                  <select value={status} onChange={(e) => setStatus(e.target.value as Invoice['status'])}>
                    <option value="draft">{t.draft}</option><option value="unpaid">{t.unpaid}</option>
                    <option value="paid">{t.paid}</option><option value="overdue">{t.overdue}</option>
                  </select>
                </Field>
              )}
              {connected && shops.length > 0 && (
                <Field label={t.shopOptional}>
                  <select value={shopId ?? ''} onChange={(e) => setShopId(e.target.value || null)}>
                    <option value="">{t.noShop}</option>
                    {shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </Field>
              )}
              <Field label={t.notes}><input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            </div>

            {connected && (
              <div>
                <label>{t.addFromStock}</label>
                <div className="flex gap-2">
                  <Btn variant="soft" className="shrink-0" onClick={() => setScanOpen(true)}>
                    <ScanBarcode size={16} />{t.scanToAdd}
                  </Btn>
                  <input value={wedge} dir="ltr" inputMode="numeric"
                    onChange={(e) => setWedge(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (wedge.trim()) handleBarcode(wedge);
                        setWedge('');
                      }
                    }}
                    placeholder={t.barcodeInput} aria-label={t.barcodeInput}
                    className="min-w-0 flex-1" />
                </div>
                {scanMsg && (
                  <p aria-live="polite"
                    className={`mt-2 rounded-lg px-3 py-2 text-sm font-bold ${scanMsg.ok
                      ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
                    {scanMsg.message}
                  </p>
                )}
                <input value={productSearch} onChange={(e) => setProductSearch(e.target.value)}
                  placeholder={t.searchProduct} className="mt-2 w-full" />
                {productMatches.length > 0 && (
                  <ul className="mt-1 divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {productMatches.map((p) => (
                      <li key={p.id}>
                        <button type="button" onClick={() => addProduct(p)}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm hover:bg-green-50">
                          <span className="min-w-0">
                            <span className="block truncate font-semibold">{p.name}</span>
                            <span className="block text-xs text-slate-400">
                              {t.inStock}: {availableFor(p.id)} {p.unit}
                            </span>
                          </span>
                          <b className="shrink-0">{money(Number(p.sale_price), currency)}</b>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div>
              <label>{t.items}</label>
              <div className="space-y-2">
                {drafts.map((d, i) => {
                  const product = d.product_id ? products.find((p) => p.id === d.product_id) : null;
                  const overStock = Boolean(d.product_id)
                    && draftQtyFor(d.product_id as string) > availableFor(d.product_id as string);
                  return (
                    <div key={i} className="space-y-2 rounded-xl border border-slate-200 p-2">
                      <input value={d.description} placeholder={t.description} className="w-full"
                        onChange={(e) => setDrafts(drafts.map((x, j) => j === i ? { ...x, description: e.target.value } : x))} />
                      {product && (
                        <p className={`text-xs ${overStock ? 'font-semibold text-red-600' : 'text-slate-400'}`}>
                          {t.inStock}: {availableFor(product.id)} {product.unit}
                          {overStock && <> · {t.notEnoughStock}</>}
                        </p>
                      )}
                      <div className="flex items-center gap-2">
                        <button type="button" aria-label="-"
                          className="rounded-lg bg-green-100 px-2.5 py-2 text-green-800"
                          onClick={() => setDrafts(drafts.map((x, j) => j === i
                            ? { ...x, qty: String(Math.max(0, num(x.qty) - 1)) } : x))}>
                          <Minus size={15} />
                        </button>
                        <input type="number" min="0" step="any" value={d.qty} placeholder={t.qty} aria-label={t.qty} className="!w-16 text-center"
                          onChange={(e) => setDrafts(drafts.map((x, j) => j === i ? { ...x, qty: e.target.value } : x))} />
                        <button type="button" aria-label="+"
                          className="rounded-lg bg-green-100 px-2.5 py-2 text-green-800"
                          onClick={() => setDrafts(drafts.map((x, j) => j === i
                            ? { ...x, qty: String(num(x.qty) + 1) } : x))}>
                          <Plus size={15} />
                        </button>
                        <input type="number" min="0" step="any" value={d.unit_price} placeholder={t.unitPrice} aria-label={t.unitPrice} className="min-w-0 flex-1"
                          onChange={(e) => setDrafts(drafts.map((x, j) => j === i ? { ...x, unit_price: e.target.value } : x))} />
                        <span className="shrink-0 text-end text-sm font-semibold">
                          {money(num(d.qty) * num(d.unit_price), currency)}
                        </span>
                        <button type="button" className="text-red-500" aria-label={t.delete}
                          onClick={() => setDrafts(drafts.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <Btn variant="soft" className="mt-2"
                onClick={() => setDrafts([...drafts, { product_id: null, description: '', qty: '1', unit_price: '', purchase_price: null }])}>
                <Plus size={15} />{t.addItem}
              </Btn>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t.discount}><input type="number" min="0" step="any" value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
              <Field label={t.taxPercent}><input type="number" min="0" step="any" value={taxPercent} onChange={(e) => setTaxPercent(e.target.value)} /></Field>
            </div>
            <div className="flex justify-between rounded-xl bg-green-50 px-3 py-2 text-sm font-bold text-green-900">
              <span>{t.grandTotal}</span><span>{money(bill.total, currency)}</span>
            </div>

            {connected && (
              <div className="space-y-2 rounded-xl border border-green-100 p-3">
                <label>{t.paymentMethod}</label>
                <div className="flex flex-wrap gap-2">
                  {(['cash', 'jazzcash', 'easypaisa', 'bank', 'udhaar'] as BillMethod[]).map((m) => (
                    <Btn key={m} variant={payMethod === m ? 'primary' : 'soft'} className="!px-3 !py-1.5"
                      onClick={() => setPayMethod(m)}>{methodLabel(m)}</Btn>
                  ))}
                </div>
                {payMethod !== 'udhaar' && (
                  <>
                    <Field label={t.amountReceived}>
                      <input type="number" min="0" step="any" value={received} dir="ltr"
                        onChange={(e) => setReceived(e.target.value)} placeholder="0" />
                    </Field>
                    <div className="flex flex-wrap gap-1.5">
                      {DENOMINATIONS.map((n) => (
                        <button key={n} type="button"
                          className="rounded-lg border border-green-200 bg-white px-2.5 py-1.5 text-sm font-semibold text-green-800"
                          onClick={() => setReceived(String(num(received) + n))}>
                          {n}
                        </button>
                      ))}
                      <button type="button"
                        className="rounded-lg border border-green-600 bg-green-700 px-2.5 py-1.5 text-sm font-semibold text-white"
                        onClick={() => setReceived(String(bill.total))}>
                        = {money(bill.total, currency)}
                      </button>
                      <button type="button"
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-500"
                        onClick={() => setReceived('')}>
                        {t.clear}
                      </button>
                    </div>
                  </>
                )}
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between"><span className="text-slate-500">{t.amountPaid}</span><b>{money(bill.paid, currency)}</b></div>
                  {bill.change > 0 && (
                    <div className="flex justify-between font-bold text-green-800">
                      <span>{t.changeToReturn}</span><span>{money(bill.change, currency)}</span>
                    </div>
                  )}
                  {bill.balance > 0 && (
                    <div className="flex justify-between font-bold text-amber-700">
                      <span>{t.balanceToUdhaar}</span><span>{money(bill.balance, currency)}</span>
                    </div>
                  )}
                </div>
                {bill.balance > 0 && !customerId && (
                  <p className="text-xs font-semibold text-red-600">{t.customerRequiredUdhaar}</p>
                )}
              </div>
            )}

            {formError && <ErrorBox message={formError} />}
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setModal(false)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}

      {scanOpen && (
        <BarcodeScanner t={t} title={t.scanToAdd} continuous
          onClose={() => setScanOpen(false)} onCode={handleBarcode} />
      )}

      {printInv && (() => {
        const invItems = itemsOf(printInv.id);
        const totals = invoiceTotals(printInv, invItems);
        const balance = invoiceBalance(printInv, invItems);
        const change = Math.max(0, Number(printInv.amount_received ?? 0) - Number(printInv.amount_paid ?? 0));
        return (
          <Modal title={t.invoice} onClose={() => setPrintInv(null)}>
            <div id="receipt-print" className="mx-auto max-w-md rounded-xl border border-green-200 bg-white p-5">
              <div className="text-center">
                <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="Daily Hisab logo" className="mx-auto mb-2 h-14 w-14 rounded-xl" />
                <div className="text-xl font-extrabold text-green-800">Daily Hisab</div>
                <div className="text-xs text-slate-500">Your Money. Your Records. One Place.</div>
                <div className="mt-2 font-bold">{t.invoice}</div>
                <div className="text-xs text-slate-500">{new Date().toLocaleString(document.documentElement.lang === 'ur' ? 'ur-PK' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</div>
              </div>
              <div className="my-4 border-t border-dashed border-slate-300" />
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between gap-4"><dt className="text-slate-500">{t.customerName}</dt><dd className="font-semibold">{printInv.customer_name}</dd></div>
                {printInv.phone && <div className="flex justify-between gap-4"><dt className="text-slate-500">{t.phone}</dt><dd className="font-semibold" dir="ltr">{printInv.phone}</dd></div>}
                <div className="flex justify-between gap-4"><dt className="text-slate-500">{t.invoiceDate}</dt><dd className="font-semibold">{fmtDate(printInv.invoice_date)}</dd></div>
                {printInv.due_date && <div className="flex justify-between gap-4"><dt className="text-slate-500">{t.dueDate}</dt><dd className="font-semibold">{fmtDate(printInv.due_date)}</dd></div>}
                <div className="flex justify-between gap-4"><dt className="text-slate-500">{t.status}</dt><dd className="font-semibold">{statusLabel(effectiveStatus(printInv))}</dd></div>
                {isConnected(printInv) && printInv.payment_method && (
                  <div className="flex justify-between gap-4"><dt className="text-slate-500">{t.paymentMethod}</dt><dd className="font-semibold">{methodLabel(printInv.payment_method)}</dd></div>
                )}
              </dl>
              <div className="my-4 border-t border-dashed border-slate-300" />
              <ul className="space-y-1.5 text-sm">
                {invItems.map((i) => (
                  <li key={i.id} className="flex justify-between gap-4">
                    <span>{i.description} <span className="text-slate-400">× {Number(i.qty)} @ {money(Number(i.unit_price), currency)}</span></span>
                    <b>{money(Number(i.qty) * Number(i.unit_price), currency)}</b>
                  </li>
                ))}
              </ul>
              <div className="my-4 border-t border-dashed border-slate-300" />
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between"><dt className="text-slate-500">{t.subtotal}</dt><dd>{money(totals.subtotal, currency)}</dd></div>
                {Number(printInv.discount) > 0 && (
                  <div className="flex justify-between"><dt className="text-slate-500">{t.discount}</dt><dd>-{money(Number(printInv.discount), currency)}</dd></div>
                )}
                {totals.tax > 0 && (
                  <div className="flex justify-between"><dt className="text-slate-500">{t.tax} ({Number(printInv.tax_percent)}%)</dt><dd>{money(totals.tax, currency)}</dd></div>
                )}
              </dl>
              <div className="mt-3 flex justify-between border-t border-slate-200 pt-3 text-base font-extrabold text-green-800">
                <span>{t.grandTotal}</span><span>{money(totals.total, currency)}</span>
              </div>
              {isConnected(printInv) && (
                <dl className="mt-2 space-y-1.5 text-sm">
                  <div className="flex justify-between"><dt className="text-slate-500">{t.amountReceived}</dt><dd>{money(Number(printInv.amount_received), currency)}</dd></div>
                  <div className="flex justify-between"><dt className="text-slate-500">{t.amountPaid}</dt><dd>{money(Number(printInv.amount_paid), currency)}</dd></div>
                  {change > 0 && (
                    <div className="flex justify-between font-semibold"><dt className="text-slate-500">{t.changeToReturn}</dt><dd>{money(change, currency)}</dd></div>
                  )}
                  {balance > 0 && (
                    <div className="flex justify-between font-bold text-amber-700"><dt>{t.remaining}</dt><dd>{money(balance, currency)}</dd></div>
                  )}
                </dl>
              )}
              {printInv.notes && <p className="mt-3 text-xs text-slate-500">{printInv.notes}</p>}
              <p className="mt-4 text-center text-xs text-slate-500">
                {t.thankYou}<br />Daily Hisab by <b>Muhammad Adeel Ubaid</b>
              </p>
            </div>
            <PrintSizeSelector t={t} size={printSize} setSize={setPrintSize} />
            <div className="no-print mt-3 flex flex-wrap justify-center gap-2">
              <Btn onClick={() => printWithSize(printSize)}><Printer size={16} />{t.print}</Btn>
              <BluetoothPrintButton t={t} busy={bluetooth.busy} onClick={bluetooth.print} />
              <Btn variant="soft" onClick={() => shareInvoice(printInv)}><Share2 size={16} />{t.share}</Btn>
              <Btn variant="ghost" onClick={() => setPrintInv(null)}>{t.close}</Btn>
            </div>
            {bluetooth.note}
          </Modal>
        );
      })()}
    </div>
  );
}
