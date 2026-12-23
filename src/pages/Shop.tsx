import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Store, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/ctx';
import { currentMonthKey, fmtDate, money, num, todayISO } from '../lib/format';
import type { Method, Shop as ShopRow, ShopSale } from '../types';
import { Btn, Card, Empty, ErrorBox, Field, Loading, MethodSelect, Modal, methodLabel, useConfirmDelete } from '../components/ui';

export default function Shop({ ctx }: { ctx: Ctx }) {
  const { t, currency } = ctx;
  const { askDelete, confirmModal } = useConfirmDelete(t);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [shops, setShops] = useState<ShopRow[]>([]);
  const [sales, setSales] = useState<ShopSale[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [month, setMonth] = useState(currentMonthKey());
  const [busy, setBusy] = useState(false);

  const [shopModal, setShopModal] = useState(false);
  const [editingShop, setEditingShop] = useState<ShopRow | null>(null);
  const [sName, setSName] = useState(''); const [sPhone, setSPhone] = useState('');
  const [sAddress, setSAddress] = useState(''); const [sNotes, setSNotes] = useState('');

  const [saleModal, setSaleModal] = useState(false);
  const [editingSale, setEditingSale] = useState<ShopSale | null>(null);
  const [saleDate, setSaleDate] = useState(todayISO()); const [saleAmount, setSaleAmount] = useState('');
  const [saleMethod, setSaleMethod] = useState<Method>('cash'); const [saleNotes, setSaleNotes] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    const [sh, sa] = await Promise.all([
      supabase.from('shops').select('*').order('created_at'),
      supabase.from('shop_sales').select('*').order('sale_date', { ascending: false }),
    ]);
    if (sh.error) throw sh.error;
    if (sa.error) throw sa.error;
    const shopRows = (sh.data ?? []) as ShopRow[];
    setShops(shopRows);
    setSales((sa.data ?? []) as ShopSale[]);
    setSelectedId((prev) => prev || shopRows[0]?.id || '');
  }, []);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : t.error)).finally(() => setLoading(false));
  }, [load, t.error]);

  const shop = shops.find((s) => s.id === selectedId) ?? null;
  const shopSales = sales.filter((s) => s.shop_id === selectedId);
  const sum = (rows: ShopSale[]) => rows.reduce((a, r) => a + Number(r.amount), 0);
  const todayTotal = sum(shopSales.filter((s) => s.sale_date === todayISO()));
  const monthTotal = sum(shopSales.filter((s) => s.sale_date.startsWith(month)));
  const filtered = shopSales.filter((s) =>
    s.sale_date.startsWith(month) && s.notes.toLowerCase().includes(search.toLowerCase()));

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : t.error); }
    finally { setBusy(false); }
  };

  const openShop = (row: ShopRow | null) => {
    setEditingShop(row);
    setSName(row?.name ?? ''); setSPhone(row?.phone ?? '');
    setSAddress(row?.address ?? ''); setSNotes(row?.notes ?? '');
    setShopModal(true);
  };

  const saveShop = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (!supabase) return;
      const payload = { name: sName.trim(), phone: sPhone.trim(), address: sAddress.trim(), notes: sNotes.trim() };
      const { data, error: err } = editingShop
        ? await supabase.from('shops').update(payload).eq('id', editingShop.id).select().single()
        : await supabase.from('shops').insert(payload).select().single();
      if (err) throw err;
      setSelectedId((data as ShopRow).id);
      setShopModal(false);
    });
  };

  const removeShop = (row: ShopRow) =>
    askDelete(t.confirmDelete, async () => {
    run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from('shops').delete().eq('id', row.id);
      if (err) throw err;
      if (selectedId === row.id) setSelectedId('');
    });
    }, row.name);

  const openSale = (row: ShopSale | null) => {
    setEditingSale(row);
    setSaleDate(row?.sale_date ?? todayISO());
    setSaleAmount(row ? String(row.amount) : '');
    setSaleMethod(row?.method ?? 'cash'); setSaleNotes(row?.notes ?? '');
    setSaleModal(true);
  };

  const saveSale = (e: FormEvent) => {
    e.preventDefault();
    if (!shop) return;
    run(async () => {
      if (!supabase) return;
      const payload = {
        shop_id: shop.id, sale_date: saleDate, amount: num(saleAmount),
        method: saleMethod, notes: saleNotes.trim(),
      };
      const { error: err } = editingSale
        ? await supabase.from('shop_sales').update(payload).eq('id', editingSale.id)
        : await supabase.from('shop_sales').insert(payload);
      if (err) throw err;
      setSaleModal(false);
    });
  };

  const removeSale = (row: ShopSale) =>
    askDelete(t.confirmDelete, async () => {
    run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from('shop_sales').delete().eq('id', row.id);
      if (err) throw err;
    });
    });

  if (loading) return <Loading t={t} />;

  return (
    <div className="space-y-4">
      {confirmModal}
      {error && <ErrorBox message={error} />}
      <div className="flex flex-wrap items-center gap-2">
        <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="!w-auto min-w-44">
          <option value="">{t.selectShop}</option>
          {shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <Btn onClick={() => openShop(null)}><Plus size={16} />{t.addShop}</Btn>
        {shop && <Btn variant="soft" onClick={() => openShop(shop)}><Pencil size={15} />{t.editShop}</Btn>}
        {shop && <Btn variant="danger" onClick={() => removeShop(shop)}><Trash2 size={15} />{t.delete}</Btn>}
      </div>

      {shops.length === 0 ? <Empty text={t.noShops} /> : !shop ? <Empty text={t.selectShop} /> : (
        <>
          <Card>
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-green-100 text-green-800"><Store size={22} /></div>
              <div className="min-w-0">
                <div className="font-extrabold text-slate-800">{shop.name}</div>
                <div className="text-xs text-slate-500">
                  {[shop.phone, shop.address, shop.notes].filter(Boolean).join(' · ') || '—'}
                </div>
              </div>
            </div>
          </Card>
          <div className="grid grid-cols-3 gap-3">
            <Card><div className="text-lg font-extrabold text-green-800">{money(todayTotal, currency)}</div><div className="text-xs text-slate-500">{t.salesToday}</div></Card>
            <Card><div className="text-lg font-extrabold text-green-800">{money(monthTotal, currency)}</div><div className="text-xs text-slate-500">{t.salesThisMonth}</div></Card>
            <Card><div className="text-lg font-extrabold">{money(sum(shopSales), currency)}</div><div className="text-xs text-slate-500">{t.salesAllTime}</div></Card>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={15} className="absolute top-2.5 text-slate-400 ltr:left-2 rtl:right-2" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.search} className="!w-52 ltr:!pl-7 rtl:!pr-7" />
            </div>
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="!w-auto" aria-label={t.month} />
            <Btn onClick={() => openSale(null)}><Plus size={16} />{t.addSale}</Btn>
          </div>

          <Card>
            <h3 className="mb-2 font-bold">{t.saleHistory}</h3>
            {filtered.length === 0 ? <Empty text={t.nothingYet} /> : (
              <ul className="divide-y divide-slate-100">
                {filtered.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                    <span className="min-w-0">
                      <span className="font-semibold">{fmtDate(s.sale_date)}</span>
                      <span className="block truncate text-xs text-slate-400">
                        {methodLabel(t, s.method)}{s.notes && <> · {s.notes}</>}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <b className="text-green-800">{money(Number(s.amount), currency)}</b>
                      <button onClick={() => openSale(s)} className="text-slate-500" aria-label={t.edit}><Pencil size={15} /></button>
                      <button onClick={() => removeSale(s)} className="text-red-500" aria-label={t.delete}><Trash2 size={15} /></button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}

      {shopModal && (
        <Modal title={editingShop ? t.editShop : t.addShop} onClose={() => setShopModal(false)}>
          <form onSubmit={saveShop} className="space-y-3">
            <Field label={t.name}><input value={sName} onChange={(e) => setSName(e.target.value)} required /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.phone}><input value={sPhone} onChange={(e) => setSPhone(e.target.value)} dir="ltr" /></Field>
              <Field label={t.address}><input value={sAddress} onChange={(e) => setSAddress(e.target.value)} /></Field>
            </div>
            <Field label={t.notes}><input value={sNotes} onChange={(e) => setSNotes(e.target.value)} /></Field>
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setShopModal(false)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}

      {saleModal && (
        <Modal title={editingSale ? t.editSale : t.addSale} onClose={() => setSaleModal(false)}>
          <form onSubmit={saveSale} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.date}><input type="date" value={saleDate} onChange={(e) => setSaleDate(e.target.value)} required /></Field>
              <Field label={t.amount}><input type="number" min="0" step="any" value={saleAmount} onChange={(e) => setSaleAmount(e.target.value)} required /></Field>
              <Field label={t.method}><MethodSelect t={t} value={saleMethod} onChange={setSaleMethod} /></Field>
              <Field label={t.notes}><input value={saleNotes} onChange={(e) => setSaleNotes(e.target.value)} /></Field>
            </div>
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setSaleModal(false)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
