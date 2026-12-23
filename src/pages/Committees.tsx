import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Dices, Plus, ReceiptText, Search, Trash2, Trophy } from 'lucide-react';
import { supabase, uploadPhoto } from '../lib/supabase';
import type { Ctx } from '../lib/ctx';
import { currentMonthKey, fmtDate, money, num, todayISO } from '../lib/format';
import type { Committee, CommitteeDraw, CommitteeMember, CommitteePayment, Method, ReceiptData } from '../types';
import { Avatar, Badge, Btn, Card, Empty, ErrorBox, Field, Loading, MethodSelect, Modal, ReceiptModal, methodLabel, useConfirmDelete } from '../components/ui';

export default function Committees({ ctx }: { ctx: Ctx }) {
  const { t, currency } = ctx;
  const { askDelete, confirmModal } = useConfirmDelete(t);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [committees, setCommittees] = useState<Committee[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [members, setMembers] = useState<CommitteeMember[]>([]);
  const [payments, setPayments] = useState<CommitteePayment[]>([]);
  const [draws, setDraws] = useState<CommitteeDraw[]>([]);
  const [month, setMonth] = useState(currentMonthKey());
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<null | 'committee' | 'member' | 'payment' | 'draw'>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [busy, setBusy] = useState(false);

  // forms
  const [cName, setCName] = useState(''); const [cAmount, setCAmount] = useState('');
  const [cStart, setCStart] = useState(todayISO()); const [cMonths, setCMonths] = useState('12');
  const [cStatus, setCStatus] = useState<Committee['status']>('active');
  const [mName, setMName] = useState(''); const [mPhone, setMPhone] = useState('');
  const [mTurn, setMTurn] = useState(''); const [mPhoto, setMPhoto] = useState<File | null>(null);
  const [pMember, setPMember] = useState(''); const [pAmount, setPAmount] = useState('');
  const [pDate, setPDate] = useState(todayISO()); const [pMethod, setPMethod] = useState<Method>('cash');
  const [dWinner, setDWinner] = useState('');

  const committee = committees.find((c) => c.id === selectedId) ?? null;

  const loadCommittees = useCallback(async () => {
    if (!supabase) return;
    const { data, error: err } = await supabase.from('committees').select('*').order('created_at', { ascending: false });
    if (err) throw err;
    const rows = (data ?? []) as Committee[];
    setCommittees(rows);
    setSelectedId((prev) => prev || rows[0]?.id || '');
  }, []);

  const loadDetail = useCallback(async (committeeId: string) => {
    if (!supabase || !committeeId) { setMembers([]); setPayments([]); setDraws([]); return; }
    const [m, p, d] = await Promise.all([
      supabase.from('committee_members').select('*').eq('committee_id', committeeId).order('turn_number', { nullsFirst: false }),
      supabase.from('committee_payments').select('*').eq('committee_id', committeeId).order('paid_date', { ascending: false }),
      supabase.from('committee_draws').select('*').eq('committee_id', committeeId).order('draw_date', { ascending: false }),
    ]);
    for (const r of [m, p, d]) if (r.error) throw r.error;
    setMembers((m.data ?? []) as CommitteeMember[]);
    setPayments((p.data ?? []) as CommitteePayment[]);
    setDraws((d.data ?? []) as CommitteeDraw[]);
  }, []);

  useEffect(() => {
    (async () => {
      try { await loadCommittees(); }
      catch (err) { setError(err instanceof Error ? err.message : t.error); }
      finally { setLoading(false); }
    })();
  }, [loadCommittees, t.error]);

  useEffect(() => {
    if (!selectedId) return;
    loadDetail(selectedId).catch((err) => setError(err instanceof Error ? err.message : t.error));
  }, [selectedId, loadDetail, t.error]);

  const memberName = (id: string) => members.find((m) => m.id === id)?.name ?? '';
  const paidMemberIds = useMemo(
    () => new Set(payments.filter((p) => p.month_key === month).map((p) => p.member_id)), [payments, month]);
  const pendingMembers = members.filter((m) => m.status === 'active' && !paidMemberIds.has(m.id));
  const collectedMonth = payments.filter((p) => p.month_key === month).reduce((s, p) => s + Number(p.amount), 0);
  const collectedAll = payments.reduce((s, p) => s + Number(p.amount), 0);
  const pool = committee ? members.filter((m) => m.status === 'active').length * Number(committee.monthly_amount) : 0;
  const wonIds = new Set(draws.map((d) => d.member_id));
  const eligible = members.filter((m) => m.status === 'active' && !wonIds.has(m.id));
  const filteredMembers = members.filter((m) =>
    m.name.toLowerCase().includes(search.toLowerCase()) || m.phone.includes(search));

  const guard = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); } catch (err) { setError(err instanceof Error ? err.message : t.error); }
    finally { setBusy(false); }
  };

  const createCommittee = (e: FormEvent) => {
    e.preventDefault();
    guard(async () => {
      if (!supabase) return;
      const { data, error: err } = await supabase.from('committees').insert({
        name: cName.trim(), monthly_amount: num(cAmount), start_date: cStart,
        total_months: Math.max(1, parseInt(cMonths) || 12), status: cStatus,
      }).select().single();
      if (err) throw err;
      setModal(null); setCName(''); setCAmount('');
      await loadCommittees();
      setSelectedId((data as Committee).id);
    });
  };

  const addMember = (e: FormEvent) => {
    e.preventDefault();
    guard(async () => {
      if (!supabase || !committee) return;
      const photoPath = mPhoto ? await uploadPhoto(mPhoto, 'members') : null;
      const { error: err } = await supabase.from('committee_members').insert({
        committee_id: committee.id, name: mName.trim(), phone: mPhone.trim(),
        photo_url: photoPath, turn_number: mTurn ? parseInt(mTurn) : null,
      });
      if (err) throw err;
      setModal(null); setMName(''); setMPhone(''); setMTurn(''); setMPhoto(null);
      await loadDetail(committee.id);
    });
  };

  const recordPayment = (e: FormEvent) => {
    e.preventDefault();
    guard(async () => {
      if (!supabase || !committee || !pMember) return;
      const { error: err } = await supabase.from('committee_payments').insert({
        committee_id: committee.id, member_id: pMember, amount: num(pAmount),
        month_key: month, paid_date: pDate, method: pMethod,
      });
      if (err) throw err;
      const member = members.find((m) => m.id === pMember);
      setModal(null);
      setReceipt({
        title: t.installmentReceipt,
        lines: [
          { label: t.committee, value: committee.name },
          { label: t.paidBy, value: member?.name ?? '' },
          { label: t.forMonth, value: month },
          { label: t.date, value: fmtDate(pDate) },
          { label: t.method, value: methodLabel(t, pMethod) },
        ],
        amount: money(num(pAmount), currency),
        phone: member?.phone,
        shareText: `Daily Hisab — ${t.installmentReceipt}\n${committee.name}\n${t.paidBy}: ${member?.name ?? ''}\n${t.forMonth}: ${month}\n${t.amount}: ${money(num(pAmount), currency)}\n${t.date}: ${fmtDate(pDate)}`,
      });
      await loadDetail(committee.id);
    });
  };

  const doDraw = async (method: 'manual' | 'automatic') => {
    if (!supabase || !committee) return;
    const winner = method === 'manual'
      ? members.find((m) => m.id === dWinner)
      : eligible[Math.floor(Math.random() * eligible.length)];
    if (!winner) { setError(t.nothingYet); return; }
    const sb = supabase;
    await guard(async () => {
      const { error: err } = await sb.from('committee_draws').insert({
        committee_id: committee.id, member_id: winner.id, draw_date: todayISO(),
        month_key: month, method, amount: pool,
      });
      if (err) throw err;
      setModal(null);
      setReceipt({
        title: `${t.draw} — ${committee.name}`,
        lines: [
          { label: t.winnerIs, value: winner.name },
          { label: t.forMonth, value: month },
          { label: t.date, value: fmtDate(todayISO()) },
          { label: t.method, value: method === 'manual' ? t.manualDraw : t.automaticDraw },
        ],
        amount: money(pool, currency),
        phone: winner.phone,
        shareText: `Daily Hisab — ${committee.name}\n${t.winnerIs}: ${winner.name}\n${t.forMonth}: ${month}\n${t.amount}: ${money(pool, currency)}`,
      });
      await loadDetail(committee.id);
    });
  };

  const remove = (table: string, id: string) =>
    askDelete(t.confirmDelete, async () => {
    guard(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from(table).delete().eq('id', id);
      if (err) throw err;
      if (table === 'committees') { setSelectedId(''); await loadCommittees(); }
      else if (committee) await loadDetail(committee.id);
    });
    });

  const paymentReceipt = (p: CommitteePayment) => {
    const member = members.find((m) => m.id === p.member_id);
    setReceipt({
      title: t.installmentReceipt,
      lines: [
        { label: t.committee, value: committee?.name ?? '' },
        { label: t.paidBy, value: member?.name ?? '' },
        { label: t.forMonth, value: p.month_key },
        { label: t.date, value: fmtDate(p.paid_date) },
        { label: t.method, value: methodLabel(t, p.method) },
      ],
      amount: money(Number(p.amount), currency),
      phone: member?.phone,
      shareText: `Daily Hisab — ${t.installmentReceipt}\n${committee?.name ?? ''}\n${t.paidBy}: ${member?.name ?? ''}\n${t.forMonth}: ${p.month_key}\n${t.amount}: ${money(Number(p.amount), currency)}`,
    });
  };

  if (loading) return <Loading t={t} />;

  return (
    <div className="space-y-4">
      {confirmModal}
      {error && <ErrorBox message={error} />}
      <div className="flex flex-wrap items-center gap-2">
        <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="!w-auto min-w-48 font-semibold">
          {committees.length === 0 && <option value="">{t.selectCommittee}</option>}
          {committees.map((c) => <option key={c.id} value={c.id}>{c.name} · {money(Number(c.monthly_amount), currency)}</option>)}
        </select>
        <Btn onClick={() => setModal('committee')}><Plus size={16} />{t.newCommittee}</Btn>
        {committee && (
          <Btn variant="danger" onClick={() => remove('committees', committee.id)}><Trash2 size={15} />{t.delete}</Btn>
        )}
      </div>

      {!committee ? <Empty text={t.noCommittees} /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: t.members, value: String(members.filter((m) => m.status === 'active').length) },
              { label: t.pool, value: money(pool, currency) },
              { label: t.collectedThisMonth, value: money(collectedMonth, currency) },
              { label: t.pendingAmount, value: money(Math.max(0, pool - collectedMonth), currency) },
            ].map((s) => (
              <Card key={s.label}><div className="text-lg font-extrabold">{s.value}</div><div className="text-xs text-slate-500">{s.label}</div></Card>
            ))}
          </div>
          <Card className="!py-3 text-sm text-slate-600">
            {t.collected}: <b>{money(collectedAll, currency)}</b> · {t.monthlyAmount}: <b>{money(Number(committee.monthly_amount), currency)}</b>
            {' '}· {t.startDate}: <b>{fmtDate(committee.start_date)}</b> · {t.totalMonths}: <b>{committee.total_months}</b>
            {' '}· <Badge>{committee.status === 'active' ? t.active : committee.status === 'completed' ? t.completed : t.paused}</Badge>
          </Card>

          <div className="flex flex-wrap items-center gap-2">
            <Field label={t.month}>
              <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="!w-auto" />
            </Field>
            <div className="mt-5 flex flex-wrap gap-2">
              <Btn onClick={() => setModal('member')}><Plus size={16} />{t.addMember}</Btn>
              <Btn variant="soft" onClick={() => { setPAmount(String(committee.monthly_amount)); setPMember(pendingMembers[0]?.id ?? members[0]?.id ?? ''); setModal('payment'); }}>
                <ReceiptText size={16} />{t.recordPayment}</Btn>
              <Btn variant="soft" onClick={() => { setDWinner(eligible[0]?.id ?? ''); setModal('draw'); }}>
                <Dices size={16} />{t.draw}</Btn>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="font-bold">{t.members} ({members.length})</h3>
                <div className="relative">
                  <Search size={15} className="absolute top-2.5 text-slate-400 ltr:left-2 rtl:right-2" />
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.search} className="!w-40 !py-1.5 ltr:!pl-7 rtl:!pr-7" />
                </div>
              </div>
              {filteredMembers.length === 0 ? <Empty text={t.nothingYet} /> : (
                <ul className="divide-y divide-slate-100">
                  {filteredMembers.map((m) => (
                    <li key={m.id} className="flex items-center gap-3 py-2">
                      <Avatar path={m.photo_url} name={m.name} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold">{m.name}
                          {m.turn_number != null && <span className="text-xs text-slate-400"> · {t.turn} {m.turn_number}</span>}</div>
                        <div className="text-xs text-slate-500" dir="ltr">{m.phone}</div>
                      </div>
                      {paidMemberIds.has(m.id)
                        ? <Badge>{t.paidThisMonth.split(' ')[0]} ✓</Badge>
                        : <Badge tone="amber">{t.pending}</Badge>}
                      {wonIds.has(m.id) && <Badge tone="slate"><Trophy size={12} /> {t.alreadyWon}</Badge>}
                      <button onClick={() => remove('committee_members', m.id)} className="text-red-500 hover:text-red-700" aria-label={t.delete}><Trash2 size={16} /></button>
                    </li>
                  ))}
                </ul>
              )}
              <h4 className="mb-2 mt-4 font-bold text-amber-700">{t.pendingThisMonth} ({pendingMembers.length})</h4>
              {pendingMembers.length === 0
                ? <p className="text-sm text-green-700">✓ {t.nothingYet}</p>
                : <p className="text-sm text-slate-600">{pendingMembers.map((m) => m.name).join('، ')}</p>}
            </Card>

            <div className="space-y-4">
              <Card>
                <h3 className="mb-3 font-bold">{t.winners}</h3>
                {draws.length === 0 ? <Empty text={t.nothingYet} /> : (
                  <ul className="divide-y divide-slate-100">
                    {draws.map((d) => (
                      <li key={d.id} className="flex items-center justify-between py-2 text-sm">
                        <span><Trophy size={14} className="inline text-amber-500" /> <b>{memberName(d.member_id)}</b>
                          <span className="block text-xs text-slate-400">{d.month_key} · {fmtDate(d.draw_date)} · {d.method === 'manual' ? t.manualDraw : t.automaticDraw}</span></span>
                        <span className="flex items-center gap-2"><b>{money(Number(d.amount), currency)}</b>
                          <button onClick={() => remove('committee_draws', d.id)} className="text-red-500" aria-label={t.delete}><Trash2 size={15} /></button></span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card>
                <h3 className="mb-3 font-bold">{t.paymentHistory}</h3>
                {payments.length === 0 ? <Empty text={t.nothingYet} /> : (
                  <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                    {payments.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                        <span><b>{memberName(p.member_id)}</b>
                          <span className="block text-xs text-slate-400">{p.month_key} · {fmtDate(p.paid_date)} · {methodLabel(t, p.method)}</span></span>
                        <span className="flex items-center gap-2">
                          <b className="text-green-700">{money(Number(p.amount), currency)}</b>
                          <button onClick={() => paymentReceipt(p)} className="text-green-700" aria-label={t.receipt}><ReceiptText size={16} /></button>
                          <button onClick={() => remove('committee_payments', p.id)} className="text-red-500" aria-label={t.delete}><Trash2 size={15} /></button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </div>
        </>
      )}

      {modal === 'committee' && (
        <Modal title={t.newCommittee} onClose={() => setModal(null)}>
          <form onSubmit={createCommittee} className="space-y-3">
            <Field label={t.name}><input value={cName} onChange={(e) => setCName(e.target.value)} required /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.monthlyAmount}><input type="number" min="0" step="any" value={cAmount} onChange={(e) => setCAmount(e.target.value)} required /></Field>
              <Field label={t.totalMonths}><input type="number" min="1" value={cMonths} onChange={(e) => setCMonths(e.target.value)} required /></Field>
              <Field label={t.startDate}><input type="date" value={cStart} onChange={(e) => setCStart(e.target.value)} required /></Field>
              <Field label={t.status}>
                <select value={cStatus} onChange={(e) => setCStatus(e.target.value as Committee['status'])}>
                  <option value="active">{t.active}</option><option value="paused">{t.paused}</option><option value="completed">{t.completed}</option>
                </select>
              </Field>
            </div>
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setModal(null)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}

      {modal === 'member' && (
        <Modal title={t.addMember} onClose={() => setModal(null)}>
          <form onSubmit={addMember} className="space-y-3">
            <Field label={t.name}><input value={mName} onChange={(e) => setMName(e.target.value)} required /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.phone}><input value={mPhone} onChange={(e) => setMPhone(e.target.value)} dir="ltr" /></Field>
              <Field label={t.turn}><input type="number" min="1" value={mTurn} onChange={(e) => setMTurn(e.target.value)} /></Field>
            </div>
            <Field label={t.photo}><input type="file" accept="image/*" onChange={(e) => setMPhoto(e.target.files?.[0] ?? null)} /></Field>
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setModal(null)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}

      {modal === 'payment' && committee && (
        <Modal title={t.recordPayment} onClose={() => setModal(null)}>
          <form onSubmit={recordPayment} className="space-y-3">
            <Field label={t.members}>
              <select value={pMember} onChange={(e) => setPMember(e.target.value)} required>
                {members.map((m) => <option key={m.id} value={m.id}>{m.name}{paidMemberIds.has(m.id) ? ' ✓' : ''}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.amount}><input type="number" min="0" step="any" value={pAmount} onChange={(e) => setPAmount(e.target.value)} required /></Field>
              <Field label={t.month}><input type="month" value={month} onChange={(e) => setMonth(e.target.value)} required /></Field>
              <Field label={t.paidDate}><input type="date" value={pDate} onChange={(e) => setPDate(e.target.value)} required /></Field>
              <Field label={t.method}><MethodSelect t={t} value={pMethod} onChange={setPMethod} /></Field>
            </div>
            <div className="flex gap-2"><Btn type="submit" disabled={busy || !pMember}>{t.save}</Btn><Btn variant="ghost" onClick={() => setModal(null)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}

      {modal === 'draw' && committee && (
        <Modal title={`${t.draw} — ${committee.name}`} onClose={() => setModal(null)}>
          <div className="space-y-4">
            <p className="text-sm text-slate-600">{t.pool}: <b>{money(pool, currency)}</b> · {t.notWonYet}: <b>{eligible.length}</b></p>
            <div>
              <label>{t.manualDraw}</label>
              <div className="flex gap-2">
                <select value={dWinner} onChange={(e) => setDWinner(e.target.value)}>
                  {eligible.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
                <Btn disabled={busy || !dWinner} onClick={() => doDraw('manual')}><Trophy size={15} />{t.pickWinner}</Btn>
              </div>
            </div>
            <div className="border-t border-slate-100 pt-4">
              <label>{t.automaticDraw}</label>
              <Btn variant="soft" disabled={busy || eligible.length === 0} onClick={() => doDraw('automatic')} className="w-full">
                <Dices size={16} />{t.runDraw}</Btn>
            </div>
          </div>
        </Modal>
      )}

      {receipt && <ReceiptModal t={t} receipt={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
