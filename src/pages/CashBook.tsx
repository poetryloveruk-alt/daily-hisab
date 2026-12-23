import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/ctx';
import { currentMonthKey, fmtDate, money, num, todayISO } from '../lib/format';
import type { CashbookEntry, Method } from '../types';
import { Badge, Btn, Card, Empty, ErrorBox, Field, Loading, MethodSelect, Modal, methodLabel, useConfirmDelete } from '../components/ui';

export default function CashBook({ ctx }: { ctx: Ctx }) {
  const { t, currency } = ctx;
  const { askDelete, confirmModal } = useConfirmDelete(t);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [entries, setEntries] = useState<CashbookEntry[]>([]);
  const [search, setSearch] = useState('');
  const [reportDay, setReportDay] = useState(todayISO());
  const [reportMonth, setReportMonth] = useState(currentMonthKey());
  const [modal, setModal] = useState(false);
  const [busy, setBusy] = useState(false);

  const [type, setType] = useState<'cash_in' | 'cash_out'>('cash_in');
  const [amount, setAmount] = useState(''); const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState(''); const [description, setDescription] = useState('');
  const [method, setMethod] = useState<Method>('cash');

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: err } = await supabase.from('cashbook_entries')
      .select('*').order('entry_date', { ascending: false }).order('created_at', { ascending: false });
    if (err) throw err;
    setEntries((data ?? []) as CashbookEntry[]);
  }, []);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : t.error)).finally(() => setLoading(false));
  }, [load, t.error]);

  const opening = Number(ctx.profile?.opening_balance ?? 0);
  const totals = (rows: CashbookEntry[]) => ({
    in: rows.filter((r) => r.type === 'cash_in').reduce((s, r) => s + Number(r.amount), 0),
    out: rows.filter((r) => r.type === 'cash_out').reduce((s, r) => s + Number(r.amount), 0),
  });
  const all = totals(entries);
  const closing = opening + all.in - all.out;
  const dayRows = entries.filter((r) => r.entry_date === reportDay);
  const day = totals(dayRows);
  const monthRows = entries.filter((r) => r.entry_date.startsWith(reportMonth));
  const month = totals(monthRows);

  // running balance per entry (oldest -> newest), displayed newest first
  const running = useMemo(() => {
    const asc = [...entries].sort((a, b) =>
      a.entry_date.localeCompare(b.entry_date) || a.created_at.localeCompare(b.created_at));
    const map = new Map<string, number>();
    let bal = opening;
    for (const r of asc) {
      bal += r.type === 'cash_in' ? Number(r.amount) : -Number(r.amount);
      map.set(r.id, bal);
    }
    return map;
  }, [entries, opening]);

  const filtered = entries.filter((r) =>
    (r.description + r.category).toLowerCase().includes(search.toLowerCase()));

  const add = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    (async () => {
      try {
        if (!supabase) return;
        const { error: err } = await supabase.from('cashbook_entries').insert({
          entry_date: date, type, category: category.trim(), description: description.trim(),
          amount: num(amount), method,
        });
        if (err) throw err;
        setModal(false); setAmount(''); setCategory(''); setDescription('');
        await load();
      } catch (err) { setError(err instanceof Error ? err.message : t.error); }
      finally { setBusy(false); }
    })();
  };

  const remove = (id: string) =>
    askDelete(t.confirmDelete, async () => {
    if (!supabase) return;
    const { error: err } = await supabase.from('cashbook_entries').delete().eq('id', id);
    if (err) { setError(err.message); return; }
    await load();
    });

  if (loading) return <Loading t={t} />;

  const reportCard = (title: string, tot: { in: number; out: number }, picker: React.ReactNode) => (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-2"><h3 className="font-bold">{title}</h3>{picker}</div>
      <dl className="space-y-1.5 text-sm">
        <div className="flex justify-between"><dt className="text-slate-500">{t.totalIn}</dt><dd className="font-bold text-green-700">{money(tot.in, currency)}</dd></div>
        <div className="flex justify-between"><dt className="text-slate-500">{t.totalOut}</dt><dd className="font-bold text-red-600">{money(tot.out, currency)}</dd></div>
        <div className="flex justify-between border-t border-slate-100 pt-1.5"><dt className="font-semibold">{t.net}</dt>
          <dd className={`font-extrabold ${tot.in - tot.out >= 0 ? 'text-green-800' : 'text-red-600'}`}>{money(tot.in - tot.out, currency)}</dd></div>
      </dl>
    </Card>
  );

  return (
    <div className="space-y-4">
      {confirmModal}
      {error && <ErrorBox message={error} />}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card><div className="text-lg font-extrabold">{money(opening, currency)}</div><div className="text-xs text-slate-500">{t.openingBalance}</div></Card>
        <Card><div className="text-lg font-extrabold text-green-700">{money(all.in, currency)}</div><div className="text-xs text-slate-500">{t.totalIn}</div></Card>
        <Card><div className="text-lg font-extrabold text-red-600">{money(all.out, currency)}</div><div className="text-xs text-slate-500">{t.totalOut}</div></Card>
        <Card><div className="text-lg font-extrabold text-green-900">{money(closing, currency)}</div><div className="text-xs text-slate-500">{t.closingBalance}</div></Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {reportCard(t.dailyReport, day,
          <input type="date" value={reportDay} onChange={(e) => setReportDay(e.target.value)} className="!w-auto !py-1.5" />)}
        {reportCard(t.monthlyReport, month,
          <input type="month" value={reportMonth} onChange={(e) => setReportMonth(e.target.value)} className="!w-auto !py-1.5" />)}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={15} className="absolute top-2.5 text-slate-400 ltr:left-2 rtl:right-2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.search} className="!w-52 ltr:!pl-7 rtl:!pr-7" />
        </div>
        <Btn onClick={() => setModal(true)}><Plus size={16} />{t.addEntry}</Btn>
      </div>

      <Card>
        <h3 className="mb-3 font-bold">{t.allEntries} ({filtered.length})</h3>
        {filtered.length === 0 ? <Empty text={t.nothingYet} /> : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0">
                  <Badge tone={r.type === 'cash_in' ? 'green' : 'red'}>{r.type === 'cash_in' ? t.cashIn : t.cashOut}</Badge>
                  <span className="ms-2 font-medium">{r.description || r.category || '—'}</span>
                  <span className="block text-xs text-slate-400">
                    {fmtDate(r.entry_date)}{r.category && r.description ? ` · ${r.category}` : ''} · {methodLabel(t, r.method)}
                    {' '}· {t.balance}: {money(running.get(r.id) ?? 0, currency)}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <b className={r.type === 'cash_in' ? 'text-green-700' : 'text-red-600'}>
                    {r.type === 'cash_in' ? '+' : '−'}{money(Number(r.amount), currency)}</b>
                  <button onClick={() => remove(r.id)} className="text-red-500" aria-label={t.delete}><Trash2 size={15} /></button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {modal && (
        <Modal title={t.addEntry} onClose={() => setModal(false)}>
          <form onSubmit={add} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setType('cash_in')}
                className={`rounded-lg border px-3 py-2 text-sm font-bold ${type === 'cash_in' ? 'border-green-300 bg-green-50 text-green-800' : 'border-slate-200 text-slate-500'}`}>{t.cashIn}</button>
              <button type="button" onClick={() => setType('cash_out')}
                className={`rounded-lg border px-3 py-2 text-sm font-bold ${type === 'cash_out' ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-200 text-slate-500'}`}>{t.cashOut}</button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.amount}><input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
              <Field label={t.date}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
              <Field label={t.category}><input value={category} onChange={(e) => setCategory(e.target.value)} /></Field>
              <Field label={t.method}><MethodSelect t={t} value={method} onChange={setMethod} /></Field>
            </div>
            <Field label={t.description}><input value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setModal(false)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
