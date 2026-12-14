import { useEffect, useMemo, useState } from 'react';
import { Eraser, Printer, Share2 } from 'lucide-react';
import type { Ctx } from '../lib/ctx';
import { money } from '../lib/format';
import {
  BluetoothPrintButton, Btn, Card, Field, PrintSizeSelector,
  printWithSize, useBluetoothPrint, usePrintSize,
} from '../components/ui';

interface SlipDraft { heading: string; body: string; total: string; namePhone: string }

const STORAGE_KEY = 'dh_slip_draft';
const EMPTY: SlipDraft = { heading: '', body: '', total: '', namePhone: '' };

function loadDraft(): SlipDraft {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<SlipDraft>;
    return {
      heading: parsed.heading ?? '', body: parsed.body ?? '',
      total: parsed.total ?? '', namePhone: parsed.namePhone ?? '',
    };
  } catch {
    return EMPTY;
  }
}

/** Urdu/Eastern Arabic digits -> Western, so amounts typed either way add up. */
function westernDigits(s: string): string {
  return s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

interface SlipLine { text: string; amountText?: string; amount?: number }

/**
 * A line like "Chai - 100" or "چائے: ۱۰۰" becomes an item + amount row and
 * joins the auto total. Any other line prints exactly as written. The
 * separator is required, so a plain line ending in a phone number or a
 * quantity is never mistaken for an amount.
 */
function parseLine(raw: string): SlipLine {
  const line = raw.trim();
  const m = line.match(/^(.*?)\s*[-–—:=]\s*(\d[\d,]*(?:\.\d+)?)\s*(?:rs\.?|pkr|روپے)?$/i)
    ?? westernDigits(line).match(/^(.*?)\s*[-–—:=]\s*(\d[\d,]*(?:\.\d+)?)\s*(?:rs\.?|pkr|روپے)?$/i);
  if (!m || !m[1].trim()) return { text: line };
  const amount = Number(westernDigits(m[2]).replace(/,/g, ''));
  if (!Number.isFinite(amount)) return { text: line };
  return { text: m[1].trim(), amountText: m[2], amount };
}

export default function Slip({ ctx }: { ctx: Ctx }) {
  const { t, lang, currency } = ctx;
  const [draft, setDraft] = useState<SlipDraft>(loadDraft);
  const [printSize, setPrintSize] = usePrintSize();
  const bluetooth = useBluetoothPrint(t);

  // Keep the last slip on this device so it is never lost by leaving the page.
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  }, [draft]);

  const set = (patch: Partial<SlipDraft>) => setDraft((d) => ({ ...d, ...patch }));

  const lines = useMemo(
    () => draft.body.split('\n').map((l) => l.trim()).filter(Boolean).map(parseLine),
    [draft.body]);
  const autoTotal = lines.reduce((sum, l) => sum + (l.amount ?? 0), 0);
  const manualTotal = draft.total.trim() === '' ? null : Number(westernDigits(draft.total));
  const total = manualTotal != null && Number.isFinite(manualTotal) ? manualTotal : autoTotal;
  const hasText = lines.length > 0;

  const heading = draft.heading.trim() || 'Daily Hisab';
  const printedAt = new Date().toLocaleString(
    lang === 'ur' ? 'ur-PK' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });

  const shareText = [
    heading,
    ...lines.map((l) => (l.amountText ? `${l.text} - ${l.amountText}` : l.text)),
    ...(total > 0 ? [`${t.grandTotal}: ${money(total, currency)}`] : []),
    ...(draft.namePhone.trim() ? [draft.namePhone.trim()] : []),
  ].join('\n');

  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: heading, text: shareText }); return; } catch { /* fall through */ }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank');
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card>
        <div className="space-y-4">
          <Field label={t.slipHeading}>
            <input value={draft.heading} placeholder="Daily Hisab"
              onChange={(e) => set({ heading: e.target.value })} />
          </Field>
          <Field label={t.slipText}>
            <textarea rows={9} value={draft.body}
              onChange={(e) => set({ body: e.target.value })} />
            <p className="mt-1 text-xs text-slate-500">{t.slipTextHint}</p>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.slipTotal}>
              <input type="number" inputMode="decimal" min="0" value={draft.total}
                placeholder={autoTotal > 0 ? String(autoTotal) : '0'}
                onChange={(e) => set({ total: e.target.value })} />
              <p className="mt-1 text-xs text-slate-500">{t.slipTotalHint}</p>
            </Field>
            <Field label={t.slipNamePhone}>
              <input value={draft.namePhone}
                onChange={(e) => set({ namePhone: e.target.value })} />
            </Field>
          </div>
          <Btn variant="ghost" disabled={!hasText && !draft.heading && !draft.namePhone}
            onClick={() => setDraft(EMPTY)}>
            <Eraser size={16} />{t.slipClear}
          </Btn>
        </div>
      </Card>

      <Card>
        <h3 className="mb-3 font-bold">{t.slipPreview}</h3>
        {/* Same slip structure as ReceiptModal, so Thermal/A4 print CSS and
            Bluetooth raster printing (Urdu included) work unchanged. */}
        <div id="receipt-print" className="mx-auto max-w-sm rounded-xl border border-green-200 bg-white p-5">
          <div className="text-center">
            <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="Daily Hisab logo" className="mx-auto mb-2 h-12 w-12 rounded-xl" />
            <div className="text-xl font-extrabold text-green-800">{heading}</div>
            <div className="text-xs text-slate-500">Your Money. Your Records. One Place.</div>
            <div className="mt-2 font-bold">{t.slip}</div>
            <div className="text-xs text-slate-500">{printedAt}</div>
          </div>
          <div className="my-4 border-t border-dashed border-slate-300" />
          {hasText ? (
            <dl className="space-y-1.5 text-sm">
              {lines.map((l, i) => (l.amountText ? (
                <div key={i} className="flex justify-between gap-4">
                  <dt className="min-w-0 break-words">{l.text}</dt><dd className="font-semibold">{l.amountText}</dd>
                </div>
              ) : (
                <div key={i} className="break-words">{l.text}</div>
              )))}
            </dl>
          ) : (
            <p className="text-center text-sm text-slate-400">{t.nothingYet}</p>
          )}
          {total > 0 && (
            <>
              <div className="my-4 border-t border-dashed border-slate-300" />
              <div className="flex justify-between text-base font-extrabold text-green-800">
                <span>{t.grandTotal}</span><span>{money(total, currency)}</span>
              </div>
            </>
          )}
          <p className="mt-4 text-center text-xs text-slate-500">
            {draft.namePhone.trim() && <>{draft.namePhone.trim()}<br /></>}
            {t.thankYou}<br />Daily Hisab by <b>Muhammad Adeel Ubaid</b>
          </p>
        </div>
        <PrintSizeSelector t={t} size={printSize} setSize={setPrintSize} />
        <div className="no-print mt-3 flex flex-wrap justify-center gap-2">
          <Btn disabled={!hasText} onClick={() => printWithSize(printSize)}>
            <Printer size={16} />{t.print}
          </Btn>
          <BluetoothPrintButton t={t} busy={bluetooth.busy} disabled={!hasText} onClick={bluetooth.print} />
          <Btn variant="soft" disabled={!hasText} onClick={share}><Share2 size={16} />{t.share}</Btn>
        </div>
        {bluetooth.note}
      </Card>
    </div>
  );
}
