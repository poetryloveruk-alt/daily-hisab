import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Plus, ReceiptText, Search, Trash2 } from 'lucide-react';
import { supabase, uploadPhoto } from '../lib/supabase';
import type { Ctx } from '../lib/ctx';
import { fmtDate, isOverdue, money, num, todayISO } from '../lib/format';
import type { Customer, Method, ReceiptData, UdhaarTransaction } from '../types';
import { Avatar, Badge, Btn, Card, Empty, ErrorBox, Field, Loading, MethodSelect, Modal, ReceiptModal, methodLabel, useConfirmDelete } from '../components/ui';

export default function Udhaar({ ctx }: { ctx: Ctx }) {
  const { t, currency } = ctx;
  const { askDelete, confirmModal } = useConfirmDelete(t);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [txns, setTxns] = useState<UdhaarTransaction[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<null | 'customer' | 'txn'>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [busy, setBusy] = useState(false);

  const [cName, setCName] = useState(''); const [cPhone, setCPhone] = useState('');
  const [cAddress, setCAddress] = useState(''); const [cNotes, setCNotes] = useState('');
  const [cPhoto, setCPhoto] = useState<File | null>(null);
  const [xType, setXType] = useState<'given' | 'received'>('given');
  const [xAmount, setXAmount] = useState(''); const [xDate, setXDate] = useState(todayISO());
  const [xDue, setXDue] = useState(''); const [xMethod, setXMethod] = useState<Method>('cash');
  const [xNotes, setXNotes] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    const [c, x] = await Promise.all([
      supabase.from('customers').select('*').order('name'),
      supabase.from('udhaar_transactions').select('*').order('txn_date', { ascending: false }),
    ]);
    if (c.error) throw c.error;
    if (x.error) throw x.error;
    setCustomers((c.data ?? []) as Customer[]);
    setTxns((x.data ?? []) as UdhaarTransaction[]);
  }, []);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : t.error)).finally(() => setLoading(false));
  }, [load, t.error]);

  const balanceOf = useCallback((customerId: string) =>
    txns.filter((x) => x.customer_id === customerId)
      .reduce((s, x) => s + (x.type === 'given' ? Number(x.amount) : -Number(x.amount)), 0), [txns]);

  const totalReceivable = useMemo(
    () => customers.reduce((s, c) => s + Math.max(0, balanceOf(c.id)), 0), [customers, balanceOf]);
  const selected = customers.find((c) => c.id === selectedId) ?? null;
  const selectedTxns = txns.filter((x) => x.customer_id === selectedId);
  const filtered = customers.filter((c) =>
    c.name.toLowerCase().includes(search.toLowerCase()) || c.phone.includes(search));
  const hasOverdue = (customerId: string) =>
    txns.some((x) => x.customer_id === customerId && x.type === 'given' && x.due_date && isOverdue(x.due_date))
    && balanceOf(customerId) > 0;

  const guard = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); } catch (err) { setError(err instanceof Error ? err.message : t.error); }
    finally { setBusy(false); }
  };

  const addCustomer = (e: FormEvent) => {
    e.preventDefault();
    guard(async () => {
      if (!supabase) return;
      const photoPath = cPhoto ? await uploadPhoto(cPhoto, 'customers') : null;
      const { data, error: err } = await supabase.from('customers').insert({
        name: cName.trim(), phone: cPhone.trim(), address: cAddress.trim(),
        notes: cNotes.trim(), photo_url: photoPath,
      }).select().single();
      if (err) throw err;
      setModal(null); setCName(''); setCPhone(''); setCAddress(''); setCNotes(''); setCPhoto(null);
      await load();
      setSelectedId((data as Customer).id);
    });
  };

  const addTxn = (e: FormEvent) => {
    e.preventDefault();
    guard(async () => {
      if (!supabase || !selected) return;
      const amount = num(xAmount);
      const { error: err } = await supabase.from('udhaar_transactions').insert({
        customer_id: selected.id, type: xType, amount, txn_date: xDate,
        due_date: xType === 'given' && xDue ? xDue : null, method: xMethod, notes: xNotes.trim(),
      });
      if (err) throw err;
      if (xType === 'given' && xDue) {
        await supabase.from('reminders').insert({
          title: `${t.udhaar}: ${selected.name}`, reminder_type: 'udhaar',
          due_date: xDue, amount, related_name: selected.name,
        });
        ctx.refreshBadges();
      }
      const newBalance = balanceOf(selected.id) + (xType === 'given' ? amount : -amount);
      setModal(null); setXAmount(''); setXDue(''); setXNotes('');
      setReceipt({
        title: t.udhaarReceipt,
        lines: [
          { label: t.name, value: selected.name },
          { label: t.scope, value: xType === 'given' ? t.given : t.received },
          { label: t.date, value: fmtDate(xDate) },
          ...(xType === 'given' && xDue ? [{ label: t.dueDate, value: fmtDate(xDue) }] : []),
          { label: t.method, value: methodLabel(t, xMethod) },
          { label: t.newBalance, value: money(newBalance, currency) },
        ],
        amount: money(amount, currency),
        phone: selected.phone,
        shareText: `Daily Hisab — ${t.udhaarReceipt}\n${selected.name}\n${xType === 'given' ? t.given : t.received}: ${money(amount, currency)}\n${t.newBalance}: ${money(newBalance, currency)}\n${t.date}: ${fmtDate(xDate)}`,
      });
      await load();
    });
  };

  const remove = (table: string, id: string) =>
    askDelete(t.confirmDelete, async () => {
    guard(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from(table).delete().eq('id', id);
      if (err) throw err;
      if (table === 'customers' && selectedId === id) setSelectedId('');
      await load();
    });
    });

  const txnReceipt = (x: UdhaarTransaction) => {
    if (!selected) return;
    setReceipt({
      title: t.udhaarReceipt,
      lines: [
        { label: t.name, value: selected.name },
        { label: t.scope, value: x.type === 'given' ? t.given : t.received },
        { label: t.date, value: fmtDate(x.txn_date) },
        ...(x.due_date ? [{ label: t.dueDate, value: fmtDate(x.due_date) }] : []),
        { label: t.method, value: methodLabel(t, x.method) },
        { label: t.remaining, value: money(balanceOf(selected.id), currency) },
      ],
      amount: money(Number(x.amount), currency),
      phone: selected.phone,
      shareText: `Daily Hisab — ${t.udhaarReceipt}\n${selected.name}\n${x.type === 'given' ? t.given : t.received}: ${money(Number(x.amount), currency)}\n${t.remaining}: ${money(balanceOf(selected.id), currency)}`,
    });
  };

  if (loading) return <Loading t={t} />;

  return (
    <div className="space-y-4">
      {confirmModal}
      {error && <ErrorBox message={error} />}
      <div className="grid grid-cols-2 gap-3">
        <Card><div className="text-lg font-extrabold text-green-800">{money(totalReceivable, currency)}</div>
          <div className="text-xs text-slate-500">{t.totalReceivable}</div></Card>
        <Card><div className="text-lg font-extrabold">{customers.length}</div>
          <div className="text-xs text-slate-500">{t.customers}</div></Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={15} className="absolute top-2.5 text-slate-400 ltr:left-2 rtl:right-2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.search} className="!w-52 ltr:!pl-7 rtl:!pr-7" />
        </div>
        <Btn onClick={() => setModal('customer')}><Plus size={16} />{t.addCustomer}</Btn>
      </div>

      {customers.length === 0 ? <Empty text={t.noCustomers} /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <h3 className="mb-3 font-bold">{t.customers}</h3>
            <ul className="divide-y divide-slate-100">
              {filtered.map((c) => {
                const bal = balanceOf(c.id);
                return (
                  <li key={c.id}>
                    <button onClick={() => setSelectedId(c.id)}
                      className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start ${selectedId === c.id ? 'bg-green-50' : 'hover:bg-slate-50'}`}>
                      <Avatar path={c.photo_url} name={c.name} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{c.name}</span>
                        <span className="block text-xs text-slate-500" dir="ltr">{c.phone}</span>
                      </span>
                      {hasOverdue(c.id) && <Badge tone="red">{t.overdue}</Badge>}
                      <span className={`font-extrabold ${bal > 0 ? 'text-red-600' : 'text-green-700'}`}>{money(bal, currency)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card>
            {!selected ? <Empty text={t.selectCustomer} /> : (
              <>
                <div className="mb-3 flex items-center gap-3">
                  <Avatar path={selected.photo_url} name={selected.name} size={48} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold">{selected.name}</div>
                    <div className="text-xs text-slate-500"><span dir="ltr">{selected.phone}</span>{selected.address ? ` · ${selected.address}` : ''}</div>
                    <div className="text-sm">{t.remaining}: <b className={balanceOf(selected.id) > 0 ? 'text-red-600' : 'text-green-700'}>
                      {money(balanceOf(selected.id), currency)}</b></div>
                  </div>
                  <button onClick={() => remove('customers', selected.id)} className="text-red-500" aria-label={t.delete}><Trash2 size={17} /></button>
                </div>
                <div className="mb-3 flex gap-2">
                  <Btn onClick={() => { setXType('given'); setModal('txn'); }}><Plus size={15} />{t.given}</Btn>
                  <Btn variant="soft" onClick={() => { setXType('received'); setModal('txn'); }}><Plus size={15} />{t.received}</Btn>
                </div>
                <h4 className="mb-2 font-bold">{t.history}</h4>
                {selectedTxns.length === 0 ? <Empty text={t.nothingYet} /> : (
                  <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
                    {selectedTxns.map((x) => (
                      <li key={x.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                        <span>
                          <Badge tone={x.type === 'given' ? 'red' : 'green'}>{x.type === 'given' ? t.given : t.received}</Badge>
                          <span className="block text-xs text-slate-400">
                            {fmtDate(x.txn_date)} · {methodLabel(t, x.method)}
                            {x.due_date && <> · {t.dueDate}: <span className={isOverdue(x.due_date) ? 'font-bold text-red-600' : ''}>{fmtDate(x.due_date)}</span></>}
                            {x.notes && <> · {x.notes}</>}
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          <b className={x.type === 'given' ? 'text-red-600' : 'text-green-700'}>{money(Number(x.amount), currency)}</b>
                          <button onClick={() => txnReceipt(x)} className="text-green-700" aria-label={t.receipt}><ReceiptText size={16} /></button>
                          <button onClick={() => remove('udhaar_transactions', x.id)} className="text-red-500" aria-label={t.delete}><Trash2 size={15} /></button>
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

      {modal === 'customer' && (
        <Modal title={t.addCustomer} onClose={() => setModal(null)}>
          <form onSubmit={addCustomer} className="space-y-3">
            <Field label={t.name}><input value={cName} onChange={(e) => setCName(e.target.value)} required /></Field>
            <Field label={t.phone}><input value={cPhone} onChange={(e) => setCPhone(e.target.value)} dir="ltr" /></Field>
            <Field label={t.address}><input value={cAddress} onChange={(e) => setCAddress(e.target.value)} /></Field>
            <Field label={t.notes}><input value={cNotes} onChange={(e) => setCNotes(e.target.value)} /></Field>
            <Field label={t.photo}><input type="file" accept="image/*" onChange={(e) => setCPhoto(e.target.files?.[0] ?? null)} /></Field>
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setModal(null)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}

      {modal === 'txn' && selected && (
        <Modal title={`${t.addTransaction} — ${selected.name}`} onClose={() => setModal(null)}>
          <form onSubmit={addTxn} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setXType('given')}
                className={`rounded-lg border px-3 py-2 text-sm font-bold ${xType === 'given' ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-200 text-slate-500'}`}>{t.given}</button>
              <button type="button" onClick={() => setXType('received')}
                className={`rounded-lg border px-3 py-2 text-sm font-bold ${xType === 'received' ? 'border-green-300 bg-green-50 text-green-800' : 'border-slate-200 text-slate-500'}`}>{t.received}</button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.amount}><input type="number" min="0" step="any" value={xAmount} onChange={(e) => setXAmount(e.target.value)} required /></Field>
              <Field label={t.date}><input type="date" value={xDate} onChange={(e) => setXDate(e.target.value)} required /></Field>
              {xType === 'given' && <Field label={t.dueDate}><input type="date" value={xDue} onChange={(e) => setXDue(e.target.value)} /></Field>}
              <Field label={t.method}><MethodSelect t={t} value={xMethod} onChange={setXMethod} /></Field>
            </div>
            <Field label={t.notes}><input value={xNotes} onChange={(e) => setXNotes(e.target.value)} /></Field>
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setModal(null)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}

      {receipt && <ReceiptModal t={t} receipt={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
