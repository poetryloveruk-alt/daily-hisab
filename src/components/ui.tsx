import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { Bluetooth, Loader2, Printer, Share2, Trash2, User, X } from 'lucide-react';
import { photoSignedUrl } from '../lib/supabase';
import { BluetoothPrintError, printReceiptViaBluetooth } from '../lib/bluetoothPrint';
import type { Dict } from '../lib/i18n';
import type { Method, ReceiptData } from '../types';

export function Btn(props: {
  children: ReactNode; onClick?: (e: MouseEvent<HTMLButtonElement>) => void; type?: 'button' | 'submit';
  variant?: 'primary' | 'ghost' | 'danger' | 'soft'; disabled?: boolean; className?: string;
}) {
  const base = 'inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition disabled:opacity-50';
  const styles = {
    primary: 'bg-green-700 text-white hover:bg-green-800 shadow-sm',
    soft: 'bg-green-100 text-green-800 hover:bg-green-200',
    ghost: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50',
    danger: 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100',
  }[props.variant ?? 'primary'];
  return (
    <button type={props.type ?? 'button'} onClick={props.onClick} disabled={props.disabled}
      className={`${base} ${styles} ${props.className ?? ''}`}>{props.children}</button>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-green-100 bg-white p-4 shadow-sm ${className ?? ''}`}>{children}</div>;
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 pb-20 shadow-xl sm:rounded-2xl sm:pb-5"
        onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-800">{title}</h3>
          <button onClick={onClose} className="rounded-full p-1 text-slate-500 hover:bg-slate-100" aria-label="Close"><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/**
 * In-app delete confirmation (replaces native window.confirm, which looks
 * poor on phones and cannot be driven by automated browsers). Usage:
 *   const { askDelete, confirmModal } = useConfirmDelete(t);
 *   const remove = (row) => askDelete(t.confirmDelete, async () => { ... }, row.name);
 *   ...render {confirmModal} once in the page JSX.
 */
export function useConfirmDelete(t: Dict): {
  askDelete: (message: string, action: () => unknown, detail?: string) => void;
  confirmModal: ReactNode;
} {
  const [pending, setPending] = useState<{
    message: string; detail?: string; action: () => unknown;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const askDelete = (message: string, action: () => unknown, detail?: string) => {
    setBusy(false);
    setPending({ message, detail, action });
  };
  const close = () => { if (!busy) setPending(null); };
  const confirm = async () => {
    if (!pending || busy) return;
    setBusy(true);
    try { await pending.action(); } catch { /* page handlers surface their own errors */ }
    setBusy(false);
    setPending(null);
  };
  const confirmModal = pending ? (
    <Modal title={t.delete} onClose={close}>
      <p className="text-sm text-slate-700">{pending.message}</p>
      {pending.detail ? (
        <p className="mt-2 break-words rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
          {pending.detail}
        </p>
      ) : null}
      <div className="mt-5 flex gap-2">
        <Btn variant="ghost" className="min-h-11 flex-1" disabled={busy} onClick={close}>
          {t.cancel}
        </Btn>
        <button type="button" disabled={busy} onClick={() => void confirm()}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-50">
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
          {t.delete}
        </button>
      </div>
    </Modal>
  ) : null;
  return { askDelete, confirmModal };
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div><label>{label}</label>{children}</div>;
}

export function Loading({ t }: { t: Dict }) {
  return <div className="flex items-center gap-2 py-10 text-slate-500"><Loader2 className="animate-spin" size={18} />{t.loading}</div>;
}

export function ErrorBox({ message }: { message: string }) {
  return <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{message}</div>;
}

export function Empty({ text }: { text: string }) {
  return <div className="rounded-xl border border-dashed border-slate-300 bg-white/60 px-4 py-8 text-center text-sm text-slate-500">{text}</div>;
}

export function Badge({ children, tone = 'green' }: { children: ReactNode; tone?: 'green' | 'red' | 'amber' | 'slate' }) {
  const styles = {
    green: 'bg-green-100 text-green-800', red: 'bg-red-100 text-red-700',
    amber: 'bg-amber-100 text-amber-800', slate: 'bg-slate-100 text-slate-600',
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${styles}`}>{children}</span>;
}

export function Avatar({ path, name, size = 40 }: { path: string | null; name: string; size?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    photoSignedUrl(path).then((u) => { if (live) setUrl(u); });
    return () => { live = false; };
  }, [path]);
  if (url) return <img src={url} alt={name} style={{ width: size, height: size }} className="shrink-0 rounded-full object-cover" />;
  return (
    <div style={{ width: size, height: size }}
      className="flex shrink-0 items-center justify-center rounded-full bg-green-100 font-bold text-green-800">
      {name.trim() ? name.trim()[0].toUpperCase() : <User size={size / 2} />}
    </div>
  );
}

export function MethodSelect({ t, value, onChange }: { t: Dict; value: Method; onChange: (m: Method) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as Method)}>
      <option value="cash">{t.cash}</option>
      <option value="jazzcash">{t.jazzcash}</option>
      <option value="easypaisa">{t.easypaisa}</option>
      <option value="bank">{t.bank}</option>
      <option value="other">{t.other}</option>
    </select>
  );
}

export function methodLabel(t: Dict, m: Method): string {
  return { cash: t.cash, jazzcash: t.jazzcash, easypaisa: t.easypaisa, bank: t.bank, other: t.other }[m];
}

export type PrintSize = 'thermal' | 'a4';

/** Paper choice for receipt/invoice printing, remembered per device. Default: thermal slip. */
export function usePrintSize(): [PrintSize, (s: PrintSize) => void] {
  const [size, setSizeState] = useState<PrintSize>(() =>
    localStorage.getItem('dh_print_size') === 'a4' ? 'a4' : 'thermal');
  const setSize = (s: PrintSize) => { setSizeState(s); localStorage.setItem('dh_print_size', s); };
  return [size, setSize];
}

/**
 * Print only #receipt-print at the chosen paper size. The thermal slip is laid
 * out at 58mm page width, centered, so it fits both 58mm and 80mm thermal
 * printers without clipping. @page is injected because CSS cannot switch it
 * by class alone.
 */
export function printWithSize(size: PrintSize) {
  document.body.dataset.printSize = size;
  let style = document.getElementById('dh-page-size') as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = 'dh-page-size';
    document.head.appendChild(style);
  }
  style.textContent = size === 'thermal'
    ? '@page { size: 58mm auto; margin: 0; }'
    : '@page { size: A4; margin: 10mm; }';
  // Print a clone attached directly to <body> while #root is display:none in
  // print CSS, so no app chrome and no blank pages from the tall app layout.
  const source = document.getElementById('receipt-print');
  const clone = source?.cloneNode(true) as HTMLElement | undefined;
  if (clone) {
    clone.classList.add('dh-print-clone');
    document.body.appendChild(clone);
  }
  const cleanup = () => {
    delete document.body.dataset.printSize;
    style?.remove();
    clone?.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
}

/**
 * Direct Bluetooth thermal printing for the open #receipt-print slip.
 * Returns the button state/handler plus a status note to show under the
 * buttons. Cancelling the printer picker is a quiet no-op, not an error.
 */
export function useBluetoothPrint(t: Dict): {
  busy: boolean; print: () => void; reset: () => void; note: ReactNode;
} {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'unsupported' | 'failed'>('idle');
  const print = () => {
    if (state === 'busy') return;
    setState('busy');
    printReceiptViaBluetooth()
      .then(() => setState('done'))
      .catch((err: unknown) => {
        if (err instanceof BluetoothPrintError && err.kind === 'cancelled') setState('idle');
        else if (err instanceof BluetoothPrintError && err.kind === 'unsupported') setState('unsupported');
        else setState('failed');
      });
  };
  const noteText = {
    idle: '', busy: t.bluetoothPrinting, done: t.bluetoothDone,
    unsupported: t.bluetoothUnsupported, failed: t.bluetoothFailed,
  }[state];
  const note = noteText ? (
    <p aria-live="polite" className={`no-print mt-2 text-center text-xs ${
      state === 'done' ? 'text-green-700' : state === 'busy' ? 'text-slate-500' : 'text-red-600'}`}>
      {noteText}
    </p>
  ) : null;
  return { busy: state === 'busy', print, reset: () => setState('idle'), note };
}

export function BluetoothPrintButton({ t, busy, onClick, disabled }: {
  t: Dict; busy: boolean; onClick: () => void; disabled?: boolean;
}) {
  return (
    <Btn variant="soft" disabled={busy || disabled} onClick={onClick}>
      {busy ? <Loader2 size={16} className="animate-spin" /> : <Bluetooth size={16} />}
      {t.bluetoothPrint}
    </Btn>
  );
}

export function PrintSizeSelector({ t, size, setSize }: {
  t: Dict; size: PrintSize; setSize: (s: PrintSize) => void;
}) {
  const options: { value: PrintSize; label: string }[] = [
    { value: 'thermal', label: t.thermalSlip },
    { value: 'a4', label: t.a4Paper },
  ];
  return (
    <div className="no-print mt-4 flex items-center justify-center gap-2">
      <span className="text-xs font-semibold text-slate-600">{t.paperSize}</span>
      <div className="flex overflow-hidden rounded-lg border border-slate-300">
        {options.map((o) => (
          <button key={o.value} type="button" onClick={() => setSize(o.value)}
            className={`px-3 py-1.5 text-sm font-semibold ${size === o.value ? 'bg-green-700 text-white' : 'bg-white text-slate-700'}`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ReceiptModal({ t, receipt, onClose }: { t: Dict; receipt: ReceiptData; onClose: () => void }) {
  const [printSize, setPrintSize] = usePrintSize();
  const bluetooth = useBluetoothPrint(t);
  const printedAt = new Date().toLocaleString(
    document.documentElement.lang === 'ur' ? 'ur-PK' : 'en-GB',
    { dateStyle: 'medium', timeStyle: 'short' });
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: receipt.title, text: receipt.shareText }); return; } catch { /* fall through */ }
    }
    const phone = (receipt.phone || '').replace(/[^\d]/g, '');
    const url = phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(receipt.shareText)}`
      : `https://wa.me/?text=${encodeURIComponent(receipt.shareText)}`;
    window.open(url, '_blank');
  };
  return (
    <Modal title={t.receipt} onClose={onClose}>
      <div id="receipt-print" className="mx-auto max-w-sm rounded-xl border border-green-200 bg-white p-5">
        <div className="text-center">
          <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="Daily Hisab logo" className="mx-auto mb-2 h-12 w-12 rounded-xl" />
          <div className="text-xl font-extrabold text-green-800">Daily Hisab</div>
          <div className="text-xs text-slate-500">Your Money. Your Records. One Place.</div>
          <div className="mt-2 font-bold">{receipt.title}</div>
          <div className="text-xs text-slate-500">{printedAt}</div>
        </div>
        <div className="my-4 border-t border-dashed border-slate-300" />
        <dl className="space-y-1.5 text-sm">
          {receipt.lines.map((l, i) => (
            <div key={i} className="flex justify-between gap-4">
              <dt className="text-slate-500">{l.label}</dt><dd className="font-semibold">{l.value}</dd>
            </div>
          ))}
        </dl>
        <div className="my-4 border-t border-dashed border-slate-300" />
        <div className="flex justify-between text-base font-extrabold text-green-800">
          <span>{t.amount}</span><span>{receipt.amount}</span>
        </div>
        <p className="mt-4 text-center text-xs text-slate-500">
          {receipt.footer ?? t.thankYou}<br />Daily Hisab by <b>Muhammad Adeel Ubaid</b>
        </p>
      </div>
      <PrintSizeSelector t={t} size={printSize} setSize={setPrintSize} />
      <div className="no-print mt-3 flex flex-wrap justify-center gap-2">
        <Btn onClick={() => printWithSize(printSize)}><Printer size={16} />{t.print}</Btn>
        <BluetoothPrintButton t={t} busy={bluetooth.busy} onClick={bluetooth.print} />
        <Btn variant="soft" onClick={share}><Share2 size={16} />{t.share}</Btn>
        <Btn variant="ghost" onClick={onClose}>{t.close}</Btn>
      </div>
      {bluetooth.note}
    </Modal>
  );
}
