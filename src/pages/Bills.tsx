import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/ctx';
import { currentMonthKey, fmtDate, money, num, todayISO } from '../lib/format';
import type { BillEntry } from '../types';
import { Badge, Btn, Card, Empty, ErrorBox, Field, Loading, Modal, useConfirmDelete } from '../components/ui';

export default function Bills({ ctx }: { ctx: Ctx }) {
  const { t, currency } = ctx;
  const { askDelete, confirmModal } = useConfirmDelete(t);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<BillEntry[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'pending' | 'paid'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | BillEntry['bill_type']>('all');
  const [month, setMonth] = useState(currentMonthKey());
  const [busy, setBusy] = useState(false);

  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<BillEntry | null>(null);
  const [billType, setBillType] = useState<BillEntry['bill_type']>('electricity');
  const [provider, setProvider] = useState(''); const [consumerName, setConsumerName] = useState('');
  const [consumerNumber, setConsumerNumber] = useState('');
  const [billAmount, setBillAmount] = useState(''); const [commission, setCommission] = useState('');
  const [entryDate, setEntryDate] = useState(todayISO());
  const [status, setStatus] = useState<BillEntry['status']>('pending'); const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: err } = await supabase.from('bill_entries')
      .select('*').order('entry_date', { ascending: false });
    if (err) throw err;
    setRows((data ?? []) as BillEntry[]);
  }, []);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : t.error)).finally(() => setLoading(false));
  }, [load, t.error]);

  const typeLabel = (b: BillEntry['bill_type']) =>
    ({ electricity: t.electricity, gas: t.gas, water: t.water, internet: t.internet, mobile: t.mobile, other: t.other }[b]);
  const commissionSum = (list: BillEntry[]) => list.reduce((s, r) => s + Number(r.commission), 0);
  const todayCommission = commissionSum(rows.filter((r) => r.entry_date === todayISO()));
  const monthCommission = commissionSum(rows.filter((r) => r.entry_date.startsWith(month)));
  const filtered = rows.filter((r) =>
    (filter === 'all' || r.status === filter) &&
    (typeFilter === 'all' || r.bill_type === typeFilter) &&
    r.entry_date.startsWith(month) &&
    (r.consumer_name + r.consumer_number + r.provider).toLowerCase().includes(search.toLowerCase()));

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : t.error); }
    finally { setBusy(false); }
  };

  const open = (row: BillEntry | null) => {
    setEditing(row);
    setBillType(row?.bill_type ?? 'electricity');
    setProvider(row?.provider ?? ''); setConsumerName(row?.consumer_name ?? '');
    setConsumerNumber(row?.consumer_number ?? '');
    setBillAmount(row ? String(row.bill_amount) : '');
    setCommission(row ? String(row.commission) : '');
    setEntryDate(row?.entry_date ?? todayISO());
    setStatus(row?.status ?? 'pending'); setNotes(row?.notes ?? '');
    setModal(true);
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (!supabase) return;
      const payload = {
        bill_type: billType, provider: provider.trim(),
        consumer_name: consumerName.trim(), consumer_number: consumerNumber.trim(),
        bill_amount: num(billAmount), commission: num(commission),
        entry_date: entryDate, status, notes: notes.trim(),
      };
      const { error: err } = editing
        ? await supabase.from('bill_entries').update(payload).eq('id', editing.id)
        : await supabase.from('bill_entries').insert(payload);
      if (err) throw err;
      setModal(false);
    });
  };

  const setRowStatus = (row: BillEntry, s: BillEntry['status']) => run(async () => {
    if (!supabase) return;
    const { error: err } = await supabase.from('bill_entries').update({ status: s }).eq('id', row.id);
    if (err) throw err;
  });

  const remove = (row: BillEntry) =>
    askDelete(t.confirmDelete, async () => {
    run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from('bill_entries').delete().eq('id', row.id);
      if (err) throw err;
    });
    });

  if (loading) return <Loading t={t} />;

  return (
    <div className="space-y-4">
      {confirmModal}
      {error && <ErrorBox message={error} />}
      <div className="grid grid-cols-3 gap-3">
        <Card><div className="text-lg font-extrabold text-green-800">{money(todayCommission, currency)}</div><div className="text-xs text-slate-500">{t.commissionToday}</div></Card>
        <Card><div className="text-lg font-extrabold text-green-800">{money(monthCommission, currency)}</div><div className="text-xs text-slate-500">{t.commissionThisMonth}</div></Card>
        <Card><div className="text-lg font-extrabold">{money(commissionSum(rows), currency)}</div><div className="text-xs text-slate-500">{t.commissionAllTime}</div></Card>
      </div>
      <Card className="!py-3 text-sm">
        <span className="text-slate-500">{t.billsPaid}: </span>
        <b>{rows.filter((r) => r.status === 'paid').length}</b>
        <span className="text-slate-500"> · {t.pending}: </span>
        <b className="text-amber-600">{rows.filter((r) => r.status === 'pending').length}</b>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={15} className="absolute top-2.5 text-slate-400 ltr:left-2 rtl:right-2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.search} className="!w-52 ltr:!pl-7 rtl:!pr-7" />
        </div>
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="!w-auto">
          <option value="all">{t.all}</option><option value="pending">{t.pending}</option><option value="paid">{t.paid}</option>
        </select>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)} className="!w-auto">
          <option value="all">{t.all}</option>
          <option value="electricity">{t.electricity}</option><option value="gas">{t.gas}</option>
          <option value="water">{t.water}</option><option value="internet">{t.internet}</option>
          <option value="mobile">{t.mobile}</option><option value="other">{t.other}</option>
        </select>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="!w-auto" aria-label={t.month} />
        <Btn onClick={() => open(null)}><Plus size={16} />{t.addBill}</Btn>
      </div>

      {rows.length === 0 ? <Empty text={t.noBills} /> : (
        <Card>
          {filtered.length === 0 ? <Empty text={t.nothingYet} /> : (
            <ul className="divide-y divide-slate-100">
              {filtered.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">
                      {typeLabel(r.bill_type)}{r.provider && <> · {r.provider}</>}
                      {r.consumer_name && <> · {r.consumer_name}</>}
                    </span>
                    <span className="block truncate text-xs text-slate-400">
                      {fmtDate(r.entry_date)}
                      {r.consumer_number && <> · <span dir="ltr">{r.consumer_number}</span></>}
                      {r.notes && <> · {r.notes}</>}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                    <span className="text-end">
                      <b>{money(Number(r.bill_amount), currency)}</b>
                      <span className="block text-[11px] text-green-700">{t.commission}: {money(Number(r.commission), currency)}</span>
                    </span>
                    <Badge tone={r.status === 'paid' ? 'green' : 'amber'}>{r.status === 'paid' ? t.paid : t.pending}</Badge>
                    {r.status === 'pending'
                      ? <Btn variant="soft" className="!px-2.5 !py-1.5" onClick={() => setRowStatus(r, 'paid')}><Check size={15} />{t.paid}</Btn>
                      : <Btn variant="ghost" className="!px-2.5 !py-1.5" onClick={() => setRowStatus(r, 'pending')}><RotateCcw size={14} />{t.reopen}</Btn>}
                    <button onClick={() => open(r)} className="text-slate-500" aria-label={t.edit}><Pencil size={15} /></button>
                    <button onClick={() => remove(r)} className="text-red-500" aria-label={t.delete}><Trash2 size={15} /></button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {modal && (
        <Modal title={editing ? t.editBill : t.addBill} onClose={() => setModal(false)}>
          <form onSubmit={save} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.billType}>
                <select value={billType} onChange={(e) => setBillType(e.target.value as BillEntry['bill_type'])}>
                  <option value="electricity">{t.electricity}</option><option value="gas">{t.gas}</option>
                  <option value="water">{t.water}</option><option value="internet">{t.internet}</option>
                  <option value="mobile">{t.mobile}</option><option value="other">{t.other}</option>
                </select>
              </Field>
              <Field label={t.provider}><input value={provider} onChange={(e) => setProvider(e.target.value)} /></Field>
              <Field label={t.consumerName}><input value={consumerName} onChange={(e) => setConsumerName(e.target.value)} /></Field>
              <Field label={t.consumerNumber}><input value={consumerNumber} onChange={(e) => setConsumerNumber(e.target.value)} dir="ltr" /></Field>
              <Field label={t.billAmount}><input type="number" min="0" step="any" value={billAmount} onChange={(e) => setBillAmount(e.target.value)} required /></Field>
              <Field label={t.commission}><input type="number" min="0" step="any" value={commission} onChange={(e) => setCommission(e.target.value)} /></Field>
              <Field label={t.date}><input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} required /></Field>
              <Field label={t.status}>
                <select value={status} onChange={(e) => setStatus(e.target.value as BillEntry['status'])}>
                  <option value="pending">{t.pending}</option><option value="paid">{t.paid}</option>
                </select>
              </Field>
            </div>
            <Field label={t.notes}><input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setModal(false)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
