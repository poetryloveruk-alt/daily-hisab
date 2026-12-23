import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/ctx';
import { currentMonthKey, fmtDate, money, num, todayISO } from '../lib/format';
import type { Method, ReceiptData, Rent as RentRow, RentPayment } from '../types';
import { Badge, Btn, Card, Empty, ErrorBox, Field, Loading, MethodSelect, Modal, ReceiptModal, methodLabel, useConfirmDelete } from '../components/ui';

export default function Rent({ ctx }: { ctx: Ctx }) {
  const { t, currency } = ctx;
  const { askDelete, confirmModal } = useConfirmDelete(t);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rents, setRents] = useState<RentRow[]>([]);
  const [payments, setPayments] = useState<RentPayment[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [month, setMonth] = useState(currentMonthKey());
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<RentRow | null>(null);
  const [tenant, setTenant] = useState(''); const [phone, setPhone] = useState('');
  const [property, setProperty] = useState(''); const [address, setAddress] = useState('');
  const [rentAmount, setRentAmount] = useState(''); const [dueDay, setDueDay] = useState('1');
  const [startDate, setStartDate] = useState(todayISO());
  const [status, setStatus] = useState<RentRow['status']>('active'); const [notes, setNotes] = useState('');

  const [payModal, setPayModal] = useState(false);
  const [payMonth, setPayMonth] = useState(currentMonthKey());
  const [payAmount, setPayAmount] = useState(''); const [payDate, setPayDate] = useState(todayISO());
  const [payMethod, setPayMethod] = useState<Method>('cash'); const [payNotes, setPayNotes] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    const [rn, pay] = await Promise.all([
      supabase.from('rents').select('*').order('created_at', { ascending: false }),
      supabase.from('rent_payments').select('*').order('paid_date', { ascending: false }),
    ]);
    if (rn.error) throw rn.error;
    if (pay.error) throw pay.error;
    setRents((rn.data ?? []) as RentRow[]);
    setPayments((pay.data ?? []) as RentPayment[]);
  }, []);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : t.error)).finally(() => setLoading(false));
  }, [load, t.error]);

  const paidForMonth = (rentId: string, mk: string) => payments
    .filter((p) => p.rent_id === rentId && p.month_key === mk)
    .reduce((s, p) => s + Number(p.amount), 0);
  const active = rents.filter((r) => r.status === 'active');
  const pendingThisMonth = active.filter((r) => paidForMonth(r.id, month) < Number(r.monthly_rent));
  const collectedThisMonth = payments.filter((p) => p.month_key === month)
    .reduce((s, p) => s + Number(p.amount), 0);
  const pendingAmount = pendingThisMonth
    .reduce((s, r) => s + Math.max(0, Number(r.monthly_rent) - paidForMonth(r.id, month)), 0);
  const selected = rents.find((r) => r.id === selectedId) ?? null;
  const filtered = rents.filter((r) =>
    (r.tenant_name + r.property_name + r.phone).toLowerCase().includes(search.toLowerCase()));

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : t.error); }
    finally { setBusy(false); }
  };

  const open = (row: RentRow | null) => {
    setEditing(row);
    setTenant(row?.tenant_name ?? ''); setPhone(row?.phone ?? '');
    setProperty(row?.property_name ?? ''); setAddress(row?.address ?? '');
    setRentAmount(row ? String(row.monthly_rent) : '');
    setDueDay(row ? String(row.due_day) : '1');
    setStartDate(row?.start_date ?? todayISO());
    setStatus(row?.status ?? 'active'); setNotes(row?.notes ?? '');
    setModal(true);
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (!supabase) return;
      const payload = {
        tenant_name: tenant.trim(), phone: phone.trim(), property_name: property.trim(),
        address: address.trim(), monthly_rent: num(rentAmount),
        due_day: Math.min(31, Math.max(1, Math.round(num(dueDay)) || 1)),
        start_date: startDate, status, notes: notes.trim(),
      };
      const { data, error: err } = editing
        ? await supabase.from('rents').update(payload).eq('id', editing.id).select().single()
        : await supabase.from('rents').insert(payload).select().single();
      if (err) throw err;
      setSelectedId((data as RentRow).id);
      setModal(false);
    });
  };

  const remove = (row: RentRow) =>
    askDelete(t.confirmDelete, async () => {
    run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from('rents').delete().eq('id', row.id);
      if (err) throw err;
      if (selectedId === row.id) setSelectedId('');
    });
    });

  const openPay = (row: RentRow) => {
    setSelectedId(row.id);
    setPayMonth(month);
    setPayAmount(String(Math.max(0, Number(row.monthly_rent) - paidForMonth(row.id, month)) || row.monthly_rent));
    setPayDate(todayISO()); setPayMethod('cash'); setPayNotes('');
    setPayModal(true);
  };

  const savePayment = (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from('rent_payments').insert({
        rent_id: selected.id, month_key: payMonth, amount: num(payAmount),
        paid_date: payDate, method: payMethod, notes: payNotes.trim(),
      });
      if (err) throw err;
      setPayModal(false);
    });
  };

  const removePayment = (row: RentPayment) =>
    askDelete(t.confirmDelete, async () => {
    run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from('rent_payments').delete().eq('id', row.id);
      if (err) throw err;
    });
    });

  const showReceipt = (rent: RentRow, p: RentPayment) => {
    setReceipt({
      title: t.rentReceipt,
      lines: [
        { label: t.receivedFrom, value: rent.tenant_name },
        { label: t.propertyName, value: rent.property_name || rent.address || '—' },
        { label: t.forMonth, value: p.month_key },
        { label: t.paidDate, value: fmtDate(p.paid_date) },
        { label: t.method, value: methodLabel(t, p.method) },
        { label: t.monthlyRent, value: money(Number(rent.monthly_rent), currency) },
      ],
      amount: money(Number(p.amount), currency),
      phone: rent.phone,
      shareText: `${t.rentReceipt}\n${t.receivedFrom}: ${rent.tenant_name}\n${t.forMonth}: ${p.month_key}\n${t.amount}: ${money(Number(p.amount), currency)}\nDaily Hisab by Muhammad Adeel Ubaid`,
    });
  };

  if (loading) return <Loading t={t} />;

  return (
    <div className="space-y-4">
      {confirmModal}
      {error && <ErrorBox message={error} />}
      <div className="grid grid-cols-3 gap-3">
        <Card><div className="text-lg font-extrabold">{active.length}</div><div className="text-xs text-slate-500">{t.active}</div></Card>
        <Card><div className="text-lg font-extrabold text-green-800">{money(collectedThisMonth, currency)}</div><div className="text-xs text-slate-500">{t.collectedRentThisMonth}</div></Card>
        <Card><div className="text-lg font-extrabold text-red-600">{money(pendingAmount, currency)}</div><div className="text-xs text-slate-500">{t.pendingRentThisMonth} ({pendingThisMonth.length})</div></Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={15} className="absolute top-2.5 text-slate-400 ltr:left-2 rtl:right-2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.search} className="!w-52 ltr:!pl-7 rtl:!pr-7" />
        </div>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="!w-auto" aria-label={t.month} />
        <Btn onClick={() => open(null)}><Plus size={16} />{t.addRent}</Btn>
      </div>

      {rents.length === 0 ? <Empty text={t.noRents} /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            {filtered.length === 0 ? <Empty text={t.nothingYet} /> : (
              <ul className="divide-y divide-slate-100">
                {filtered.map((rent) => {
                  const paid = paidForMonth(rent.id, month);
                  const isPending = rent.status === 'active' && paid < Number(rent.monthly_rent);
                  return (
                    <li key={rent.id}
                      className={`cursor-pointer rounded-lg px-2 py-2.5 text-sm ${selectedId === rent.id ? 'bg-green-50' : ''} ${isPending ? 'bg-amber-50' : ''}`}
                      onClick={() => setSelectedId(rent.id)}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{rent.tenant_name}</span>
                          <span className="block truncate text-xs text-slate-400">
                            {rent.property_name || rent.address}
                            {(rent.property_name || rent.address) ? ' · ' : ''}
                            {t.dueDay}: {rent.due_day}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="text-end">
                            <b>{money(Number(rent.monthly_rent), currency)}</b>
                            <span className="block text-[11px] text-slate-400">{t.monthlyRent}</span>
                          </span>
                          {rent.status === 'vacated' ? <Badge tone="slate">{t.vacated}</Badge>
                            : isPending ? <Badge tone="amber">{t.pending}</Badge> : <Badge>{t.paid}</Badge>}
                          {rent.status === 'active' && (
                            <Btn variant="soft" className="!px-2.5 !py-1.5" onClick={(e) => { e.stopPropagation(); openPay(rent); }}>
                              {t.recordRent}
                            </Btn>
                          )}
                          <button onClick={(e) => { e.stopPropagation(); open(rent); }} className="text-slate-500" aria-label={t.edit}><Pencil size={15} /></button>
                          <button onClick={(e) => { e.stopPropagation(); remove(rent); }} className="text-red-500" aria-label={t.delete}><Trash2 size={15} /></button>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card>
            {!selected ? <Empty text={t.selectRent} /> : (
              <>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold">{selected.tenant_name}</h3>
                    <p className="text-xs text-slate-500">
                      {[selected.property_name, selected.address].filter(Boolean).join(' · ')}
                      {selected.phone && <> · <span dir="ltr">{selected.phone}</span></>}
                    </p>
                  </div>
                  <Btn onClick={() => openPay(selected)}><Plus size={16} />{t.recordRent}</Btn>
                </div>
                <h4 className="mb-1 font-bold">{t.paymentHistory}</h4>
                {payments.filter((p) => p.rent_id === selected.id).length === 0 ? <Empty text={t.nothingYet} /> : (
                  <ul className="divide-y divide-slate-100">
                    {payments.filter((p) => p.rent_id === selected.id).map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                        <span>
                          <span className="font-semibold">{t.forMonth}: {p.month_key}</span>
                          <span className="block text-xs text-slate-400">
                            {fmtDate(p.paid_date)} · {methodLabel(t, p.method)}{p.notes && <> · {p.notes}</>}
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          <b className="text-green-800">{money(Number(p.amount), currency)}</b>
                          <button onClick={() => showReceipt(selected, p)} className="text-green-700" aria-label={t.receipt}><Printer size={15} /></button>
                          <button onClick={() => removePayment(p)} className="text-red-500" aria-label={t.delete}><Trash2 size={15} /></button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </Card>
        </div>
      )}

      {modal && (
        <Modal title={editing ? t.editRent : t.addRent} onClose={() => setModal(false)}>
          <form onSubmit={save} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.tenantName}><input value={tenant} onChange={(e) => setTenant(e.target.value)} required /></Field>
              <Field label={t.phone}><input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" /></Field>
              <Field label={t.propertyName}><input value={property} onChange={(e) => setProperty(e.target.value)} /></Field>
              <Field label={t.address}><input value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
              <Field label={t.monthlyRent}><input type="number" min="0" step="any" value={rentAmount} onChange={(e) => setRentAmount(e.target.value)} required /></Field>
              <Field label={t.dueDay}><input type="number" min="1" max="31" step="1" value={dueDay} onChange={(e) => setDueDay(e.target.value)} /></Field>
              <Field label={t.startDate}><input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required /></Field>
              <Field label={t.status}>
                <select value={status} onChange={(e) => setStatus(e.target.value as RentRow['status'])}>
                  <option value="active">{t.active}</option><option value="vacated">{t.vacated}</option>
                </select>
              </Field>
            </div>
            <Field label={t.notes}><input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setModal(false)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}

      {payModal && selected && (
        <Modal title={`${t.recordRent} — ${selected.tenant_name}`} onClose={() => setPayModal(false)}>
          <form onSubmit={savePayment} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.month}><input type="month" value={payMonth} onChange={(e) => setPayMonth(e.target.value)} required /></Field>
              <Field label={t.amount}><input type="number" min="0" step="any" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} required /></Field>
              <Field label={t.paidDate}><input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} required /></Field>
              <Field label={t.method}><MethodSelect t={t} value={payMethod} onChange={setPayMethod} /></Field>
            </div>
            <Field label={t.notes}><input value={payNotes} onChange={(e) => setPayNotes(e.target.value)} /></Field>
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setPayModal(false)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}

      {receipt && <ReceiptModal t={t} receipt={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
