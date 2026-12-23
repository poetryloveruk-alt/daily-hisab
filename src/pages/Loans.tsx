import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/ctx';
import { fmtDate, money, num, todayISO } from '../lib/format';
import type { Loan, LoanPayment, Method } from '../types';
import { Badge, Btn, Card, Empty, ErrorBox, Field, Loading, MethodSelect, Modal, methodLabel, useConfirmDelete } from '../components/ui';

function monthsElapsed(startISO: string): number {
  const start = new Date(`${startISO}T00:00:00`);
  const now = new Date(`${todayISO()}T00:00:00`);
  let m = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) m -= 1;
  return Math.max(0, m);
}

export default function Loans({ ctx }: { ctx: Ctx }) {
  const { t, currency } = ctx;
  const { askDelete, confirmModal } = useConfirmDelete(t);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loans, setLoans] = useState<Loan[]>([]);
  const [payments, setPayments] = useState<LoanPayment[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'taken' | 'given' | 'active'>('all');
  const [busy, setBusy] = useState(false);

  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<Loan | null>(null);
  const [person, setPerson] = useState(''); const [phone, setPhone] = useState('');
  const [direction, setDirection] = useState<Loan['direction']>('given');
  const [principal, setPrincipal] = useState(''); const [startDate, setStartDate] = useState(todayISO());
  const [instAmount, setInstAmount] = useState(''); const [totalInst, setTotalInst] = useState('');
  const [dueDay, setDueDay] = useState('1'); const [notes, setNotes] = useState('');

  const [payModal, setPayModal] = useState(false);
  const [payAmount, setPayAmount] = useState(''); const [payDate, setPayDate] = useState(todayISO());
  const [payMethod, setPayMethod] = useState<Method>('cash'); const [payNotes, setPayNotes] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    const [ln, pay] = await Promise.all([
      supabase.from('loans').select('*').order('created_at', { ascending: false }),
      supabase.from('loan_payments').select('*').order('paid_date', { ascending: false }),
    ]);
    if (ln.error) throw ln.error;
    if (pay.error) throw pay.error;
    setLoans((ln.data ?? []) as Loan[]);
    setPayments((pay.data ?? []) as LoanPayment[]);
  }, []);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : t.error)).finally(() => setLoading(false));
  }, [load, t.error]);

  const paidOf = (id: string) => payments.filter((p) => p.loan_id === id)
    .reduce((s, p) => s + Number(p.amount), 0);
  const remainingOf = (loan: Loan) => Math.max(0, Number(loan.principal) - paidOf(loan.id));
  const installmentsPaid = (loan: Loan) => Number(loan.installment_amount) > 0
    ? Math.min(loan.total_installments || Infinity, Math.floor(paidOf(loan.id) / Number(loan.installment_amount)))
    : 0;
  const isLoanOverdue = (loan: Loan) => {
    if (loan.status !== 'active' || remainingOf(loan) <= 0) return false;
    if (Number(loan.installment_amount) <= 0) return false;
    const expected = Math.min(monthsElapsed(loan.start_date), loan.total_installments || Infinity)
      * Number(loan.installment_amount);
    return paidOf(loan.id) < expected;
  };

  const selected = loans.find((l) => l.id === selectedId) ?? null;
  const filtered = loans.filter((l) =>
    (filter === 'all' || (filter === 'active' ? l.status === 'active' : l.direction === filter)) &&
    (l.person_name + l.phone).toLowerCase().includes(search.toLowerCase()));
  const totalGivenRemaining = loans.filter((l) => l.direction === 'given')
    .reduce((s, l) => s + remainingOf(l), 0);
  const totalTakenRemaining = loans.filter((l) => l.direction === 'taken')
    .reduce((s, l) => s + remainingOf(l), 0);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : t.error); }
    finally { setBusy(false); }
  };

  const open = (row: Loan | null) => {
    setEditing(row);
    setPerson(row?.person_name ?? ''); setPhone(row?.phone ?? '');
    setDirection(row?.direction ?? 'given');
    setPrincipal(row ? String(row.principal) : '');
    setStartDate(row?.start_date ?? todayISO());
    setInstAmount(row ? String(row.installment_amount) : '');
    setTotalInst(row ? String(row.total_installments) : '');
    setDueDay(row ? String(row.due_day) : '1'); setNotes(row?.notes ?? '');
    setModal(true);
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (!supabase) return;
      const payload = {
        person_name: person.trim(), phone: phone.trim(), direction,
        principal: num(principal), start_date: startDate,
        installment_amount: num(instAmount), total_installments: Math.round(num(totalInst)),
        due_day: Math.min(31, Math.max(1, Math.round(num(dueDay)) || 1)), notes: notes.trim(),
      };
      const { data, error: err } = editing
        ? await supabase.from('loans').update(payload).eq('id', editing.id).select().single()
        : await supabase.from('loans').insert(payload).select().single();
      if (err) throw err;
      setSelectedId((data as Loan).id);
      setModal(false);
    });
  };

  const remove = (row: Loan) =>
    askDelete(t.confirmDelete, async () => {
    run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from('loans').delete().eq('id', row.id);
      if (err) throw err;
      if (selectedId === row.id) setSelectedId('');
    });
    });

  const savePayment = (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from('loan_payments').insert({
        loan_id: selected.id, amount: num(payAmount), paid_date: payDate,
        method: payMethod, notes: payNotes.trim(),
      });
      if (err) throw err;
      if (remainingOf(selected) - num(payAmount) <= 0) {
        await supabase.from('loans').update({ status: 'completed' }).eq('id', selected.id);
      }
      setPayModal(false); setPayAmount(''); setPayNotes('');
    });
  };

  const removePayment = (row: LoanPayment) =>
    askDelete(t.confirmDelete, async () => {
    run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from('loan_payments').delete().eq('id', row.id);
      if (err) throw err;
    });
    });

  if (loading) return <Loading t={t} />;

  return (
    <div className="space-y-4">
      {confirmModal}
      {error && <ErrorBox message={error} />}
      <div className="grid grid-cols-3 gap-3">
        <Card><div className="text-lg font-extrabold text-green-800">{money(totalGivenRemaining, currency)}</div><div className="text-xs text-slate-500">{t.loanGiven} · {t.remaining}</div></Card>
        <Card><div className="text-lg font-extrabold text-red-600">{money(totalTakenRemaining, currency)}</div><div className="text-xs text-slate-500">{t.loanTaken} · {t.remaining}</div></Card>
        <Card><div className="text-lg font-extrabold">{loans.filter((l) => l.status === 'active').length}</div><div className="text-xs text-slate-500">{t.active}</div></Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={15} className="absolute top-2.5 text-slate-400 ltr:left-2 rtl:right-2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.search} className="!w-52 ltr:!pl-7 rtl:!pr-7" />
        </div>
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="!w-auto">
          <option value="all">{t.all}</option><option value="given">{t.loanGiven}</option>
          <option value="taken">{t.loanTaken}</option><option value="active">{t.active}</option>
        </select>
        <Btn onClick={() => open(null)}><Plus size={16} />{t.addLoan}</Btn>
      </div>

      {loans.length === 0 ? <Empty text={t.noLoans} /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            {filtered.length === 0 ? <Empty text={t.nothingYet} /> : (
              <ul className="divide-y divide-slate-100">
                {filtered.map((loan) => {
                  const overdue = isLoanOverdue(loan);
                  const paidCount = installmentsPaid(loan);
                  return (
                    <li key={loan.id}
                      className={`cursor-pointer rounded-lg px-2 py-2.5 text-sm ${selectedId === loan.id ? 'bg-green-50' : ''} ${overdue ? 'bg-red-50' : ''}`}
                      onClick={() => setSelectedId(loan.id)}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{loan.person_name}</span>
                          <span className="block truncate text-xs text-slate-400">
                            {loan.direction === 'given' ? t.loanGiven : t.loanTaken} · {fmtDate(loan.start_date)}
                            {loan.total_installments > 0 && <> · {t.installmentsPaid}: {paidCount}/{loan.total_installments}</>}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="text-end">
                            <b>{money(remainingOf(loan), currency)}</b>
                            <span className="block text-[11px] text-slate-400">{t.remaining} / {money(Number(loan.principal), currency)}</span>
                          </span>
                          {loan.status === 'completed' ? <Badge>{t.completed}</Badge>
                            : overdue ? <Badge tone="red">{t.overdue}</Badge> : <Badge tone="amber">{t.active}</Badge>}
                          <button onClick={(e) => { e.stopPropagation(); open(loan); }} className="text-slate-500" aria-label={t.edit}><Pencil size={15} /></button>
                          <button onClick={(e) => { e.stopPropagation(); remove(loan); }} className="text-red-500" aria-label={t.delete}><Trash2 size={15} /></button>
                        </span>
                      </div>
                      {Number(loan.principal) > 0 && (
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full bg-green-600"
                            style={{ width: `${Math.min(100, (paidOf(loan.id) / Number(loan.principal)) * 100)}%` }} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card>
            {!selected ? <Empty text={t.selectLoan} /> : (
              <>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold">{selected.person_name}</h3>
                    <p className="text-xs text-slate-500">
                      {selected.direction === 'given' ? t.loanGiven : t.loanTaken}
                      {selected.phone && <> · <span dir="ltr">{selected.phone}</span></>}
                      {' · '}{t.dueDay}: {selected.due_day}
                    </p>
                  </div>
                  <Btn onClick={() => { setPayAmount(selected.installment_amount ? String(selected.installment_amount) : ''); setPayDate(todayISO()); setPayModal(true); }}>
                    <Plus size={16} />{t.addLoanPayment}
                  </Btn>
                </div>
                <div className="mb-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                  <div className="rounded-xl bg-green-50 p-2.5"><div className="font-extrabold">{money(Number(selected.principal), currency)}</div><div className="text-[11px] text-slate-500">{t.principal}</div></div>
                  <div className="rounded-xl bg-green-50 p-2.5"><div className="font-extrabold">{money(paidOf(selected.id), currency)}</div><div className="text-[11px] text-slate-500">{t.paidSoFar}</div></div>
                  <div className="rounded-xl bg-green-50 p-2.5"><div className="font-extrabold">{money(remainingOf(selected), currency)}</div><div className="text-[11px] text-slate-500">{t.remaining}</div></div>
                  <div className="rounded-xl bg-green-50 p-2.5">
                    <div className="font-extrabold">
                      {installmentsPaid(selected)}/{selected.total_installments || '—'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {t.installmentsPaid} · {t.installmentsLeft}: {selected.total_installments ? Math.max(0, selected.total_installments - installmentsPaid(selected)) : '—'}
                    </div>
                  </div>
                </div>
                <h4 className="mb-1 font-bold">{t.paymentHistory}</h4>
                {payments.filter((p) => p.loan_id === selected.id).length === 0 ? <Empty text={t.nothingYet} /> : (
                  <ul className="divide-y divide-slate-100">
                    {payments.filter((p) => p.loan_id === selected.id).map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                        <span>
                          <span className="font-semibold">{fmtDate(p.paid_date)}</span>
                          <span className="block text-xs text-slate-400">{methodLabel(t, p.method)}{p.notes && <> · {p.notes}</>}</span>
                        </span>
                        <span className="flex items-center gap-2">
                          <b className="text-green-800">{money(Number(p.amount), currency)}</b>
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
        <Modal title={editing ? t.editLoan : t.addLoan} onClose={() => setModal(false)}>
          <form onSubmit={save} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.personName}><input value={person} onChange={(e) => setPerson(e.target.value)} required /></Field>
              <Field label={t.phone}><input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" /></Field>
              <Field label={t.direction}>
                <select value={direction} onChange={(e) => setDirection(e.target.value as Loan['direction'])}>
                  <option value="given">{t.loanGiven}</option><option value="taken">{t.loanTaken}</option>
                </select>
              </Field>
              <Field label={t.principal}><input type="number" min="0" step="any" value={principal} onChange={(e) => setPrincipal(e.target.value)} required /></Field>
              <Field label={t.startDate}><input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required /></Field>
              <Field label={t.installmentAmount}><input type="number" min="0" step="any" value={instAmount} onChange={(e) => setInstAmount(e.target.value)} /></Field>
              <Field label={t.totalInstallments}><input type="number" min="0" step="1" value={totalInst} onChange={(e) => setTotalInst(e.target.value)} /></Field>
              <Field label={t.dueDay}><input type="number" min="1" max="31" step="1" value={dueDay} onChange={(e) => setDueDay(e.target.value)} /></Field>
            </div>
            <Field label={t.notes}><input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setModal(false)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}

      {payModal && selected && (
        <Modal title={`${t.addLoanPayment} — ${selected.person_name}`} onClose={() => setPayModal(false)}>
          <form onSubmit={savePayment} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.amount}><input type="number" min="0" step="any" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} required /></Field>
              <Field label={t.paidDate}><input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} required /></Field>
              <Field label={t.method}><MethodSelect t={t} value={payMethod} onChange={setPayMethod} /></Field>
              <Field label={t.notes}><input value={payNotes} onChange={(e) => setPayNotes(e.target.value)} /></Field>
            </div>
            <p className="text-xs text-slate-500">{t.remaining}: {money(remainingOf(selected), currency)}</p>
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setPayModal(false)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
