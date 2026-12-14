import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Printer, Search, Share2, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/ctx';
import { fmtDate, isOverdue, money, num, todayISO } from '../lib/format';
import type { Invoice, InvoiceItem } from '../types';
import { Badge, BluetoothPrintButton, Btn, Card, Empty, ErrorBox, Field, Loading, Modal, PrintSizeSelector, printWithSize, useBluetoothPrint, usePrintSize } from '../components/ui';

interface ItemDraft { description: string; qty: string; unit_price: string }

export function invoiceTotals(inv: Invoice, items: InvoiceItem[]) {
  const subtotal = items.reduce((s, i) => s + Number(i.qty) * Number(i.unit_price), 0);
  const afterDiscount = Math.max(0, subtotal - Number(inv.discount));
  const tax = afterDiscount * (Number(inv.tax_percent) / 100);
  return { subtotal, tax, total: afterDiscount + tax };
}

export default function Invoices({ ctx }: { ctx: Ctx }) {
  const { t, currency } = ctx;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | Invoice['status']>('all');
  const [busy, setBusy] = useState(false);
  const [printInv, setPrintInv] = useState<Invoice | null>(null);
  const [printSize, setPrintSize] = usePrintSize();
  const bluetooth = useBluetoothPrint(t);

  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [customer, setCustomer] = useState(''); const [phone, setPhone] = useState('');
  const [invDate, setInvDate] = useState(todayISO()); const [dueDate, setDueDate] = useState('');
  const [status, setStatus] = useState<Invoice['status']>('unpaid');
  const [discount, setDiscount] = useState('0'); const [taxPercent, setTaxPercent] = useState('0');
  const [notes, setNotes] = useState('');
  const [drafts, setDrafts] = useState<ItemDraft[]>([{ description: '', qty: '1', unit_price: '' }]);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    const [inv, it] = await Promise.all([
      supabase.from('invoices').select('*').order('invoice_date', { ascending: false }),
      supabase.from('invoice_items').select('*').order('created_at'),
    ]);
    if (inv.error) throw inv.error;
    if (it.error) throw it.error;
    setInvoices((inv.data ?? []) as Invoice[]);
    setItems((it.data ?? []) as InvoiceItem[]);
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

  const unpaidTotal = invoices
    .filter((i) => effectiveStatus(i) === 'unpaid' || effectiveStatus(i) === 'overdue')
    .reduce((s, i) => s + invoiceTotals(i, itemsOf(i.id)).total, 0);
  const filtered = invoices.filter((i) =>
    (filter === 'all' || effectiveStatus(i) === filter) &&
    (i.customer_name + i.phone).toLowerCase().includes(search.toLowerCase()));

  const draftSubtotal = drafts.reduce((s, d) => s + num(d.qty) * num(d.unit_price), 0);
  const draftTotal = Math.max(0, draftSubtotal - num(discount)) * (1 + num(taxPercent) / 100);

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
    setInvDate(row?.invoice_date ?? todayISO()); setDueDate(row?.due_date ?? '');
    setStatus(row?.status ?? 'unpaid');
    setDiscount(row ? String(row.discount) : '0');
    setTaxPercent(row ? String(row.tax_percent) : '0');
    setNotes(row?.notes ?? '');
    const existing = row ? itemsOf(row.id) : [];
    setDrafts(existing.length
      ? existing.map((i) => ({ description: i.description, qty: String(i.qty), unit_price: String(i.unit_price) }))
      : [{ description: '', qty: '1', unit_price: '' }]);
    setModal(true);
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    const clean = drafts.filter((d) => d.description.trim() || num(d.unit_price) > 0);
    if (!clean.some((d) => num(d.unit_price) > 0)) { setFormError(t.invoiceAmountRequired); return; }
    setFormError('');
    run(async () => {
      if (!supabase) return;
      const payload = {
        customer_name: customer.trim(), phone: phone.trim(), invoice_date: invDate,
        due_date: dueDate || null, status, discount: num(discount),
        tax_percent: num(taxPercent), notes: notes.trim(),
      };
      let invoiceId = editing?.id;
      if (editing) {
        const { error: err } = await supabase.from('invoices').update(payload).eq('id', editing.id);
        if (err) throw err;
        const { error: delErr } = await supabase.from('invoice_items').delete().eq('invoice_id', editing.id);
        if (delErr) throw delErr;
      } else {
        const { data, error: err } = await supabase.from('invoices').insert(payload).select().single();
        if (err) throw err;
        invoiceId = (data as Invoice).id;
      }
      if (clean.length && invoiceId) {
        const { error: err } = await supabase.from('invoice_items').insert(
          clean.map((d) => ({
            invoice_id: invoiceId, description: d.description.trim() || t.items,
            qty: num(d.qty) || 1, unit_price: num(d.unit_price),
          })));
        if (err) throw err;
      }
      setModal(false);
    });
  };

  const setInvStatus = (row: Invoice, s: Invoice['status']) => run(async () => {
    if (!supabase) return;
    const { error: err } = await supabase.from('invoices').update({ status: s }).eq('id', row.id);
    if (err) throw err;
  });

  const remove = (row: Invoice) => {
    if (!window.confirm(t.confirmDelete)) return;
    run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from('invoices').delete().eq('id', row.id);
      if (err) throw err;
    });
  };

  const shareInvoice = async (inv: Invoice) => {
    const invItems = itemsOf(inv.id);
    const { total } = invoiceTotals(inv, invItems);
    const text = [
      `Daily Hisab — ${t.invoice}`,
      `${t.customerName}: ${inv.customer_name}`,
      `${t.invoiceDate}: ${fmtDate(inv.invoice_date)}`,
      ...invItems.map((i) => `${i.description} × ${Number(i.qty)} = ${money(Number(i.qty) * Number(i.unit_price), currency)}`),
      `${t.grandTotal}: ${money(total, currency)}`,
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

  return (
    <div className="space-y-4">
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
                return (
                  <li key={inv.id} className={`flex flex-col gap-1.5 rounded-lg px-2 py-2.5 text-sm ${st === 'overdue' ? 'bg-red-50' : ''}`}>
                    <span className="min-w-0">
                      <span className="block font-semibold">{inv.customer_name}</span>
                      <span className="block text-xs text-slate-400">
                        {fmtDate(inv.invoice_date)}
                        {inv.due_date && <> · {t.dueDate}: {fmtDate(inv.due_date)}</>}
                        {' · '}{itemsOf(inv.id).length} {t.items}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      <b>{money(total, currency)}</b>
                      <Badge tone={statusTone(st)}>{statusLabel(st)}</Badge>
                      {inv.status !== 'paid'
                        ? <Btn variant="soft" className="!px-2.5 !py-1.5" onClick={() => setInvStatus(inv, 'paid')}>{t.paid}</Btn>
                        : <Btn variant="ghost" className="!px-2.5 !py-1.5" onClick={() => setInvStatus(inv, 'unpaid')}>{t.unpaid}</Btn>}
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
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.customerName}><input value={customer} onChange={(e) => setCustomer(e.target.value)} required /></Field>
              <Field label={t.phone}><input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" /></Field>
              <Field label={t.invoiceDate}><input type="date" value={invDate} onChange={(e) => setInvDate(e.target.value)} required /></Field>
              <Field label={t.dueDate}><input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
              <Field label={t.status}>
                <select value={status} onChange={(e) => setStatus(e.target.value as Invoice['status'])}>
                  <option value="draft">{t.draft}</option><option value="unpaid">{t.unpaid}</option>
                  <option value="paid">{t.paid}</option><option value="overdue">{t.overdue}</option>
                </select>
              </Field>
              <Field label={t.notes}><input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            </div>
            <div>
              <label>{t.items}</label>
              <div className="space-y-2">
                {drafts.map((d, i) => (
                  <div key={i} className="space-y-2 rounded-xl border border-slate-200 p-2">
                    <input value={d.description} placeholder={t.description} className="w-full"
                      onChange={(e) => setDrafts(drafts.map((x, j) => j === i ? { ...x, description: e.target.value } : x))} />
                    <div className="flex items-center gap-2">
                      <input type="number" min="0" step="any" value={d.qty} placeholder={t.qty} aria-label={t.qty} className="!w-20"
                        onChange={(e) => setDrafts(drafts.map((x, j) => j === i ? { ...x, qty: e.target.value } : x))} />
                      <input type="number" min="0" step="any" value={d.unit_price} placeholder={t.unitPrice} aria-label={t.unitPrice} className="flex-1"
                        onChange={(e) => setDrafts(drafts.map((x, j) => j === i ? { ...x, unit_price: e.target.value } : x))} />
                      <span className="shrink-0 text-end text-sm font-semibold">
                        {money(num(d.qty) * num(d.unit_price), currency)}
                      </span>
                      <button type="button" className="text-red-500" aria-label={t.delete}
                        onClick={() => setDrafts(drafts.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
                    </div>
                  </div>
                ))}
              </div>
              <Btn variant="soft" className="mt-2" onClick={() => setDrafts([...drafts, { description: '', qty: '1', unit_price: '' }])}>
                <Plus size={15} />{t.addItem}
              </Btn>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.discount}><input type="number" min="0" step="any" value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
              <Field label={t.taxPercent}><input type="number" min="0" step="any" value={taxPercent} onChange={(e) => setTaxPercent(e.target.value)} /></Field>
            </div>
            <div className="flex justify-between rounded-xl bg-green-50 px-3 py-2 text-sm font-bold text-green-900">
              <span>{t.grandTotal}</span><span>{money(draftTotal, currency)}</span>
            </div>
            {formError && <ErrorBox message={formError} />}
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setModal(false)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}

      {printInv && (() => {
        const invItems = itemsOf(printInv.id);
        const totals = invoiceTotals(printInv, invItems);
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
