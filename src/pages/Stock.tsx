import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowDownCircle, ArrowUpCircle, Pencil, Plus, Printer, ScanBarcode, Search, Trash2, Wand2 } from 'lucide-react';
import { supabase, uploadPhoto } from '../lib/supabase';
import type { Ctx } from '../lib/ctx';
import { fmtDate, money, num, todayISO } from '../lib/format';
import type { Product, StockMovement } from '../types';
import { Avatar, Badge, Btn, Card, Empty, ErrorBox, Field, Loading, Modal, useConfirmDelete } from '../components/ui';
import BarcodeScanner from '../components/BarcodeScanner';
import BarcodeLabels from '../components/BarcodeLabels';
import { barcodeSvgString, generateEan13, normalizeBarcode } from '../lib/barcode';

export default function Stock({ ctx }: { ctx: Ctx }) {
  const { t, currency } = ctx;
  const { askDelete, confirmModal } = useConfirmDelete(t);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'low'>('all');
  const [busy, setBusy] = useState(false);

  const [productModal, setProductModal] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [name, setName] = useState(''); const [sku, setSku] = useState('');
  const [category, setCategory] = useState(''); const [purchase, setPurchase] = useState('');
  const [sale, setSale] = useState(''); const [qty, setQty] = useState('0');
  const [alertAt, setAlertAt] = useState('5'); const [unit, setUnit] = useState('pcs');
  const [photo, setPhoto] = useState<File | null>(null);
  const [barcode, setBarcode] = useState('');
  const [scanBarcode, setScanBarcode] = useState(false);
  const [labels, setLabels] = useState<{ initialId: string | null } | null>(null);

  const [moveModal, setMoveModal] = useState(false);
  const [moveProduct, setMoveProduct] = useState<Product | null>(null);
  const [moveType, setMoveType] = useState<'in' | 'out'>('in');
  const [moveQty, setMoveQty] = useState(''); const [moveDate, setMoveDate] = useState(todayISO());
  const [moveNotes, setMoveNotes] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    const [pr, mv] = await Promise.all([
      supabase.from('products').select('*').order('name'),
      supabase.from('stock_movements').select('*').order('movement_date', { ascending: false }),
    ]);
    if (pr.error) throw pr.error;
    if (mv.error) throw mv.error;
    setProducts((pr.data ?? []) as Product[]);
    setMovements((mv.data ?? []) as StockMovement[]);
  }, []);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : t.error)).finally(() => setLoading(false));
  }, [load, t.error]);

  const isLow = (p: Product) => Number(p.stock_qty) <= Number(p.low_stock_alert);
  const lowCount = products.filter(isLow).length;
  const inventoryValue = products.reduce((s, p) => s + Number(p.stock_qty) * Number(p.purchase_price), 0);
  const potentialValue = products.reduce((s, p) => s + Number(p.stock_qty) * Number(p.sale_price), 0);
  const filtered = products.filter((p) =>
    (filter === 'all' || isLow(p)) &&
    (p.name + p.sku + p.category + (p.barcode ?? '')).toLowerCase().includes(search.toLowerCase()));
  const productName = (id: string) => products.find((p) => p.id === id)?.name ?? '';

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : t.error); }
    finally { setBusy(false); }
  };

  const openProduct = (row: Product | null) => {
    setEditing(row); setPhoto(null);
    setName(row?.name ?? ''); setSku(row?.sku ?? ''); setCategory(row?.category ?? '');
    setPurchase(row ? String(row.purchase_price) : ''); setSale(row ? String(row.sale_price) : '');
    setQty(row ? String(row.stock_qty) : '0'); setAlertAt(row ? String(row.low_stock_alert) : '5');
    setUnit(row?.unit ?? 'pcs'); setBarcode(row?.barcode ?? '');
    setProductModal(true);
  };

  const saveProduct = (e: FormEvent) => {
    e.preventDefault();
    const code = normalizeBarcode(barcode);
    if (code && products.some((p) => p.barcode === code && p.id !== editing?.id)) {
      setError(t.barcodeTaken); return;
    }
    run(async () => {
      if (!supabase) return;
      const photoPath = photo ? await uploadPhoto(photo, 'products') : editing?.photo_url ?? null;
      const payload = {
        name: name.trim(), sku: sku.trim(), category: category.trim(),
        purchase_price: num(purchase), sale_price: num(sale), stock_qty: num(qty),
        low_stock_alert: num(alertAt), unit: unit.trim() || 'pcs', photo_url: photoPath,
        barcode: code || null,
      };
      const { error: err } = editing
        ? await supabase.from('products').update(payload).eq('id', editing.id)
        : await supabase.from('products').insert(payload);
      if (err) throw new Error(/duplicate|unique/i.test(err.message) ? t.barcodeTaken : err.message);
      setProductModal(false);
    });
  };

  const generateMissingBarcodes = () => run(async () => {
    if (!supabase) return;
    const taken = new Set(products.map((p) => p.barcode).filter(Boolean) as string[]);
    for (const p of products.filter((x) => !x.barcode)) {
      const code = generateEan13(taken);
      taken.add(code);
      const { error: err } = await supabase.from('products').update({ barcode: code }).eq('id', p.id);
      if (err) throw err;
    }
  });

  const removeProduct = (row: Product) =>
    askDelete(t.confirmDelete, async () => {
    run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from('products').delete().eq('id', row.id);
      if (err) throw err;
    });
    }, row.name);

  const openMove = (row: Product, type: 'in' | 'out') => {
    setMoveProduct(row); setMoveType(type);
    setMoveQty(''); setMoveDate(todayISO()); setMoveNotes('');
    setMoveModal(true);
  };

  const saveMove = (e: FormEvent) => {
    e.preventDefault();
    if (!moveProduct) return;
    const q = num(moveQty);
    const newQty = moveType === 'in' ? Number(moveProduct.stock_qty) + q : Number(moveProduct.stock_qty) - q;
    if (newQty < 0) { setError(t.notEnoughStock); return; }
    run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from('stock_movements').insert({
        product_id: moveProduct.id, type: moveType, qty: q,
        movement_date: moveDate, notes: moveNotes.trim(),
      });
      if (err) throw err;
      const { error: err2 } = await supabase.from('products')
        .update({ stock_qty: newQty }).eq('id', moveProduct.id);
      if (err2) throw err2;
      setMoveModal(false);
    });
  };

  const removeMove = (row: StockMovement) =>
    askDelete(t.confirmDelete, async () => {
    const product = products.find((p) => p.id === row.product_id);
    run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.from('stock_movements').delete().eq('id', row.id);
      if (err) throw err;
      if (product) {
        const reversed = row.type === 'in'
          ? Math.max(0, Number(product.stock_qty) - Number(row.qty))
          : Number(product.stock_qty) + Number(row.qty);
        const { error: err2 } = await supabase.from('products')
          .update({ stock_qty: reversed }).eq('id', product.id);
        if (err2) throw err2;
      }
    });
    });

  if (loading) return <Loading t={t} />;

  return (
    <div className="space-y-4">
      {confirmModal}
      {error && <ErrorBox message={error} />}
      <div className="grid grid-cols-3 gap-3">
        <Card><div className="text-lg font-extrabold">{products.length}</div><div className="text-xs text-slate-500">{t.products}</div></Card>
        <Card><div className="text-lg font-extrabold text-red-600">{lowCount}</div><div className="text-xs text-slate-500">{t.lowStockItems}</div></Card>
        <Card><div className="text-lg font-extrabold text-green-800">{money(inventoryValue, currency)}</div><div className="text-xs text-slate-500">{t.inventoryValue}</div></Card>
      </div>
      <Card className="!py-3 text-sm">
        <span className="text-slate-500">{t.potentialSales}: </span>
        <b className="text-green-800">{money(potentialValue, currency)}</b>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={15} className="absolute top-2.5 text-slate-400 ltr:left-2 rtl:right-2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.search} className="!w-52 ltr:!pl-7 rtl:!pr-7" />
        </div>
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="!w-auto">
          <option value="all">{t.all}</option><option value="low">{t.lowStock}</option>
        </select>
        <Btn onClick={() => openProduct(null)}><Plus size={16} />{t.addProduct}</Btn>
        {products.length > 0 && (
          <Btn variant="soft" onClick={() => setLabels({ initialId: null })}><Printer size={16} />{t.printLabels}</Btn>
        )}
      </div>

      {products.length === 0 ? <Empty text={t.noProducts} /> : (
        <Card>
          {filtered.length === 0 ? <Empty text={t.nothingYet} /> : (
            <ul className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <li key={p.id} className={`flex items-center justify-between gap-2 rounded-lg px-2 py-2.5 text-sm ${isLow(p) ? 'bg-red-50' : ''}`}>
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Avatar path={p.photo_url} name={p.name} size={36} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{p.name}</span>
                      <span className="block truncate text-xs text-slate-400">
                        {[p.sku, p.category, p.barcode].filter(Boolean).join(' · ')}
                        {p.sku || p.category || p.barcode ? ' · ' : ''}
                        {t.purchasePrice}: {money(Number(p.purchase_price), currency)} · {t.salePrice}: {money(Number(p.sale_price), currency)}
                      </span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="text-end">
                      <b className={isLow(p) ? 'text-red-600' : 'text-green-800'}>{Number(p.stock_qty)} {p.unit}</b>
                      <span className="block text-[11px] text-slate-400">{t.inStock}</span>
                    </span>
                    {isLow(p) && <Badge tone="red">{t.lowStock}</Badge>}
                    <Btn variant="soft" className="!px-2 !py-1.5" onClick={() => openMove(p, 'in')}><ArrowDownCircle size={15} />{t.stockIn}</Btn>
                    <Btn variant="ghost" className="!px-2 !py-1.5" onClick={() => openMove(p, 'out')}><ArrowUpCircle size={15} />{t.stockOut}</Btn>
                    {p.barcode && (
                      <button onClick={() => setLabels({ initialId: p.id })} className="text-green-700" aria-label={t.printLabels}><Printer size={15} /></button>
                    )}
                    <button onClick={() => openProduct(p)} className="text-slate-500" aria-label={t.edit}><Pencil size={15} /></button>
                    <button onClick={() => removeProduct(p)} className="text-red-500" aria-label={t.delete}><Trash2 size={15} /></button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Card>
        <h3 className="mb-2 font-bold">{t.movementHistory}</h3>
        {movements.length === 0 ? <Empty text={t.nothingYet} /> : (
          <ul className="divide-y divide-slate-100">
            {movements.slice(0, 30).map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-semibold">{productName(m.product_id)}</span>
                  <span className="block truncate text-xs text-slate-400">
                    {fmtDate(m.movement_date)}{m.notes && <> · {m.notes}</>}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <Badge tone={m.type === 'in' ? 'green' : 'amber'}>
                    {m.type === 'in' ? t.stockIn : t.stockOut}: {Number(m.qty)}
                  </Badge>
                  <button onClick={() => removeMove(m)} className="text-red-500" aria-label={t.delete}><Trash2 size={15} /></button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {productModal && (
        <Modal title={editing ? t.editProduct : t.addProduct} onClose={() => setProductModal(false)}>
          <form onSubmit={saveProduct} className="space-y-3">
            <Field label={t.name}><input value={name} onChange={(e) => setName(e.target.value)} required /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.sku}><input value={sku} onChange={(e) => setSku(e.target.value)} dir="ltr" /></Field>
              <Field label={t.category}><input value={category} onChange={(e) => setCategory(e.target.value)} /></Field>
              <Field label={t.purchasePrice}><input type="number" min="0" step="any" value={purchase} onChange={(e) => setPurchase(e.target.value)} /></Field>
              <Field label={t.salePrice}><input type="number" min="0" step="any" value={sale} onChange={(e) => setSale(e.target.value)} /></Field>
              <Field label={t.stockQty}><input type="number" min="0" step="any" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
              <Field label={t.lowStockAlert}><input type="number" min="0" step="any" value={alertAt} onChange={(e) => setAlertAt(e.target.value)} /></Field>
              <Field label={t.unit}><input value={unit} onChange={(e) => setUnit(e.target.value)} /></Field>
              <Field label={t.photo}><input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} /></Field>
            </div>
            <Field label={t.barcode}>
              <div className="flex gap-2">
                <input value={barcode} onChange={(e) => setBarcode(e.target.value)}
                  placeholder={t.barcodePlaceholder} dir="ltr" className="min-w-0 flex-1" />
                <Btn variant="soft" className="shrink-0" onClick={() => setBarcode(generateEan13(
                  new Set(products.filter((p) => p.id !== editing?.id).map((p) => p.barcode).filter(Boolean) as string[])))}>
                  <Wand2 size={15} />{t.generateBarcode}
                </Btn>
                <Btn variant="soft" className="shrink-0" onClick={() => setScanBarcode(true)}>
                  <ScanBarcode size={15} />{t.scanBarcode}
                </Btn>
              </div>
            </Field>
            <p className="-mt-1 text-xs text-slate-500">{t.barcodeHint}</p>
            {normalizeBarcode(barcode) && (
              <div className="flex justify-center rounded-xl border border-slate-200 bg-white py-2"
                dangerouslySetInnerHTML={{ __html: barcodeSvgString(barcode, 46, 17) }} />
            )}
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setProductModal(false)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}

      {scanBarcode && (
        <BarcodeScanner t={t} title={t.scanBarcode} continuous={false}
          onClose={() => setScanBarcode(false)}
          onCode={(code) => { setBarcode(code); return { ok: true, message: code }; }} />
      )}

      {labels && (
        <BarcodeLabels t={t} currency={currency} products={products}
          shopName={ctx.profile?.full_name || 'Daily Hisab'}
          initialId={labels.initialId} busy={busy}
          onGenerateMissing={generateMissingBarcodes}
          onClose={() => setLabels(null)} />
      )}

      {moveModal && moveProduct && (
        <Modal title={`${t.addMovement} — ${moveProduct.name}`} onClose={() => setMoveModal(false)}>
          <form onSubmit={saveMove} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.scope}>
                <select value={moveType} onChange={(e) => setMoveType(e.target.value as 'in' | 'out')}>
                  <option value="in">{t.stockIn}</option><option value="out">{t.stockOut}</option>
                </select>
              </Field>
              <Field label={`${t.qty} (${moveProduct.unit})`}>
                <input type="number" min="0" step="any" value={moveQty} onChange={(e) => setMoveQty(e.target.value)} required />
              </Field>
              <Field label={t.date}><input type="date" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} required /></Field>
              <Field label={t.notes}><input value={moveNotes} onChange={(e) => setMoveNotes(e.target.value)} /></Field>
            </div>
            <p className="text-xs text-slate-500">{t.inStock}: {Number(moveProduct.stock_qty)} {moveProduct.unit}</p>
            <div className="flex gap-2"><Btn type="submit" disabled={busy}>{t.save}</Btn><Btn variant="ghost" onClick={() => setMoveModal(false)}>{t.cancel}</Btn></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
