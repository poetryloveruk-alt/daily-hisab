import { useMemo, useState } from 'react';
import { Printer, Wand2 } from 'lucide-react';
import type { Dict } from '../lib/i18n';
import { money } from '../lib/format';
import { barcodeSvgString } from '../lib/barcode';
import type { Product } from '../types';
import { Btn, Modal } from './ui';

type LabelSize = 'a4' | 'thermal';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Print barcode labels by cloning a label sheet onto <body> and hiding #root
 * in print CSS — same approach as printWithSize() for receipts.
 * A4: 3-column grid of ~63x38mm labels to cut/stick. Thermal: one 54mm-wide
 * label per page section for 58mm (and 80mm) thermal printers.
 */
function printLabels(
  items: { product: Product; copies: number }[],
  size: LabelSize,
  shopName: string,
  currency: string,
) {
  const label = (p: Product) => `
    <div class="dh-label">
      <div class="dh-label-shop">${esc(shopName)}</div>
      <div class="dh-label-name">${esc(p.name)}</div>
      <div class="dh-label-price">${esc(money(Number(p.sale_price), currency))}</div>
      ${barcodeSvgString(p.barcode ?? '', size === 'a4' ? 52 : 46, size === 'a4' ? 18 : 16)}
    </div>`;
  const sheet = document.createElement('div');
  sheet.className = 'dh-label-clone';
  sheet.innerHTML = `<div class="dh-label-sheet dh-label-${size}">${
    items.flatMap(({ product, copies }) => Array.from({ length: copies }, () => label(product))).join('')
  }</div>`;
  document.body.appendChild(sheet);
  document.body.dataset.printSize = size === 'a4' ? 'labels-a4' : 'labels-thermal';

  let style = document.getElementById('dh-page-size') as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = 'dh-page-size';
    document.head.appendChild(style);
  }
  style.textContent = size === 'thermal'
    ? '@page { size: 58mm auto; margin: 0; }'
    : '@page { size: A4; margin: 8mm; }';

  const cleanup = () => {
    delete document.body.dataset.printSize;
    style?.remove();
    sheet.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
}

/** Pick products + copies, then print their barcode labels. */
export default function BarcodeLabels({ t, currency, products, shopName, initialId, busy, onGenerateMissing, onClose }: {
  t: Dict;
  currency: string;
  products: Product[];
  shopName: string;
  initialId: string | null;
  busy: boolean;
  onGenerateMissing: () => void;
  onClose: () => void;
}) {
  const [size, setSize] = useState<LabelSize>('a4');
  const [copies, setCopies] = useState<Record<string, number>>(() =>
    Object.fromEntries(products.map((p) => [p.id, initialId ? (p.id === initialId ? 1 : 0) : (p.barcode ? 1 : 0)])));

  const missing = products.filter((p) => !p.barcode);
  const chosen = useMemo(
    () => products
      .filter((p) => p.barcode && (copies[p.id] ?? 0) > 0)
      .map((p) => ({ product: p, copies: copies[p.id] })),
    [products, copies]);
  const totalLabels = chosen.reduce((s, c) => s + c.copies, 0);

  return (
    <Modal title={t.printLabels} onClose={onClose}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">{t.paperSize}</span>
          <div className="flex overflow-hidden rounded-lg border border-slate-300">
            {([['a4', t.labelsA4], ['thermal', t.labelsThermal]] as [LabelSize, string][]).map(([v, label]) => (
              <button key={v} type="button" onClick={() => setSize(v)}
                className={`px-3 py-1.5 text-sm font-semibold ${size === v ? 'bg-green-700 text-white' : 'bg-white text-slate-700'}`}>
                {label}
              </button>
            ))}
          </div>
          <Btn variant="soft" className="!px-2.5 !py-1.5"
            onClick={() => setCopies(Object.fromEntries(products.map((p) => [p.id, p.barcode ? 1 : 0])))}>
            {t.selectAll}
          </Btn>
        </div>

        {missing.length > 0 && (
          <Btn variant="soft" disabled={busy} onClick={onGenerateMissing}>
            <Wand2 size={15} />{t.generateMissingBarcodes} ({missing.length})
          </Btn>
        )}

        <ul className="max-h-[46vh] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
          {products.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{p.name}</span>
                <span className="block text-xs text-slate-400" dir="ltr">
                  {p.barcode ?? t.noBarcodeYet} · {money(Number(p.sale_price), currency)}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                <label className="!mb-0 text-xs">{t.labelCopies}</label>
                <input type="number" min="0" max="200" disabled={!p.barcode}
                  value={copies[p.id] ?? 0} className="!w-16 text-center"
                  onChange={(e) => setCopies({ ...copies, [p.id]: Math.max(0, Math.min(200, Number(e.target.value) || 0)) })} />
              </span>
            </li>
          ))}
        </ul>

        <div className="flex gap-2">
          <Btn disabled={totalLabels === 0}
            onClick={() => printLabels(chosen, size, shopName, currency)}>
            <Printer size={16} />{t.print} ({totalLabels})
          </Btn>
          <Btn variant="ghost" onClick={onClose}>{t.close}</Btn>
        </div>
      </div>
    </Modal>
  );
}
