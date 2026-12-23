import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/ctx';
import { currentMonthKey, fmtDate, money, num, todayISO } from '../lib/format';
import type { Expense, Method } from '../types';
import { Badge, Btn, Card, Empty, ErrorBox, Field, Loading, MethodSelect, Modal, methodLabel, useConfirmDelete } from '../components/ui';

const CATEGORIES = ['Food', 'Transport', 'Bills', 'Rent', 'Shopping', 'Health', 'Education', 'Business', 'Other'];

export default function Expenses({ ctx }: { ctx: Ctx }) {
  const { t, currency } = ctx;
  const { askDelete, confirmModal } = useConfirmDelete(t);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<Expense[]>([]);
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'personal' | 'business'>('all');
  const [month, setMonth] = useState(currentMonthKey());
  const [modal, setModal] = useState(false);
  const [busy, setBusy] = useState(false);

  const [scope, setScope] = useState<'personal' | 'business'>('personal');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [amount, setAmount] = useState(''); const [date, setDate] = useState(todayISO());
  const [description, setDescription] = useState(''); const [method, setMethod] = useState<Method>('cash');

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: err } = await supabase.from('expenses')
      .select('*').order('expense_date', { ascending: false }).order('created_at', { ascending: false });
    if (err) throw err;
    setRows((data ?? []) as Expense[]);
  }, []);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : t.error)).finally(() => setLoading(false));
  }, [load, t.error]);

  const monthRows = rows.filter((r) => r.expense_date.startsWith(month));
  const monthTotal = monthRows.reduce((s, r) => s + Number(r.amount), 0);
  const personalTotal = monthRows.filter((r) => r.scope === 'personal').reduce((s, r) => s + Number(r.amount), 0);
  const businessTotal = monthTotal - personalTotal;

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of monthRows) map.set(r.category || 'Other', (map.get(r.category || 'Other') ?? 0) + Number(r.amount));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, month]);
  const maxCat = byCategory[0]?.[1] ?? 1;

  const filtered = rows.filter((r) =>
    (scopeFilter === 'all' || r.scope === scopeFilter) &&
    (r.description + r.category).toLowerCase().includes(search.toLowerCase()));

  const add = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    (async () => {
      try {
        if (!supabase) return;
        const { error: err } = await supabase.from('expenses').insert({
          expense_date: date, scope, category, description: description.trim(),
          amount: num(amount), method,
        });
        if (err) throw err;
        setModal(false); setAmount(''); setDescription('');
        await load();
      } catch (err) { setError(err instanceof Error ? err.message : t.error); }
      finally { setBusy(false); }
    })();
  };

  const remove = (id: string) =>
    askDelete(t.confirmDelete, async () => {
    if (!supabase) return;
    const { error: err } = await supabase.from('expenses').delete().eq('id', id);
    if (err) { setError(err.message); return; }
    await load();
    });

  if (loading) return <Loading t={t} />;

  return (
    <div className="space-y-4">
      {confirmModal}
      {error && <ErrorBox message={error} />}
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t.month}>
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="!w-auto" />
        </Field>
        <Btn onClick={() => setModal(true)}><Plus size={16} />{t.addExpense}</Btn>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Card><div className="text-lg font-extrabold text-red-600">{money(monthTotal, currency)}</div><div className="text-xs text-slate-500">{t.monthExpenses}</div></Card>
        <Card><div className="text-lg font-extrabold">{money(personalTotal, currency)}</div><div className="text-xs text-slate-500">{t.personal}</div></Card>
        <Card><div className="text-lg font-extrabold">{money(businessTotal, currency)}</div><div className="text-xs text-slate-500">{t.business}</div></Card>
      </div>

      <Card>
        <h3 className="mb-3 font-bold">{t.monthlySummary}</h3>
        {byCategory.length === 0 ? <Empty text={t.nothingYet} /> : (
          <ul className="space-y-2.5">
            {byCategory.map(([cat, total]) => (
              <li key={cat} className="text-sm">
                <div className="mb-1 flex justify-between"><span className="font-medium">{cat}</span><b>{money(total, currency)}</b></div>
                <div className="h-2.5 overflow-hidden rounded-full bg-green-50">
                  <div className="h-full rounded-full bg-green-600" style={{ width: `${Math.max(3, (total / maxCat) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={15} className="absolute top-2.5 text-slate-400 ltr:left-2 rtl:right-2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.search} className="!w-52 ltr:!pl-7 rtl:!pr-7" />
        </div>
        <select value={scopeFilter} onChange={(e) => setScopeFilter(e.target.value as typeof scopeFilter)} className="!w-auto">
          <option value="all">{t.all}</option><option value="personal">{t.personal}</option><option value="business">{t.business}</option>
        </select>
      </div>

      <Card>
        {filtered.length === 0 ? <Empty text={t.nothingYet} /> : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-medium">{r.description || r.category}</span>
                  <span className="block text-xs text-slate-400">
                    {fmtDate(r.expense_date)} · {r.category} · {methodLabel(t, r.method)}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <Badge tone={r.scope === 'business' ? 'amber' : 'slate'}>{r.scope === 'business' ? t.business : t.personal}</Badge>
                  <b className="text-red-600">{money(Number(r.amount), currency)}</b>
                  <button onClick={() => remove(r.id)} className="text-red-500" aria-label={t.delete}><Trash2 size={15} /></button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {modal && (
        <Modal title={t.addExpense} onClose={() => setModal(false)}>
          <form onSubmit={add} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {(['personal', 'business'] as const).map((s) => (
                <button key={s} type="button" onClick={() => setScope(s)}
                  className={`rounded-lg border px-3 py-2 text-sm font-bold ${scope === s ? 'border-green-300 bg-green-50 text-green-800' : 'border-slate-200 text-slate-500'}`}>
                  {s === 'personal' ? t.personal : t.business}</button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.amount}><input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
              <Field label={t.date}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
              <Field label={t.category}>
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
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
