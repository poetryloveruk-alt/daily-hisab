import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BellRing, Check, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/ctx';
import { fmtDate, isOverdue, isToday, money, num, todayISO } from '../lib/format';
import type { Reminder } from '../types';
import { Badge, Btn, Card, Empty, ErrorBox, Field, Loading, Modal, useConfirmDelete } from '../components/ui';

export default function Reminders({ ctx }: { ctx: Ctx }) {
  const { t, currency } = ctx;
  const { askDelete, confirmModal } = useConfirmDelete(t);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<Reminder[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'pending' | 'done' | 'all'>('pending');
  const [modal, setModal] = useState(false);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState('');
  const [rtype, setRtype] = useState<Reminder['reminder_type']>('custom');
  const [due, setDue] = useState(todayISO()); const [amount, setAmount] = useState('');
  const [related, setRelated] = useState(''); const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: err } = await supabase.from('reminders')
      .select('*').order('due_date', { ascending: true });
    if (err) throw err;
    setRows((data ?? []) as Reminder[]);
  }, []);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : t.error)).finally(() => setLoading(false));
  }, [load, t.error]);

  const typeLabel = (r: Reminder['reminder_type']) =>
    ({ payment: t.payment, committee: t.committee, udhaar: t.udhaar, custom: t.custom }[r]);

  const pending = rows.filter((r) => r.status === 'pending');
  const overdueCount = pending.filter((r) => isOverdue(r.due_date)).length;
  const todayCount = pending.filter((r) => isToday(r.due_date)).length;
  const filtered = rows.filter((r) =>
    (filter === 'all' || r.status === filter) &&
    (r.title + r.related_name).toLowerCase().includes(search.toLowerCase()));

  const add = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    (async () => {
      try {
        if (!supabase) return;
        const { error: err } = await supabase.from('reminders').insert({
          title: title.trim(), reminder_type: rtype, due_date: due,
          amount: amount ? num(amount) : null, related_name: related.trim(), notes: notes.trim(),
        });
        if (err) throw err;
        setModal(false); setTitle(''); setAmount(''); setRelated(''); setNotes('');
        await load(); ctx.refreshBadges();
      } catch (err) { setError(err instanceof Error ? err.message : t.error); }
      finally { setBusy(false); }
    })();
  };

  const setStatus = async (r: Reminder, status: 'pending' | 'done') => {
    if (!supabase) return;
    const { error: err } = await supabase.from('reminders').update({ status }).eq('id', r.id);
    if (err) { setError(err.message); return; }
    await load(); ctx.refreshBadges();
  };

  const remove = (id: string) =>
    askDelete(t.confirmDelete, async () => {
    if (!supabase) return;
    const { error: err } = await supabase.from('reminders').delete().eq('id', id);
    if (err) { setError(err.message); return; }
    await load(); ctx.refreshBadges();
    });

  if (loading) return <Loading t={t} />;

  return (
    <div className="space-y-4">
      {confirmModal}
      {error && <ErrorBox message={error} />}
      {(overdueCount > 0 || todayCount > 0) && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
          <BellRing size={18} />
          {overdueCount > 0 && <span>{t.overdue}: {overdueCount}</span>}
          {todayCount > 0 && <span>{t.dueToday}: {todayCount}</span>}
        </div>
      )}
      <div className="grid grid-cols-3 gap-3">
        <Card><div className="text-lg font-extrabold">{pending.length}</div><div className="text-xs text-slate-500">{t.pending}</div></Card>
        <Card><div className="text-lg font-extrabold text-red-600">{overdueCount}</div><div className="text-xs text-slate-500">{t.overdue}</div></Card>
        <Card><div className="text-lg font-extrabold text-amber-600">{todayCount}</div><div className="text-xs text-slate-500">{t.dueToday}</div></Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={15} className="absolute top-2.5 text-slate-400 ltr:left-2 rtl:right-2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.search} className="!w-52 ltr:!pl-7 rtl:!pr-7" />
        </div>
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="!w-auto">
          <option value="pending">{t.pending}</option><option value="done">{t.done}</option><option value="all">{t.all}</option>
        </select>
        <Btn onClick={() => setModal(true)}><Plus size={16} />{t.addReminder}</Btn>
      </div>

      <Card>
        {filtered.length === 0 ? <Empty text={t.nothingYet} /> : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((r) => {
              const overdue = r.status === 'pending' && isOverdue(r.due_date);
              const today = r.status === 'pending' && isToday(r.due_date);
              return (
                <li key={r.id} className={`flex items-center justify-between gap-2 rounded-lg px-2 py-2.5 text-sm ${overdue ? 'bg-red-50' : today ? 'bg-amber-50' : ''}`}>
                  <span className="min-w-0">
                    <span className={`font-semibold ${r.status === 'done' ? 'text-slate-400 line-through' : ''}`}>{r.title}</span>
                    <span className="block text-xs text-slate-400">
                      {typeLabel(r.reminder_type)} · {t.dueDate}: {fmtDate(r.due_date)}
                      {r.related_name && <> · {r.related_name}</>}{r.notes && <> · {r.notes}</>}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {r.amount != null && <b>{money(Number(r.amount), currency)}</b>}
                    {overdue ? <Badge tone="red">{t.overdue}</Badge> : today ? <Badge tone="amber">{t.dueToday}</Badge> : null}
                    {r.status === 'pending'
                      ? <Btn variant="soft" className="!px-2.5 !py-1.5" onClick={() => setStatus(r, 'done')}><Check size={15} />{t.markDone}</Btn>
                      : <Btn variant="ghost" className="!px-2.5 !py-1.5" onClick={() => setStatus(r, 'pending')}><RotateCcw size={14} />{t.reopen}</Btn>}
                    <button onClick={() => remove(r.id)} className="text-red-500" aria-label={t.delete}><Trash2 size={15} /></button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {modal && (
        <Modal title={t.addReminder} onClose={() => setModal(false)}>
          <form onSubmit={add} className="space-y-3">
            <Field label={t.title}><input value={title} onChange={(e) => setTitle(e.target.value)} required /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.reminderType}>
                <select value={rtype} onChange={(e) => setRtype(e.target.value as Reminder['reminder_type'])}>
                  <option value="payment">{t.payment}</option><option value="committee">{t.committee}</option>
                  <option value="udhaar">{t.udhaar}</option><option value="custom">{t.custom}</option>
                </select>
              </Field>
              <Field label={t.dueDate}><input type="date" value={due} onChange={(e) => setDue(e.target.value)} required /></Field>
              <Field label={t.amount}><input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
              <Field label={t.relatedName}><input value={related} onChange={(e) => setRelated(e.target.value)} /></Field>
            </div>
            <Field label={t.notes}><input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setModal(false)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
