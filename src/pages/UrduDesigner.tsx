import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, Bold, BringToFront, Copy, Download, Eraser,
  ImagePlus, Pencil, Printer, Redo2, RotateCw, Scissors, SendToBack, Share2, Trash2, Type, Undo2,
} from 'lucide-react';
import type { Ctx } from '../lib/ctx';
import { Btn, Card, Modal } from '../components/ui';

type Align = 'right' | 'center' | 'left';
type BorderStyle = 'none' | 'simple' | 'double' | 'decorative';
type PageSizeKey = 'a4' | 'square' | '16:9' | '9:16' | '4:3';

/** Virtual page coordinates: width is always 1000 units, height by preset. */
const PAGE_SIZES: Record<PageSizeKey, { w: number; h: number }> = {
  a4: { w: 1000, h: 1414 },
  square: { w: 1000, h: 1000 },
  '16:9': { w: 1000, h: 563 },
  '9:16': { w: 1000, h: 1778 },
  '4:3': { w: 1000, h: 750 },
};
const SIZE_ORDER: PageSizeKey[] = ['a4', 'square', '16:9', '9:16', '4:3'];

interface BaseEl {
  id: string; x: number; y: number; w: number; rotation: number; opacity: number;
}
interface TextEl extends BaseEl {
  kind: 'text'; text: string; fontSize: number; color: string;
  bold: boolean; align: Align; stroke: boolean; shadow: boolean;
}
interface ImageEl extends BaseEl { kind: 'image'; src: string; h: number }
type El = TextEl | ImageEl;

interface Doc {
  size: PageSizeKey; bg: string; border: BorderStyle; borderColor: string;
  elements: El[];
}

const STORAGE_KEY = 'dh_urdu_designer_canvas_v2';
const OLD_KEY = 'dh_urdu_designer_draft';
const NASTALIQ = '"Noto Nastaliq Urdu", "Segoe UI", serif';
const LINE_HEIGHT = 2;

const TEXT_COLORS = ['#111827', '#14532d', '#1e3a8a', '#7f1d1d', '#581c87', '#9a3412', '#ffffff'];
const BG_COLORS = ['#ffffff', '#fffbeb', '#f0fdf4', '#eff6ff', '#fdf2f8', '#fefce8', '#14532d', '#111827'];
const BORDER_COLORS = ['#15803d', '#111827', '#b45309', '#1d4ed8', '#be123c', '#7c3aed'];

let uidCounter = 0;
const uid = () => `el${Date.now().toString(36)}${(uidCounter++).toString(36)}`;

const DEFAULT_DOC: Doc = {
  size: 'a4', bg: '#ffffff', border: 'decorative', borderColor: '#15803d', elements: [],
};

/** Editable example pages — the user overwrites them with their own words. */
const TEMPLATES: { key: 'tplNotice' | 'tplPriceList' | 'tplThanks'; title: string; body: string }[] = [
  {
    key: 'tplNotice', title: 'اہم اطلاع',
    body: 'تمام معزز گاہکوں کو اطلاع دی جاتی ہے کہ دکان بروز جمعہ نماز کے وقت بند رہے گی۔\nآپ کے تعاون کا شکریہ۔',
  },
  {
    key: 'tplPriceList', title: 'قیمتوں کی فہرست',
    body: 'چائے کا کپ — ۱۰۰ روپے\nسموسہ — ۵۰ روپے\nپکوڑے (پاؤ) — ۱۵۰ روپے\nکولڈ ڈرنک — ۸۰ روپے',
  },
  {
    key: 'tplThanks', title: 'شکریہ',
    body: 'آپ کی آمد اور اعتماد کا دل سے شکریہ۔\nاللہ تعالیٰ آپ کو ہمیشہ خوش رکھے۔ آمین۔',
  },
];

function textEl(patch: Partial<TextEl>): TextEl {
  return {
    id: uid(), kind: 'text', x: 150, y: 200, w: 700, rotation: 0, opacity: 1,
    text: 'یہاں لکھیں', fontSize: 52, color: '#14532d', bold: false,
    align: 'center', stroke: false, shadow: false, ...patch,
  };
}

function loadDoc(): Doc {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Doc;
      if (parsed && Array.isArray(parsed.elements) && PAGE_SIZES[parsed.size]) {
        return { ...DEFAULT_DOC, ...parsed };
      }
    }
    // Migrate the earlier heading/body designer draft into free elements.
    const old = localStorage.getItem(OLD_KEY);
    if (old) {
      const d = JSON.parse(old) as {
        title?: string; body?: string; bgColor?: string;
        borderStyle?: BorderStyle; borderColor?: string; textColor?: string;
      };
      const elements: El[] = [];
      if (d.title?.trim()) {
        elements.push(textEl({
          text: d.title, x: 100, y: 90, w: 800, fontSize: 84, bold: true,
          color: d.textColor ?? '#14532d',
        }));
      }
      if (d.body?.trim()) {
        elements.push(textEl({
          text: d.body, x: 110, y: d.title?.trim() ? 330 : 140, w: 780,
          fontSize: 52, align: 'right', color: d.textColor ?? '#14532d',
        }));
      }
      if (elements.length) {
        return {
          size: 'a4', bg: d.bgColor ?? '#ffffff',
          border: d.borderStyle ?? 'decorative',
          borderColor: d.borderColor ?? '#15803d', elements,
        };
      }
    }
  } catch { /* start fresh */ }
  return DEFAULT_DOC;
}

/** Wrap text into lines fitting maxWidth at the element's font (canvas measure). */
let measureCtx: CanvasRenderingContext2D | null = null;
function wrapLines(el: TextEl): string[] {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  if (!measureCtx) return el.text.split('\n');
  measureCtx.font = `${el.bold ? 700 : 400} ${el.fontSize}px ${NASTALIQ}`;
  const lines: string[] = [];
  for (const para of el.text.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { lines.push(''); continue; }
    let line = words[0];
    for (const word of words.slice(1)) {
      const candidate = `${line} ${word}`;
      if (measureCtx.measureText(candidate).width <= el.w) line = candidate;
      else { lines.push(line); line = word; }
    }
    lines.push(line);
  }
  return lines;
}
const elHeight = (el: El): number =>
  el.kind === 'image' ? el.h : Math.max(1, wrapLines(el).length) * el.fontSize * LINE_HEIGHT;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Render the page to a high-resolution PNG (1240px wide, aspect preserved). */
async function renderPng(doc: Doc): Promise<Blob> {
  await document.fonts.load('400 40px "Noto Nastaliq Urdu"');
  await document.fonts.load('700 40px "Noto Nastaliq Urdu"');
  await document.fonts.ready;

  const page = PAGE_SIZES[doc.size];
  const S = 1240 / page.w;
  const W = Math.round(page.w * S); const H = Math.round(page.h * S);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.scale(S, S);

  ctx.fillStyle = doc.bg;
  ctx.fillRect(0, 0, page.w, page.h);

  // Border / frame
  ctx.strokeStyle = doc.borderColor;
  const inset = 38;
  if (doc.border !== 'none') {
    ctx.lineWidth = doc.border === 'simple' ? 5 : 3.5;
    ctx.strokeRect(inset, inset, page.w - inset * 2, page.h - inset * 2);
  }
  if (doc.border === 'double' || doc.border === 'decorative') {
    ctx.lineWidth = 1.8;
    ctx.strokeRect(inset + 15, inset + 15, page.w - (inset + 15) * 2, page.h - (inset + 15) * 2);
  }
  if (doc.border === 'decorative') {
    ctx.lineWidth = 6;
    ctx.fillStyle = doc.borderColor;
    const L = 92;
    const corners: [number, number, number, number][] = [
      [inset, inset, 1, 1], [page.w - inset, inset, -1, 1],
      [inset, page.h - inset, 1, -1], [page.w - inset, page.h - inset, -1, -1],
    ];
    for (const [x, y, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x + sx * L, y); ctx.lineTo(x, y); ctx.lineTo(x, y + sy * L);
      ctx.stroke();
      ctx.save();
      ctx.translate(x + sx * 26, y + sy * 26);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-9, -9, 18, 18);
      ctx.restore();
    }
  }

  for (const el of doc.elements) {
    const h = elHeight(el);
    ctx.save();
    ctx.globalAlpha = el.opacity;
    ctx.translate(el.x + el.w / 2, el.y + h / 2);
    ctx.rotate((el.rotation * Math.PI) / 180);
    if (el.kind === 'image') {
      const img = await loadImage(el.src);
      ctx.drawImage(img, -el.w / 2, -h / 2, el.w, h);
    } else {
      ctx.font = `${el.bold ? 700 : 400} ${el.fontSize}px ${NASTALIQ}`;
      ctx.direction = 'rtl';
      ctx.textBaseline = 'middle';
      ctx.textAlign = el.align;
      if (el.shadow) {
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = el.fontSize * 0.14;
        ctx.shadowOffsetY = el.fontSize * 0.07;
      }
      const x = el.align === 'right' ? el.w / 2 : el.align === 'left' ? -el.w / 2 : 0;
      const lineH = el.fontSize * LINE_HEIGHT;
      wrapLines(el).forEach((line, i) => {
        if (!line) return;
        const y = -h / 2 + lineH * (i + 0.5);
        if (el.stroke) {
          ctx.lineWidth = Math.max(1, el.fontSize / 16);
          ctx.strokeStyle = '#ffffff';
          ctx.strokeText(line, x, y);
        }
        ctx.fillStyle = el.color;
        ctx.fillText(line, x, y);
      });
    }
    ctx.restore();
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png failed'))), 'image/png'));
}

function Swatches({ colors, value, onPick }: {
  colors: string[]; value: string; onPick: (c: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {colors.map((c) => (
        <button key={c} type="button" aria-label={c} onClick={() => onPick(c)}
          style={{ backgroundColor: c }}
          className={`h-9 w-9 rounded-full border-2 shadow-sm transition ${
            value === c ? 'scale-110 border-green-700 ring-2 ring-green-200' : 'border-slate-300'}`} />
      ))}
    </div>
  );
}

interface DragState {
  mode: 'move' | 'resize' | 'rotate';
  id: string; startX: number; startY: number;
  orig: El; centerX: number; centerY: number;
  startDist: number; startAngle: number; snapshot: string;
}

export default function UrduDesigner({ ctx }: { ctx: Ctx }) {
  const { t } = ctx;
  const [doc, setDoc] = useState<Doc>(loadDoc);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [past, setPast] = useState<string[]>([]);
  const [future, setFuture] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [scale, setScale] = useState(0.35);

  const wrapRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const burstSnapshot = useRef<string | null>(null);
  const lastTap = useRef<{ id: string; time: number }>({ id: '', time: 0 });
  const docRef = useRef(doc);
  docRef.current = doc;

  const page = PAGE_SIZES[doc.size];
  const selected = doc.elements.find((e) => e.id === selectedId) ?? null;

  // Preview scale follows the phone/container width.
  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const update = () => setScale(node.clientWidth / PAGE_SIZES.a4.w);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  // Draft auto-save (images are compressed on upload; ignore quota errors).
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(doc)); } catch { /* full */ }
  }, [doc]);

  const pushHistory = (snapshot: string) => {
    setPast((p) => [...p.slice(-49), snapshot]);
    setFuture([]);
  };
  /** Apply a change as one undoable step. */
  const commit = (next: Doc) => { pushHistory(JSON.stringify(docRef.current)); setDoc(next); };
  const patchDoc = (patch: Partial<Doc>) => commit({ ...docRef.current, ...patch });
  const patchEl = (id: string, patch: Partial<TextEl> & Partial<ImageEl>) =>
    commit({
      ...docRef.current,
      elements: docRef.current.elements.map((e) => (e.id === id ? { ...e, ...patch } as El : e)),
    });
  /** Live change during a slider drag; history is recorded once at the end. */
  const livePatchEl = (id: string, patch: Partial<TextEl> & Partial<ImageEl>) => {
    if (!burstSnapshot.current) burstSnapshot.current = JSON.stringify(docRef.current);
    setDoc((d) => ({
      ...d,
      elements: d.elements.map((e) => (e.id === id ? { ...e, ...patch } as El : e)),
    }));
  };
  const endBurst = () => {
    if (burstSnapshot.current && burstSnapshot.current !== JSON.stringify(docRef.current)) {
      pushHistory(burstSnapshot.current);
    }
    burstSnapshot.current = null;
  };

  const undo = () => {
    if (!past.length) return;
    const prev = past[past.length - 1];
    setPast(past.slice(0, -1));
    setFuture((f) => [JSON.stringify(docRef.current), ...f]);
    setDoc(JSON.parse(prev) as Doc);
    setSelectedId(null);
  };
  const redo = () => {
    if (!future.length) return;
    const [next, ...rest] = future;
    setFuture(rest);
    setPast((p) => [...p, JSON.stringify(docRef.current)]);
    setDoc(JSON.parse(next) as Doc);
    setSelectedId(null);
  };

  const addText = () => {
    const offset = (doc.elements.length % 5) * 60;
    const el = textEl({ y: Math.min(page.h - 260, 220 + offset) });
    commit({ ...doc, elements: [...doc.elements, el] });
    setSelectedId(el.id);
    setEditingId(el.id);
    setEditText(el.text);
  };

  const addImage = async (file: File) => {
    try {
      const url = URL.createObjectURL(file);
      const img = await loadImage(url);
      URL.revokeObjectURL(url);
      // Cap size + JPEG-compress so localStorage draft stays small.
      const maxDim = 1200;
      const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * ratio);
      c.height = Math.round(img.naturalHeight * ratio);
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
      const src = c.toDataURL('image/jpeg', 0.85);
      const w = 520;
      const el: ImageEl = {
        id: uid(), kind: 'image', src, w,
        h: Math.round((w * img.naturalHeight) / img.naturalWidth),
        x: (page.w - w) / 2, y: Math.max(60, page.h / 2 - 220),
        rotation: 0, opacity: 1,
      };
      commit({ ...docRef.current, elements: [...docRef.current.elements, el] });
      setSelectedId(el.id);
    } catch { setFailed(true); }
  };

  const applyTemplate = (tpl: (typeof TEMPLATES)[number]) => {
    const elements: El[] = [
      textEl({ text: tpl.title, x: 100, y: 110, w: 800, fontSize: 88, bold: true }),
      textEl({ text: tpl.body, x: 110, y: 380, w: 780, fontSize: 54, align: 'right' }),
    ];
    commit({ ...doc, size: 'a4', elements });
    setSelectedId(null);
  };

  const duplicate = (el: El) => {
    const copy = { ...el, id: uid(), x: el.x + 40, y: el.y + 40 } as El;
    commit({ ...doc, elements: [...doc.elements, copy] });
    setSelectedId(copy.id);
  };
  /** Split one big text box into one element per visible line, stacked in
   *  place with the same settings, so a single line/word can be moved and
   *  enlarged on its own. Uses the wrapped lines the user actually sees. */
  const splitLines = (el: TextEl) => {
    const lines = wrapLines(el).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) return;
    const pieces: El[] = lines.map((line, i) => ({
      ...el, id: uid(), text: line, rotation: 0,
      y: el.y + i * el.fontSize * LINE_HEIGHT,
    }));
    const idx = doc.elements.findIndex((e) => e.id === el.id);
    const elements = [...doc.elements];
    elements.splice(idx, 1, ...pieces);
    commit({ ...doc, elements });
    setSelectedId(pieces[0].id);
  };
  const removeEl = (id: string) => {
    commit({ ...doc, elements: doc.elements.filter((e) => e.id !== id) });
    setSelectedId(null);
  };
  const reorder = (id: string, dir: 1 | -1) => {
    const idx = doc.elements.findIndex((e) => e.id === id);
    const swap = idx + dir;
    if (idx < 0 || swap < 0 || swap >= doc.elements.length) return;
    const elements = [...doc.elements];
    [elements[idx], elements[swap]] = [elements[swap], elements[idx]];
    commit({ ...doc, elements });
  };

  // ---- Direct manipulation (touch + mouse via pointer events) ----
  const toVirtual = (e: RPointerEvent) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale };
  };

  const startDrag = (e: RPointerEvent, el: El, mode: DragState['mode']) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setSelectedId(el.id);
    const p = toVirtual(e);
    const centerX = el.x + el.w / 2;
    const centerY = el.y + elHeight(el) / 2;
    dragRef.current = {
      mode, id: el.id, startX: p.x, startY: p.y, orig: { ...el },
      centerX, centerY,
      startDist: Math.max(1, Math.hypot(p.x - centerX, p.y - centerY)),
      startAngle: Math.atan2(p.y - centerY, p.x - centerX),
      snapshot: JSON.stringify(docRef.current),
    };
  };

  const onDragMove = (e: RPointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const p = toVirtual(e);
    const dx = p.x - drag.startX; const dy = p.y - drag.startY;
    const orig = drag.orig;
    let patch: Partial<TextEl> & Partial<ImageEl> = {};
    if (drag.mode === 'move') {
      patch = {
        x: Math.min(page.w - 60, Math.max(-orig.w + 60, orig.x + dx)),
        y: Math.min(page.h - 40, Math.max(-40, orig.y + dy)),
      };
    } else if (drag.mode === 'resize') {
      const dist = Math.hypot(p.x - drag.centerX, p.y - drag.centerY);
      const f = Math.min(4, Math.max(0.2, dist / drag.startDist));
      if (orig.kind === 'text') {
        const w = Math.min(1400, Math.max(140, orig.w * f));
        patch = { w, fontSize: Math.min(220, Math.max(16, orig.fontSize * (w / orig.w))) };
      } else {
        const w = Math.min(1400, Math.max(80, orig.w * f));
        patch = { w, h: orig.h * (w / orig.w) };
      }
    } else {
      const angle = Math.atan2(p.y - drag.centerY, p.x - drag.centerX);
      let rotation = orig.rotation + ((angle - drag.startAngle) * 180) / Math.PI;
      rotation = ((rotation + 540) % 360) - 180;
      if (Math.abs(rotation) < 4) rotation = 0;
      patch = { rotation: Math.round(rotation) };
    }
    setDoc((d) => ({
      ...d,
      elements: d.elements.map((el) => (el.id === drag.id ? { ...el, ...patch } as El : el)),
    }));
  };

  const endDrag = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    const changed = drag.snapshot !== JSON.stringify(docRef.current);
    if (changed) pushHistory(drag.snapshot);
    // Double-tap a text box (touch has no dblclick) opens the editor.
    if (drag.mode === 'move' && !changed && drag.orig.kind === 'text') {
      const now = Date.now();
      if (lastTap.current.id === drag.id && now - lastTap.current.time < 400) {
        setEditingId(drag.id);
        setEditText(drag.orig.text);
        lastTap.current = { id: '', time: 0 };
      } else {
        lastTap.current = { id: drag.id, time: now };
      }
    }
  };

  // ---- Export ----
  const downloadBlob = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'urdu-designer.png'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  const download = async () => {
    if (busy) return;
    setBusy(true); setFailed(false);
    try { downloadBlob(await renderPng(doc)); }
    catch { setFailed(true); } finally { setBusy(false); }
  };
  const share = async () => {
    if (busy) return;
    setBusy(true); setFailed(false);
    try {
      const blob = await renderPng(doc);
      const file = new File([blob], 'urdu-designer.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: t.urduDesigner });
      } else downloadBlob(blob);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) setFailed(true);
    } finally { setBusy(false); }
  };
  const print = async () => {
    if (busy) return;
    setBusy(true); setFailed(false);
    try {
      const blob = await renderPng(doc);
      const url = URL.createObjectURL(blob);
      document.body.dataset.printSize = 'designer';
      let style = document.getElementById('dh-page-size') as HTMLStyleElement | null;
      if (!style) {
        style = document.createElement('style');
        style.id = 'dh-page-size';
        document.head.appendChild(style);
      }
      style.textContent = `@page { size: A4 ${page.w > page.h ? 'landscape' : 'portrait'}; margin: 10mm; }`;
      const clone = document.createElement('div');
      clone.className = 'dh-designer-clone';
      const img = document.createElement('img');
      img.src = url;
      img.style.width = '100%';
      clone.appendChild(img);
      document.body.appendChild(clone);
      const cleanup = () => {
        delete document.body.dataset.printSize;
        style?.remove();
        clone.remove();
        URL.revokeObjectURL(url);
        window.removeEventListener('afterprint', cleanup);
      };
      window.addEventListener('afterprint', cleanup);
      await loadImage(url).catch(() => undefined);
      window.print();
      setTimeout(cleanup, 60000);
    } catch { setFailed(true); } finally { setBusy(false); }
  };

  const borderCss: Record<BorderStyle, string> = {
    none: 'none',
    simple: `${Math.max(2, 5 * scale)}px solid ${doc.borderColor}`,
    double: `${Math.max(3, 7 * scale)}px double ${doc.borderColor}`,
    decorative: `${Math.max(2, 3.5 * scale)}px solid ${doc.borderColor}`,
  };
  const sizeLabel = (key: PageSizeKey) =>
    key === 'a4' ? t.sizeA4 : key === 'square' ? t.sizeSquare : key;
  const toolBtn = 'flex flex-col items-center gap-0.5 rounded-lg bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 shadow-sm active:bg-green-50 disabled:opacity-40';

  return (
    <div className="mx-auto max-w-3xl space-y-3 pb-24">
      {/* Top actions: sticky under the app header so Add text is always
          reachable without scrolling back past the canvas. */}
      <div className="sticky top-[60px] z-30 flex flex-wrap items-center gap-2 rounded-2xl bg-green-50/95 p-2 shadow-sm backdrop-blur lg:top-4">
        <Btn onClick={addText}><Type size={16} />{t.addText}</Btn>
        <Btn variant="soft" onClick={() => fileRef.current?.click()}>
          <ImagePlus size={16} />{t.galleryPic}
        </Btn>
        <input ref={fileRef} type="file" accept="image/*" className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void addImage(f);
            e.target.value = '';
          }} />
        <span className="flex-1" />
        <button type="button" className={toolBtn} disabled={!past.length} onClick={undo}
          aria-label={t.undo}><Undo2 size={17} />{t.undo}</button>
        <button type="button" className={toolBtn} disabled={!future.length} onClick={redo}
          aria-label={t.redo}><Redo2 size={17} />{t.redo}</button>
      </div>

      {/* Canvas */}
      <div ref={wrapRef} dir="ltr"
        className="relative mx-auto w-full max-w-[560px] select-none overflow-hidden shadow-md"
        style={{
          height: page.h * scale, backgroundColor: doc.bg,
          border: borderCss[doc.border], boxSizing: 'border-box',
        }}
        onPointerDown={() => setSelectedId(null)}
        onPointerMove={onDragMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}>
        {doc.border === 'decorative' && (
          <>
            <div className="pointer-events-none absolute"
              style={{
                inset: 53 * scale, border: `${Math.max(1, 1.8 * scale)}px solid ${doc.borderColor}`,
              }} />
            {(['top-0 left-0 border-t-4 border-l-4', 'top-0 right-0 border-t-4 border-r-4',
              'bottom-0 left-0 border-b-4 border-l-4', 'bottom-0 right-0 border-b-4 border-r-4'] as const)
              .map((pos) => (
                <span key={pos} className={`pointer-events-none absolute ${pos}`}
                  style={{
                    width: 92 * scale, height: 92 * scale,
                    margin: 38 * scale, borderColor: doc.borderColor,
                  }} />
              ))}
          </>
        )}

        {doc.elements.length === 0 && (
          <div dir="rtl" className="pointer-events-none absolute inset-0 flex items-center justify-center p-8 text-center text-slate-400"
            style={{ fontFamily: NASTALIQ, fontSize: 20, lineHeight: 2.2 }}>
            {t.designerEmptyHint}
          </div>
        )}

        {doc.elements.map((el) => {
          const isSel = el.id === selectedId;
          const h = elHeight(el);
          return (
            <div key={el.id}
              className="absolute cursor-move"
              style={{
                left: el.x * scale, top: el.y * scale, width: el.w * scale,
                height: h * scale, opacity: el.opacity,
                transform: `rotate(${el.rotation}deg)`,
                outline: isSel ? '2px dashed #15803d' : 'none',
                outlineOffset: 4, touchAction: 'none',
              }}
              onPointerDown={(e) => startDrag(e, el, 'move')}
              onDoubleClick={() => {
                if (el.kind === 'text') { setEditingId(el.id); setEditText(el.text); }
              }}>
              {el.kind === 'image' ? (
                <img src={el.src} alt="" draggable={false}
                  className="pointer-events-none h-full w-full object-fill" />
              ) : (
                <div dir="rtl" className="pointer-events-none whitespace-pre-wrap break-words"
                  style={{
                    fontFamily: NASTALIQ, fontSize: el.fontSize * scale,
                    lineHeight: LINE_HEIGHT, textAlign: el.align,
                    fontWeight: el.bold ? 700 : 400, color: el.color,
                    textShadow: el.shadow
                      ? `${el.fontSize * scale * 0.03}px ${el.fontSize * scale * 0.07}px ${el.fontSize * scale * 0.14}px rgba(0,0,0,0.45)`
                      : undefined,
                    WebkitTextStroke: el.stroke
                      ? `${Math.max(0.6, (el.fontSize * scale) / 16)}px #ffffff` : undefined,
                  }}>
                  {el.text}
                </div>
              )}
              {isSel && (
                <>
                  <button type="button" aria-label={t.stroke}
                    className="absolute -top-10 left-1/2 flex h-8 w-8 -translate-x-1/2 items-center justify-center rounded-full bg-green-700 text-white shadow"
                    style={{ touchAction: 'none' }}
                    onPointerDown={(e) => startDrag(e, el, 'rotate')}>
                    <RotateCw size={15} />
                  </button>
                  <button type="button" aria-label={t.fontSize}
                    className="absolute -bottom-4 -right-4 h-9 w-9 rounded-full border-2 border-green-700 bg-white shadow"
                    style={{ touchAction: 'none' }}
                    onPointerDown={(e) => startDrag(e, el, 'resize')} />
                </>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-center text-xs text-slate-500">{t.designerTapHint}</p>

      {/* Selected element toolbar */}
      {selected && (
        <Card className="sticky bottom-16 z-30 !p-3 shadow-xl">
          <div className="flex flex-wrap gap-1.5">
            {selected.kind === 'text' && (
              <>
                <button type="button" className={toolBtn}
                  onClick={() => { setEditingId(selected.id); setEditText(selected.text); }}>
                  <Pencil size={17} />{t.editText}
                </button>
                {wrapLines(selected).filter((l) => l.trim()).length > 1 && (
                  <button type="button" className={`${toolBtn} !bg-green-700 !text-white`}
                    onClick={() => splitLines(selected)}>
                    <Scissors size={17} />{t.splitLines}
                  </button>
                )}
                <button type="button" aria-label={t.bold}
                  className={`${toolBtn} ${selected.bold ? '!bg-green-700 !text-white' : ''}`}
                  onClick={() => patchEl(selected.id, { bold: !selected.bold })}>
                  <Bold size={17} />{t.bold}
                </button>
                {([['right', AlignRight, t.alignRight], ['center', AlignCenter, t.alignCenter],
                  ['left', AlignLeft, t.alignLeft]] as const).map(([value, Icon, label]) => (
                  <button key={value} type="button" aria-label={label}
                    className={`${toolBtn} ${selected.align === value ? '!bg-green-700 !text-white' : ''}`}
                    onClick={() => patchEl(selected.id, { align: value })}>
                    <Icon size={17} />{label}
                  </button>
                ))}
                <button type="button" aria-label={t.stroke}
                  className={`${toolBtn} ${selected.stroke ? '!bg-green-700 !text-white' : ''}`}
                  onClick={() => patchEl(selected.id, { stroke: !selected.stroke })}>
                  <Type size={17} />{t.stroke}
                </button>
                <button type="button" aria-label={t.shadow}
                  className={`${toolBtn} ${selected.shadow ? '!bg-green-700 !text-white' : ''}`}
                  onClick={() => patchEl(selected.id, { shadow: !selected.shadow })}>
                  <Type size={17} className="opacity-50" />{t.shadow}
                </button>
              </>
            )}
            <button type="button" className={toolBtn} onClick={() => duplicate(selected)}>
              <Copy size={17} />{t.duplicate}
            </button>
            <button type="button" className={toolBtn} onClick={() => reorder(selected.id, 1)}>
              <BringToFront size={17} />{t.bringForward}
            </button>
            <button type="button" className={toolBtn} onClick={() => reorder(selected.id, -1)}>
              <SendToBack size={17} />{t.sendBackward}
            </button>
            <button type="button" className={`${toolBtn} !text-red-600`}
              onClick={() => removeEl(selected.id)}>
              <Trash2 size={17} />{t.delete}
            </button>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {selected.kind === 'text' && (
              <div>
                <label className="!text-sm !text-green-900">{t.fontSize} ({Math.round(selected.fontSize)})</label>
                <input type="range" min={20} max={220} step={1} value={selected.fontSize}
                  className="h-8 w-full !p-0 accent-green-700"
                  onChange={(e) => livePatchEl(selected.id, { fontSize: Number(e.target.value) })}
                  onPointerUp={endBurst} onBlur={endBurst} />
              </div>
            )}
            <div>
              <label>{t.opacity} ({Math.round(selected.opacity * 100)}%)</label>
              <input type="range" min={10} max={100} step={1} value={selected.opacity * 100}
                className="!p-0 accent-green-700"
                onChange={(e) => livePatchEl(selected.id, { opacity: Number(e.target.value) / 100 })}
                onPointerUp={endBurst} onBlur={endBurst} />
            </div>
            {selected.kind === 'text' && (
              <div>
                <label>{t.textColour}</label>
                <Swatches colors={TEXT_COLORS} value={selected.color}
                  onPick={(c) => patchEl(selected.id, { color: c })} />
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Page settings */}
      <Card className="!p-3">
        <div className="space-y-3">
          <div>
            <label>{t.pageSize}</label>
            <div className="flex flex-wrap gap-1.5" dir="ltr">
              {SIZE_ORDER.map((key) => (
                <button key={key} type="button"
                  className={`rounded-lg px-3 py-2 text-sm font-semibold shadow-sm ${
                    doc.size === key ? 'bg-green-700 text-white' : 'bg-white text-slate-700'}`}
                  onClick={() => patchDoc({ size: key })}>
                  {sizeLabel(key)}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label>{t.pageColour}</label>
              <Swatches colors={BG_COLORS} value={doc.bg} onPick={(c) => patchDoc({ bg: c })} />
            </div>
            <div>
              <label>{t.borderColour}</label>
              <Swatches colors={BORDER_COLORS} value={doc.borderColor}
                onPick={(c) => patchDoc({ borderColor: c })} />
            </div>
            <div>
              <label>{t.borderStyle}</label>
              <select value={doc.border}
                onChange={(e) => patchDoc({ border: e.target.value as BorderStyle })}>
                <option value="none">{t.borderNone}</option>
                <option value="simple">{t.borderSimple}</option>
                <option value="double">{t.borderDouble}</option>
                <option value="decorative">{t.borderDecorative}</option>
              </select>
            </div>
          </div>
          <div>
            <label>{t.designerTemplates}</label>
            <div className="flex flex-wrap gap-2">
              {TEMPLATES.map((tpl) => (
                <Btn key={tpl.key} variant="soft" onClick={() => applyTemplate(tpl)}>
                  {t[tpl.key]}
                </Btn>
              ))}
              <Btn variant="ghost" disabled={!doc.elements.length}
                onClick={() => { patchDoc({ elements: [] }); setSelectedId(null); }}>
                <Eraser size={16} />{t.newPage}
              </Btn>
            </div>
            <p className="mt-1 text-xs text-slate-500">{t.designerTemplateHint}</p>
          </div>
        </div>
      </Card>

      {/* Export */}
      <div className="flex flex-wrap justify-center gap-2 pb-2">
        <Btn disabled={!doc.elements.length || busy} onClick={download}>
          <Download size={16} />{t.downloadImage}
        </Btn>
        <Btn variant="soft" disabled={!doc.elements.length || busy} onClick={share}>
          <Share2 size={16} />{t.share}
        </Btn>
        <Btn variant="soft" disabled={!doc.elements.length || busy} onClick={print}>
          <Printer size={16} />{t.print} A4
        </Btn>
      </div>
      {failed && <p className="text-center text-xs text-red-600">{t.error}</p>}

      {/* Text editor sheet */}
      {editingId && (
        <Modal title={t.editText} onClose={() => setEditingId(null)}>
          <textarea dir="rtl" rows={6} autoFocus value={editText}
            placeholder="یہاں اردو میں لکھیں…"
            style={{ fontFamily: NASTALIQ, fontSize: 20, lineHeight: 2.2 }}
            onChange={(e) => setEditText(e.target.value)} />
          <div className="mt-3 flex gap-2">
            <Btn onClick={() => {
              patchEl(editingId, { text: editText });
              setEditingId(null);
            }}>{t.done}</Btn>
            <Btn variant="ghost" onClick={() => setEditingId(null)}>{t.cancel}</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
