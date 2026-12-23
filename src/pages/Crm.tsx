import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BellRing, Check, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { supabase, uploadPhoto } from '../lib/supabase';
import type { Ctx } from '../lib/ctx';
import { fmtDate, isOverdue, isToday, todayISO } from '../lib/format';
import type { CrmContact, CrmFollowup } from '../types';
import { Avatar, Badge, Btn, Card, Empty, ErrorBox, Field, Loading, Modal, useConfirmDelete } from '../components/ui';

export default function Crm({ ctx }: { ctx: Ctx }) {
  const { t } = ctx;
  const { askDelete, confirmModal } = useConfirmDelete(t);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [contacts, setContacts] = useState<CrmContact[]>([]);
  const [followups, setFollowups] = useState<CrmFollowup[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | CrmContact['category']>('all');
  const [busy, setBusy] = useState(false);

  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<CrmContact | null>(null);
  const [name, setName] = useState(''); const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(''); const [company, setCompany] = useState('');
  const [category, setCategory] = useState<CrmContact['category']>('customer');
  const [address, setAddress] = useState(''); const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);

  const [fuModal, setFuModal] = useState(false);
  const [fuDate, setFuDate] = useState(todayISO()); const [fuNote, setFuNote] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    const [ct, fu] = await Promise.all([
      supabase.from('crm_contacts').select('*').order('name'),
      supabase.from('crm_followups').select('*').order('followup_date'),
    ]);
    if (ct.error) throw ct.error;
    if (fu.error) throw fu.error;
    setContacts((ct.data ?? []) as CrmContact[]);
    setFollowups((fu.data ?? []) as CrmFollowup[]);
  }, []);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : t.error)).finally(() => setLoading(false));
  }, [load, t.error]);

  const categoryLabel = (c: CrmContact['category']) =>
    ({ customer: t.customers, supplier: t.supplier, lead: t.lead, other: t.other }[c]);
  const pendingFollowups = followups.filter((f) => f.status === 'pending');
  const dueFollowups = pendingFollowups.filter((f) => f.followup_date <= todayISO());
  const selected = contacts.find((c) => c.id === selectedId) ?? null;
  const filtered = contacts.filter((c) =>
    (filter === 'all' || c.category === filter) &&
    (c.name + c.phone + c.company + c.email).toLowerCase().includes(search.toLowerCase()));
  const contactName = (id: string) => contacts.find((c) => c.id === id)?.name ?? '';

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : t.error); }
    finally { setBusy(false); }
  };

  const open = (row: CrmContact | null) => {
    setEditing(row); setPhoto(null);
    setName(row?.name ?? ''); setPhone(row?.phone ?? ''); setEmail(row?.email ?? '');
    setCompany(row?.company ?? ''); setCategory(row?.category ?? 'customer');
    setAddress(row?.address ?? ''); setNotes(row?.notes ?? '');
    setModal(true);
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (!supabase) return;
      const photoPath = photo ? await uploadPhoto(photo, 'crm') : editing?.photo_url ?? null;
      const payload = {
        name: name.trim(), phone: phone.trim(), email: email.trim(), company: company.trim(),
        category, address: address.trim(), notes: notes.trim(), photo_url: photoPath,
      };
      const { data, error: err } = editing
        ? await supabase.from('crm_contacts').update(payload).eq('id', editing.id).select().single()
        : await supabase.from('crm_contacts').insert(payload).select().single();
      if (err) throw err;
      setSelectedId((data as CrmContact).id);
      setModal(false);
    });
  };

  const remove = (row: CrmContact) =>
    askDelete(t.confirmDelete, async () => {
    run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from('crm_contacts').delete().eq('id', row.id);
      if (err) throw err;
      if (selectedId === row.id) setSelectedId('');
    });
    }, row.name);

  const saveFollowup = (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from('crm_followups').insert({
        contact_id: selected.id, followup_date: fuDate, note: fuNote.trim(), status: 'pending',
      });
      if (err) throw err;
      setFuModal(false); setFuNote('');
    });
  };

  const setFuStatus = (row: CrmFollowup, s: CrmFollowup['status']) => run(async () => {
    if (!supabase) return;
    const { error: err } = await supabase.from('crm_followups').update({ status: s }).eq('id', row.id);
    if (err) throw err;
  });

  const removeFollowup = (row: CrmFollowup) =>
    askDelete(t.confirmDelete, async () => {
    run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from('crm_followups').delete().eq('id', row.id);
      if (err) throw err;
    });
    });

  if (loading) return <Loading t={t} />;

  return (
    <div className="space-y-4">
      {confirmModal}
      {error && <ErrorBox message={error} />}
      {dueFollowups.length > 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
          <BellRing size={18} />{t.followupsDue}: {dueFollowups.length}
        </div>
      )}
      <div className="grid grid-cols-3 gap-3">
        <Card><div className="text-lg font-extrabold">{contacts.length}</div><div className="text-xs text-slate-500">{t.contacts}</div></Card>
        <Card><div className="text-lg font-extrabold text-amber-600">{pendingFollowups.length}</div><div className="text-xs text-slate-500">{t.followups} · {t.pending}</div></Card>
        <Card><div className="text-lg font-extrabold text-red-600">{dueFollowups.length}</div><div className="text-xs text-slate-500">{t.followupsDue}</div></Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={15} className="absolute top-2.5 text-slate-400 ltr:left-2 rtl:right-2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.search} className="!w-52 ltr:!pl-7 rtl:!pr-7" />
        </div>
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="!w-auto">
          <option value="all">{t.all}</option><option value="customer">{t.customers}</option>
          <option value="supplier">{t.supplier}</option><option value="lead">{t.lead}</option>
          <option value="other">{t.other}</option>
        </select>
        <Btn onClick={() => open(null)}><Plus size={16} />{t.addContact}</Btn>
      </div>

      {contacts.length === 0 ? <Empty text={t.noContacts} /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            {filtered.length === 0 ? <Empty text={t.nothingYet} /> : (
              <ul className="divide-y divide-slate-100">
                {filtered.map((c) => {
                  const due = pendingFollowups.some((f) => f.contact_id === c.id && f.followup_date <= todayISO());
                  return (
                    <li key={c.id}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-2.5 text-sm ${selectedId === c.id ? 'bg-green-50' : ''} ${due ? 'bg-amber-50' : ''}`}
                      onClick={() => setSelectedId(c.id)}>
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Avatar path={c.photo_url} name={c.name} size={36} />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{c.name}</span>
                          <span className="block truncate text-xs text-slate-400">
                            {[c.company, c.phone, c.email].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <Badge tone="slate">{categoryLabel(c.category)}</Badge>
                        {due && <Badge tone="amber">{t.followupsDue}</Badge>}
                        <button onClick={(e) => { e.stopPropagation(); open(c); }} className="text-slate-500" aria-label={t.edit}><Pencil size={15} /></button>
                        <button onClick={(e) => { e.stopPropagation(); remove(c); }} className="text-red-500" aria-label={t.delete}><Trash2 size={15} /></button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card>
            {!selected ? <Empty text={t.selectContact} /> : (
              <>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Avatar path={selected.photo_url} name={selected.name} size={40} />
                    <div>
                      <h3 className="font-bold">{selected.name}</h3>
                      <p className="text-xs text-slate-500">
                        {[selected.company, selected.address].filter(Boolean).join(' · ')}
                        {selected.phone && <> · <span dir="ltr">{selected.phone}</span></>}
                      </p>
                      {selected.notes && <p className="text-xs text-slate-400">{selected.notes}</p>}
                    </div>
                  </div>
                  <Btn onClick={() => { setFuDate(todayISO()); setFuModal(true); }}>
                    <Plus size={16} />{t.addFollowup}
                  </Btn>
                </div>
                <h4 className="mb-1 font-bold">{t.followups}</h4>
                {followups.filter((f) => f.contact_id === selected.id).length === 0 ? <Empty text={t.nothingYet} /> : (
                  <ul className="divide-y divide-slate-100">
                    {followups.filter((f) => f.contact_id === selected.id).map((f) => {
                      const overdue = f.status === 'pending' && isOverdue(f.followup_date);
                      const today = f.status === 'pending' && isToday(f.followup_date);
                      return (
                        <li key={f.id} className={`flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-sm ${overdue ? 'bg-red-50' : today ? 'bg-amber-50' : ''}`}>
                          <span className="min-w-0">
                            <span className={`font-semibold ${f.status === 'done' ? 'text-slate-400 line-through' : ''}`}>
                              {f.note || t.followups}
                            </span>
                            <span className="block text-xs text-slate-400">{fmtDate(f.followup_date)}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                            {overdue ? <Badge tone="red">{t.overdue}</Badge> : today ? <Badge tone="amber">{t.dueToday}</Badge> : null}
                            {f.status === 'pending'
                              ? <Btn variant="soft" className="!px-2.5 !py-1.5" onClick={() => setFuStatus(f, 'done')}><Check size={15} />{t.markDone}</Btn>
                              : <Btn variant="ghost" className="!px-2.5 !py-1.5" onClick={() => setFuStatus(f, 'pending')}><RotateCcw size={14} />{t.reopen}</Btn>}
                            <button onClick={() => removeFollowup(f)} className="text-red-500" aria-label={t.delete}><Trash2 size={15} /></button>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
          </Card>
        </div>
      )}

      {dueFollowups.length > 0 && (
        <Card>
          <h3 className="mb-2 font-bold">{t.followupsDue}</h3>
          <ul className="divide-y divide-slate-100">
            {dueFollowups.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-semibold">{contactName(f.contact_id)}</span>
                  <span className="block truncate text-xs text-slate-400">
                    {fmtDate(f.followup_date)}{f.note && <> · {f.note}</>}
                  </span>
                </span>
                <Btn variant="soft" className="!px-2.5 !py-1.5" onClick={() => setFuStatus(f, 'done')}>
                  <Check size={15} />{t.markDone}
                </Btn>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {modal && (
        <Modal title={editing ? t.editContact : t.addContact} onClose={() => setModal(false)}>
          <form onSubmit={save} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.name}><input value={name} onChange={(e) => setName(e.target.value)} required /></Field>
              <Field label={t.phone}><input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" /></Field>
              <Field label={t.email}><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" /></Field>
              <Field label={t.company}><input value={company} onChange={(e) => setCompany(e.target.value)} /></Field>
              <Field label={t.category}>
                <select value={category} onChange={(e) => setCategory(e.target.value as CrmContact['category'])}>
                  <option value="customer">{t.customers}</option><option value="supplier">{t.supplier}</option>
                  <option value="lead">{t.lead}</option><option value="other">{t.other}</option>
                </select>
              </Field>
              <Field label={t.photo}><input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} /></Field>
              <Field label={t.address}><input value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
              <Field label={t.notes}><input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            </div>
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setModal(false)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}

      {fuModal && selected && (
        <Modal title={`${t.addFollowup} — ${selected.name}`} onClose={() => setFuModal(false)}>
          <form onSubmit={saveFollowup} className="space-y-3">
            <Field label={t.followupDate}><input type="date" value={fuDate} onChange={(e) => setFuDate(e.target.value)} required /></Field>
            <Field label={t.note}><input value={fuNote} onChange={(e) => setFuNote(e.target.value)} /></Field>
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setFuModal(false)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
