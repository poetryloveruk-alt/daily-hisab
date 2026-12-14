import {
  useEffect, useRef, useState, type CSSProperties,
  type PointerEvent as RPointerEvent,
} from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, Bold, BringToFront, Circle, Copy, Download, Eraser,
  Columns2, Columns3, ImagePlus, Maximize, Minus, Minimize, MoreHorizontal, Move, Palette,
  Pencil, Plus, Printer, Redo2, RotateCw, Scissors, SendToBack, Shapes, Share2, SlidersHorizontal,
  Smile, Square, Star, Table2, Trash2, Type, Undo2, Wand2, X, ZoomIn, ZoomOut,
} from 'lucide-react';
import type { Ctx } from '../lib/ctx';
import { Btn, Card, Modal } from '../components/ui';

type Align = 'right' | 'center' | 'left';
type BorderStyle = 'none' | 'simple' | 'double' | 'decorative';
type PageSizeKey = 'a4' | 'a5' | 'letter' | 'square' | '16:9' | '9:16' | '4:3';
type PaperStyle = 'plain' | 'lined' | 'grid' | 'newspaper';
type FontKey = 'nastaliq' | 'gulzar' | 'amiri' | 'scheherazade' | 'naskh';
type ShapeKind = 'rect' | 'rounded' | 'circle' | 'line' | 'star';

/** Per-element Urdu/Arabic fonts (loaded in index.html). Nastaliq styles
 *  (Nastaliq, Gulzar) need a taller line box than Naskh styles. */
const FONTS: Record<FontKey, { family: string; lineHeight: number }> = {
  nastaliq: { family: '"Noto Nastaliq Urdu", "Segoe UI", serif', lineHeight: 2 },
  gulzar: { family: '"Gulzar", "Noto Nastaliq Urdu", serif', lineHeight: 2 },
  amiri: { family: '"Amiri", "Noto Naskh Arabic", serif', lineHeight: 1.7 },
  scheherazade: { family: '"Scheherazade New", "Noto Naskh Arabic", serif', lineHeight: 1.7 },
  naskh: { family: '"Noto Naskh Arabic", "Segoe UI", serif', lineHeight: 1.7 },
};
const FONT_ORDER: FontKey[] = ['nastaliq', 'gulzar', 'amiri', 'scheherazade', 'naskh'];
const fontOf = (el: TextEl) => FONTS[el.font ?? 'nastaliq'] ?? FONTS.nastaliq;
const SHAPE_ORDER: ShapeKind[] = ['rect', 'rounded', 'circle', 'line', 'star'];
const STICKERS = ['⭐', '❤️', '🌙', '☪️', '🕌', '🌹', '✅', '📞', '📍', '🎉', '✨', '🤲', '📌', '💐'];
/** doc.bg value for a transparent page (checkerboard preview, alpha PNG). */
const TRANSPARENT = 'transparent';
const CHECKERBOARD = {
  backgroundColor: '#ffffff',
  backgroundImage:
    'conic-gradient(#d1d5db 25%, #ffffff 0 50%, #d1d5db 0 75%, #ffffff 0)',
  backgroundSize: '24px 24px',
} as const;

/** Virtual page coordinates: width is always 1000 units, height by preset. */
const PAGE_SIZES: Record<PageSizeKey, { w: number; h: number }> = {
  a4: { w: 1000, h: 1414 },
  a5: { w: 1000, h: 1414 },
  letter: { w: 1000, h: 1294 },
  square: { w: 1000, h: 1000 },
  '16:9': { w: 1000, h: 563 },
  '9:16': { w: 1000, h: 1778 },
  '4:3': { w: 1000, h: 750 },
};
const SIZE_ORDER: PageSizeKey[] = ['a4', 'a5', 'letter', 'square', '16:9', '9:16', '4:3'];
const PAPER_STYLES: PaperStyle[] = ['plain', 'lined', 'grid', 'newspaper'];

interface BaseEl {
  id: string; x: number; y: number; w: number; rotation: number; opacity: number;
}
interface TextEl extends BaseEl {
  kind: 'text'; text: string; fontSize: number; color: string;
  bold: boolean; align: Align; stroke: boolean; shadow: boolean;
  /** Optional so drafts saved before font choices still load (Nastaliq). */
  font?: FontKey;
  /** Multiplier on the font's line height (user spacing control). */
  lineSpacing?: number;
}
interface ImageEl extends BaseEl { kind: 'image'; src: string; h: number }
interface ShapeEl extends BaseEl { kind: 'shape'; shape: ShapeKind; h: number; fill: string }
interface StickerEl extends BaseEl { kind: 'sticker'; sticker: string; h: number }
interface TableEl extends BaseEl {
  kind: 'table'; h: number; rows: number; cols: number;
  /** Row-major cell text; column 0 is the rightmost (RTL reading order). */
  cells: string[]; fontSize: number; color: string;
}
type El = TextEl | ImageEl | ShapeEl | StickerEl | TableEl;
type ElPatch = Partial<Omit<TextEl, 'kind'>> & Partial<Omit<ImageEl, 'kind'>>
  & Partial<Omit<ShapeEl, 'kind'>> & Partial<Omit<StickerEl, 'kind'>>
  & Partial<Omit<TableEl, 'kind'>>;

interface Doc {
  size: PageSizeKey; bg: string; border: BorderStyle; borderColor: string;
  /** Optional so older drafts load as plain paper. */
  paperStyle?: PaperStyle;
  elements: El[];
}

const STORAGE_KEY = 'dh_urdu_designer_canvas_v2';
const OLD_KEY = 'dh_urdu_designer_draft';
const NASTALIQ = FONTS.nastaliq.family;
const LINE_HEIGHT = FONTS.nastaliq.lineHeight;

const TEXT_COLORS = ['#111827', '#14532d', '#1e3a8a', '#7f1d1d', '#581c87', '#9a3412', '#ffffff'];
const SHAPE_COLORS = [
  '#15803d', '#1d4ed8', '#be123c', '#b45309', '#7c3aed',
  '#0f766e', '#db2777', '#111827', '#f59e0b', '#ffffff',
];
const BG_COLORS = ['#ffffff', '#fffbeb', '#f0fdf4', '#eff6ff', '#fdf2f8', '#fefce8', '#14532d', '#111827'];
const BORDER_COLORS = ['#15803d', '#111827', '#b45309', '#1d4ed8', '#be123c', '#7c3aed'];

let uidCounter = 0;
const uid = () => `el${Date.now().toString(36)}${(uidCounter++).toString(36)}`;

const DEFAULT_DOC: Doc = {
  size: 'a4', bg: '#ffffff', border: 'decorative', borderColor: '#15803d',
  paperStyle: 'plain', elements: [],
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
    align: 'center', stroke: false, shadow: false, font: 'nastaliq', ...patch,
  };
}

/** Repair/complete elements from older drafts (no font, no new kinds) and
 *  drop anything unrecognised instead of crashing the canvas. */
function normalizeEl(raw: El): El | null {
  if (!raw || typeof raw !== 'object' || !raw.id) return null;
  const base: BaseEl = {
    id: raw.id, x: raw.x || 0, y: raw.y || 0, w: raw.w || 300,
    rotation: raw.rotation || 0, opacity: raw.opacity ?? 1,
  };
  switch (raw.kind) {
    case 'text':
      return {
        ...textEl({}), ...base, kind: 'text', text: raw.text ?? '',
        fontSize: raw.fontSize || 52, color: raw.color || '#14532d',
        bold: !!raw.bold, align: raw.align ?? 'center',
        stroke: !!raw.stroke, shadow: !!raw.shadow,
        font: raw.font && FONTS[raw.font] ? raw.font : 'nastaliq',
        lineSpacing: Math.min(1.8, Math.max(0.6, raw.lineSpacing ?? 1)),
      };
    case 'image':
      return raw.src ? { ...base, kind: 'image', src: raw.src, h: raw.h || raw.w } : null;
    case 'shape':
      return {
        ...base, kind: 'shape', h: raw.h || 200,
        shape: SHAPE_ORDER.includes(raw.shape) ? raw.shape : 'rect',
        fill: raw.fill || '#15803d',
      };
    case 'sticker':
      return raw.sticker
        ? { ...base, kind: 'sticker', sticker: raw.sticker, h: raw.h || raw.w } : null;
    case 'table': {
      const rows = Math.min(12, Math.max(1, raw.rows || 3));
      const cols = Math.min(8, Math.max(1, raw.cols || 3));
      const cells = Array.from({ length: rows * cols }, (_, i) => raw.cells?.[i] ?? '');
      return {
        ...base, kind: 'table', h: raw.h || 360, rows, cols, cells,
        fontSize: raw.fontSize || 40, color: raw.color || '#14532d',
      };
    }
    default:
      return null;
  }
}

function loadDoc(): Doc {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Doc;
      if (parsed && Array.isArray(parsed.elements) && PAGE_SIZES[parsed.size]) {
        return {
          ...DEFAULT_DOC, ...parsed,
          paperStyle: PAPER_STYLES.includes(parsed.paperStyle as PaperStyle)
            ? parsed.paperStyle : 'plain',
          elements: parsed.elements
            .map(normalizeEl).filter((e): e is El => e !== null),
        };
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

/** Wrap text into lines fitting maxWidth at the given font (canvas measure).
 *  Shared by preview height, table cells and PNG export so they agree. */
let measureCtx: CanvasRenderingContext2D | null = null;
function wrapText(text: string, fontCss: string, maxWidth: number): string[] {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  if (!measureCtx) return text.split('\n');
  measureCtx.font = fontCss;
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { lines.push(''); continue; }
    let line = words[0];
    for (const word of words.slice(1)) {
      const candidate = `${line} ${word}`;
      if (measureCtx.measureText(candidate).width <= maxWidth) line = candidate;
      else { lines.push(line); line = word; }
    }
    lines.push(line);
  }
  return lines;
}
const wrapLines = (el: TextEl): string[] =>
  wrapText(el.text, `${el.bold ? 700 : 400} ${el.fontSize}px ${fontOf(el).family}`, el.w);
const lineHeightOf = (el: TextEl): number =>
  fontOf(el).lineHeight * (el.lineSpacing ?? 1);
const elHeight = (el: El): number =>
  el.kind === 'text'
    ? Math.max(1, wrapLines(el).length) * el.fontSize * lineHeightOf(el)
    : el.h;
const overflowsPage = (el: El, page: { w: number; h: number }): boolean =>
  el.rotation === 0
  && (el.y + elHeight(el) > page.h + 4 || el.y < -4 || el.x < -4 || el.x + el.w > page.w + 4);

/** Shrink/widen a long text box so the whole text fits inside the page.
 *  Returns the patch to apply (position, width, font size). */
function autoFitPatch(el: TextEl, page: { w: number; h: number }): Partial<TextEl> {
  const margin = 60;
  const w = Math.min(page.w - margin * 2, Math.max(el.w, page.w - margin * 2));
  const x = (page.w - w) / 2;
  let y = Math.min(Math.max(el.y, margin), Math.max(margin, page.h - 240));
  let fontSize = el.fontSize;
  const fits = (fs: number, yy: number) =>
    yy + elHeight({ ...el, w, x, y: yy, fontSize: fs }) <= page.h - margin;
  while (!fits(fontSize, y) && fontSize > 14) fontSize = Math.max(14, fontSize * 0.92);
  if (!fits(fontSize, y)) y = margin;
  while (!fits(fontSize, y) && fontSize > 12) fontSize = Math.max(12, fontSize * 0.92);
  return { x, y, w, fontSize: Math.round(fontSize * 10) / 10 };
}

/** Paper style background (ruled/grid/newspaper) as CSS for the preview;
 *  renderPng draws the same lines so export matches. */
function paperStyleCss(style: PaperStyle, scale: number): CSSProperties {
  const gap = Math.max(10, 64 * scale);
  const line = 'rgba(100,116,139,0.35)';
  if (style === 'lined') {
    return { backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${gap - 1}px, ${line} ${gap - 1}px, ${line} ${gap}px)` };
  }
  if (style === 'grid') {
    return { backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${gap - 1}px, ${line} ${gap - 1}px, ${line} ${gap}px), repeating-linear-gradient(to right, transparent 0, transparent ${gap - 1}px, ${line} ${gap - 1}px, ${line} ${gap}px)` };
  }
  if (style === 'newspaper') {
    const col = Math.max(24, (1000 / 3) * scale);
    return { backgroundImage: `repeating-linear-gradient(to right, transparent 0, transparent ${col - 1}px, rgba(100,116,139,0.45) ${col - 1}px, rgba(100,116,139,0.45) ${col}px), repeating-linear-gradient(to bottom, transparent 0, transparent ${gap - 1}px, rgba(100,116,139,0.18) ${gap - 1}px, rgba(100,116,139,0.18) ${gap}px)` };
  }
  return {};
}

/** 5-point star polygon points in a w×h box — same points in the SVG
 *  preview and the canvas export. */
function starPoints(w: number, h: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.5 : 0.21;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push([w / 2 + Math.cos(a) * r * w, h / 2 + Math.sin(a) * r * h]);
  }
  return pts;
}
const roundedRadius = (w: number, h: number) => Math.min(w, h) * 0.18;

/** Rounded-rect path with a manual fallback for older browsers. */
function pathRoundRect(
  ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  if (typeof ctx.roundRect === 'function') { ctx.roundRect(x, y, w, h, rad); return; }
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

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
  // Await every font actually used on the page (tables are Nastaliq), so
  // the export never falls back to a different face than the preview.
  const used = new Set<FontKey>(['nastaliq']);
  for (const el of doc.elements) if (el.kind === 'text') used.add(el.font ?? 'nastaliq');
  await Promise.allSettled([...used].flatMap((key) => [
    document.fonts.load(`400 40px ${FONTS[key].family}`, 'اردو'),
    document.fonts.load(`700 40px ${FONTS[key].family}`, 'اردو'),
  ]));
  await document.fonts.ready;

  const page = PAGE_SIZES[doc.size];
  const S = 1240 / page.w;
  const W = Math.round(page.w * S); const H = Math.round(page.h * S);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.scale(S, S);

  if (doc.bg !== TRANSPARENT) {
    ctx.fillStyle = doc.bg;
    ctx.fillRect(0, 0, page.w, page.h);
  }
  // Paper style lines (same spacing as the preview).
  const paper = doc.paperStyle ?? 'plain';
  if (paper !== 'plain') {
    ctx.strokeStyle = 'rgba(100,116,139,0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (paper === 'lined' || paper === 'grid' || paper === 'newspaper') {
      for (let y = 64; y < page.h; y += 64) { ctx.moveTo(0, y); ctx.lineTo(page.w, y); }
    }
    if (paper === 'grid') {
      for (let x = 64; x < page.w; x += 64) { ctx.moveTo(x, 0); ctx.lineTo(x, page.h); }
    }
    if (paper === 'newspaper') {
      for (let x = page.w / 3; x < page.w; x += page.w / 3) {
        ctx.moveTo(x, 0); ctx.lineTo(x, page.h);
      }
    }
    ctx.stroke();
  }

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
    } else if (el.kind === 'shape') {
      ctx.fillStyle = el.fill;
      const x = -el.w / 2; const y = -h / 2;
      ctx.beginPath();
      if (el.shape === 'rect') ctx.rect(x, y, el.w, h);
      else if (el.shape === 'rounded') pathRoundRect(ctx, x, y, el.w, h, roundedRadius(el.w, h));
      else if (el.shape === 'circle') ctx.ellipse(0, 0, el.w / 2, h / 2, 0, 0, Math.PI * 2);
      else if (el.shape === 'line') pathRoundRect(ctx, x, y, el.w, h, h / 2);
      else {
        starPoints(el.w, h).forEach(([px, py], i) => {
          if (i === 0) ctx.moveTo(x + px, y + py); else ctx.lineTo(x + px, y + py);
        });
        ctx.closePath();
      }
      ctx.fill();
    } else if (el.kind === 'sticker') {
      ctx.font = `${el.w * 0.9}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(el.sticker, 0, el.h * 0.02);
    } else if (el.kind === 'table') {
      const colW = el.w / el.cols; const rowH = h / el.rows;
      const x0 = -el.w / 2; const y0 = -h / 2;
      ctx.strokeStyle = el.color;
      ctx.lineWidth = 3;
      ctx.strokeRect(x0, y0, el.w, h);
      ctx.beginPath();
      for (let c = 1; c < el.cols; c++) {
        ctx.moveTo(x0 + c * colW, y0); ctx.lineTo(x0 + c * colW, y0 + h);
      }
      for (let r = 1; r < el.rows; r++) {
        ctx.moveTo(x0, y0 + r * rowH); ctx.lineTo(x0 + el.w, y0 + r * rowH);
      }
      ctx.stroke();
      ctx.font = `400 ${el.fontSize}px ${NASTALIQ}`;
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = el.color;
      const lineH = el.fontSize * LINE_HEIGHT;
      const maxLines = Math.max(1, Math.floor(rowH / lineH));
      el.cells.forEach((cell, i) => {
        if (!cell.trim()) return;
        const r = Math.floor(i / el.cols); const c = i % el.cols;
        // Column 0 is rightmost, matching the RTL preview grid.
        const cx = x0 + el.w - (c + 0.5) * colW;
        const cy = y0 + (r + 0.5) * rowH;
        const lines = wrapText(cell, ctx.font, colW - 28).slice(0, maxLines);
        lines.forEach((line, li) => {
          if (line) ctx.fillText(line, cx, cy + (li - (lines.length - 1) / 2) * lineH);
        });
      });
    } else {
      ctx.font = `${el.bold ? 700 : 400} ${el.fontSize}px ${fontOf(el).family}`;
      ctx.direction = 'rtl';
      ctx.textBaseline = 'middle';
      ctx.textAlign = el.align;
      if (el.shadow) {
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = el.fontSize * 0.14;
        ctx.shadowOffsetY = el.fontSize * 0.07;
      }
      const x = el.align === 'right' ? el.w / 2 : el.align === 'left' ? -el.w / 2 : 0;
      const lineH = el.fontSize * lineHeightOf(el);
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
          className={`h-11 w-11 rounded-full border-2 shadow-sm transition ${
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
  const [palette, setPalette] = useState<'shapes' | 'stickers' | null>(null);
  const [tableEditId, setTableEditId] = useState<string | null>(null);
  const [editCells, setEditCells] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  // Selected-element controls: collapsed to a one-row bottom bar; only one
  // small panel (font/size/colour/place/more) opens above it at a time, so
  // the settings never cover the whole canvas.
  const [toolPanel, setToolPanel] =
    useState<null | 'font' | 'size' | 'colour' | 'place' | 'more'>(null);
  const [zoom, setZoom] = useState(1); // 1 = whole page fits the viewport
  const [viewSize, setViewSize] = useState({ w: 350, h: 520 });

  const wrapRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<DragState | null>(null);
  // Pinch: two fingers ON an element resize that element (text gets
  // bigger/smaller); two fingers on empty canvas zoom the page.
  const pointersRef = useRef(new Map<number, { x: number; y: number; elId: string | null }>());
  const pinchRef = useRef<{
    kind: 'element' | 'page'; id?: string; startDist: number;
    startZoom: number; orig?: El; snapshot?: string;
  } | null>(null);
  const pinchSuppressRef = useRef(false); // until every finger lifts
  const panRef = useRef<{ id: number; x: number; y: number; sl: number; st: number } | null>(null);
  const burstSnapshot = useRef<string | null>(null);
  const lastTap = useRef<{ id: string; time: number }>({ id: '', time: 0 });
  const docRef = useRef(doc);
  docRef.current = doc;

  const page = PAGE_SIZES[doc.size];
  const selected = doc.elements.find((e) => e.id === selectedId) ?? null;
  useEffect(() => { setToolPanel(null); }, [selectedId]);

  // Fit-to-screen: whole page always visible at zoom 1 (never cropped);
  // zooming in makes the viewport scroll/pan while element drag still moves.
  useEffect(() => {
    const node = viewRef.current;
    if (!node) return;
    const update = () => setViewSize({ w: node.clientWidth, h: node.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(node);
    return () => ro.disconnect();
  }, [fullScreen]);
  const fitScale = Math.min(viewSize.w / page.w, viewSize.h / page.h);
  const scale = Math.max(0.05, fitScale * zoom);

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
  const patchEl = (id: string, patch: ElPatch) =>
    commit({
      ...docRef.current,
      elements: docRef.current.elements.map((e) => (e.id === id ? { ...e, ...patch } as El : e)),
    });
  /** Live change during a slider drag; history is recorded once at the end. */
  const livePatchEl = (id: string, patch: ElPatch) => {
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

  const insertEl = (el: El) => {
    commit({ ...docRef.current, elements: [...docRef.current.elements, el] });
    setSelectedId(el.id);
    setPalette(null);
  };
  const staggerY = (h: number) =>
    Math.max(60, Math.min(page.h - h - 60, page.h / 2 - h / 2 + (doc.elements.length % 5) * 50));

  const addShape = (shape: ShapeKind) => {
    const w = shape === 'line' ? 560 : 340;
    const h = shape === 'line' ? 16 : shape === 'rect' || shape === 'rounded' ? 240 : 320;
    insertEl({
      id: uid(), kind: 'shape', shape, w, h, fill: '#15803d',
      x: (page.w - w) / 2, y: staggerY(h), rotation: 0, opacity: 1,
    });
  };
  const addSticker = (sticker: string) => {
    const w = 190;
    insertEl({
      id: uid(), kind: 'sticker', sticker, w, h: w,
      x: (page.w - w) / 2, y: staggerY(w), rotation: 0, opacity: 1,
    });
  };
  const addTable = () => {
    const el: TableEl = {
      id: uid(), kind: 'table', rows: 3, cols: 3,
      cells: ['نام', 'مقدار', 'قیمت', '', '', '', '', '', ''],
      w: 760, h: 380, fontSize: 42, color: '#14532d',
      x: (page.w - 760) / 2, y: staggerY(380), rotation: 0, opacity: 1,
    };
    insertEl(el);
    setTableEditId(el.id);
    setEditCells(el.cells);
  };
  /** Grow/shrink a table, keeping existing cell text in place. */
  const resizeTable = (el: TableEl, rows: number, cols: number, source = el.cells) => {
    const r = Math.min(12, Math.max(1, rows));
    const c = Math.min(8, Math.max(1, cols));
    if (r === el.rows && c === el.cols) return;
    const cells = Array.from({ length: r * c }, (_, i) => {
      const or = Math.floor(i / c); const oc = i % c;
      return or < el.rows && oc < el.cols ? source[or * el.cols + oc] ?? '' : '';
    });
    patchEl(el.id, { rows: r, cols: c, cells });
    if (tableEditId === el.id) setEditCells(cells);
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
    const body = elements[1] as TextEl;
    elements[1] = { ...body, ...autoFitPatch(body, PAGE_SIZES.a4) };
    commit({ ...doc, size: 'a4', elements });
    setSelectedId(null);
  };

  const duplicate = (el: El) => {
    const copy = {
      ...el, id: uid(), x: el.x + 40, y: el.y + 40,
      ...(el.kind === 'table' ? { cells: [...el.cells] } : {}),
    } as El;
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
      y: el.y + i * el.fontSize * lineHeightOf(el),
    }));
    const idx = doc.elements.findIndex((e) => e.id === el.id);
    const elements = [...doc.elements];
    elements.splice(idx, 1, ...pieces);
    commit({ ...doc, elements });
    setSelectedId(pieces[0].id);
  };
  /** Flow a long text into 2/3 newspaper columns across the page width.
   *  Lines are distributed evenly; each column stays editable/draggable. */
  const makeColumns = (el: TextEl, cols: 2 | 3) => {
    const margin = 60; const gap = 36;
    const colW = (page.w - margin * 2 - gap * (cols - 1)) / cols;
    // Wrap at column width first, then split lines evenly between columns.
    const probe: TextEl = { ...el, w: colW };
    const lines = wrapLines(probe);
    if (lines.length < cols) return;
    const per = Math.ceil(lines.length / cols);
    const pieces: El[] = [];
    for (let c = 0; c < cols; c++) {
      const chunk = lines.slice(c * per, (c + 1) * per).join('\n').trim();
      if (!chunk) continue;
      // Column 0 is rightmost (Urdu reading order).
      const x = page.w - margin - colW - c * (colW + gap);
      pieces.push({ ...el, id: uid(), text: chunk, x, y: Math.max(margin, el.y), w: colW, rotation: 0 });
    }
    const idx = doc.elements.findIndex((e) => e.id === el.id);
    const elements = [...doc.elements];
    elements.splice(idx, 1, ...pieces);
    commit({ ...doc, elements });
    setSelectedId(pieces[0]?.id ?? null);
  };
  const autoFit = (el: TextEl) => patchEl(el.id, autoFitPatch(el, page));
  /** Place selected element against page edges/centre (proper arrangement). */
  const placeOnPage = (el: El, where: 'right' | 'centreX' | 'left' | 'top' | 'middleY' | 'bottom') => {
    const margin = 60; const h = elHeight(el);
    const patch: ElPatch =
      where === 'right' ? { x: page.w - margin - el.w }
      : where === 'left' ? { x: margin }
      : where === 'centreX' ? { x: (page.w - el.w) / 2 }
      : where === 'top' ? { y: margin }
      : where === 'bottom' ? { y: page.h - margin - h }
      : { y: (page.h - h) / 2 };
    patchEl(el.id, patch);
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
    if (pinchRef.current || pinchSuppressRef.current) return;
    const drag = dragRef.current;
    if (!drag) return;
    const p = toVirtual(e);
    const dx = p.x - drag.startX; const dy = p.y - drag.startY;
    const orig = drag.orig;
    let patch: ElPatch = {};
    if (drag.mode === 'move') {
      let nx = Math.min(page.w - 60, Math.max(-orig.w + 60, orig.x + dx));
      let ny = Math.min(page.h - 40, Math.max(-40, orig.y + dy));
      // Snap to page centre guides.
      if (Math.abs(nx + orig.w / 2 - page.w / 2) < 18) nx = (page.w - orig.w) / 2;
      const oh = elHeight(orig);
      if (Math.abs(ny + oh / 2 - page.h / 2) < 18) ny = (page.h - oh) / 2;
      patch = { x: nx, y: ny };
    } else if (drag.mode === 'resize') {
      const dist = Math.hypot(p.x - drag.centerX, p.y - drag.centerY);
      const f = Math.min(4, Math.max(0.2, dist / drag.startDist));
      if (orig.kind === 'text') {
        const w = Math.min(1400, Math.max(140, orig.w * f));
        patch = { w, fontSize: Math.min(220, Math.max(16, orig.fontSize * (w / orig.w))) };
      } else {
        const minW = orig.kind === 'table' ? 220 : 50;
        const w = Math.min(1400, Math.max(minW, orig.w * f));
        patch = { w, h: Math.max(8, orig.h * (w / orig.w)) };
        if (orig.kind === 'table') {
          patch.fontSize = Math.min(160, Math.max(16, orig.fontSize * (w / orig.w)));
        }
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
    if (pinchRef.current || pinchSuppressRef.current) { dragRef.current = null; return; }
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    const changed = drag.snapshot !== JSON.stringify(docRef.current);
    if (changed) pushHistory(drag.snapshot);
    // Double-tap a text box or table (touch has no dblclick) opens its editor.
    if (drag.mode === 'move' && !changed
      && (drag.orig.kind === 'text' || drag.orig.kind === 'table')) {
      const now = Date.now();
      if (lastTap.current.id === drag.id && now - lastTap.current.time < 400) {
        if (drag.orig.kind === 'text') {
          setEditingId(drag.id);
          setEditText(drag.orig.text);
        } else {
          setTableEditId(drag.id);
          setEditCells([...drag.orig.cells]);
        }
        lastTap.current = { id: '', time: 0 };
      } else {
        lastTap.current = { id: drag.id, time: now };
      }
    }
  };

  // ---- Pinch: on an element = resize it; on empty canvas = page zoom ----
  const pinchDist = () => {
    const pts = [...pointersRef.current.values()];
    return pts.length < 2 ? 0 : Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  };

  const onPinchDown = (e: RPointerEvent) => {
    const elId = (e.target as HTMLElement).closest?.('[data-el-id]')
      ?.getAttribute('data-el-id') ?? null;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY, elId });
    if (pointersRef.current.size === 1 && !elId && viewRef.current) {
      // One finger on empty canvas pans the zoomed viewport manually
      // (touch-action is none so pinch events reach us, not the browser).
      panRef.current = {
        id: e.pointerId, x: e.clientX, y: e.clientY,
        sl: viewRef.current.scrollLeft, st: viewRef.current.scrollTop,
      };
      try { viewRef.current.setPointerCapture(e.pointerId); } catch { /* noop */ }
    }
    if (pointersRef.current.size !== 2 || pinchRef.current) return;
    // Second finger landed: stop it starting a drag/selection of its own.
    e.stopPropagation();
    e.preventDefault();
    panRef.current = null;
    // Cancel any one-finger drag already in progress, restoring the doc so
    // the element does not jump.
    let snapshot = JSON.stringify(docRef.current);
    if (dragRef.current) {
      snapshot = dragRef.current.snapshot;
      setDoc(JSON.parse(snapshot) as Doc);
      dragRef.current = null;
    }
    const pts = [...pointersRef.current.values()];
    const targetId = pts[0].elId ?? pts[1].elId;
    const orig = targetId
      ? (JSON.parse(snapshot) as Doc).elements.find((el) => el.id === targetId)
      : undefined;
    pinchSuppressRef.current = true;
    if (orig) {
      setSelectedId(orig.id);
      pinchRef.current = {
        kind: 'element', id: orig.id, orig: { ...orig }, snapshot,
        startDist: Math.max(10, pinchDist()), startZoom: zoom,
      };
    } else {
      pinchRef.current = {
        kind: 'page', startDist: Math.max(10, pinchDist()), startZoom: zoom,
      };
    }
  };

  const onPinchMove = (e: RPointerEvent) => {
    const pt = pointersRef.current.get(e.pointerId);
    if (pt) { pt.x = e.clientX; pt.y = e.clientY; }
    const pinch = pinchRef.current;
    if (pinch && pointersRef.current.size >= 2) {
      e.stopPropagation();
      e.preventDefault();
      const ratio = pinchDist() / pinch.startDist;
      if (pinch.kind === 'page') {
        setZoom(Math.min(3, Math.max(0.6, pinch.startZoom * ratio)));
      } else if (pinch.orig && pinch.id) {
        const orig = pinch.orig;
        let patch: ElPatch;
        if (orig.kind === 'text') {
          const f = Math.min(220 / orig.fontSize,
            Math.max(14 / orig.fontSize, ratio));
          const w = Math.min(1400, Math.max(140, orig.w * f));
          patch = { w, fontSize: Math.min(220, Math.max(14, orig.fontSize * (w / orig.w))) };
        } else {
          const minW = orig.kind === 'table' ? 220 : 50;
          const w = Math.min(1400, Math.max(minW, orig.w * ratio));
          patch = { w, h: Math.max(8, orig.h * (w / orig.w)) };
          if (orig.kind === 'table') {
            patch.fontSize = Math.min(160, Math.max(14, orig.fontSize * (w / orig.w)));
          }
        }
        const id = pinch.id;
        setDoc((d) => ({
          ...d,
          elements: d.elements.map((el) => (el.id === id ? { ...el, ...patch } as El : el)),
        }));
      }
      return;
    }
    if (pinchSuppressRef.current) { e.stopPropagation(); return; }
    const pan = panRef.current;
    if (pan && pan.id === e.pointerId && viewRef.current && !dragRef.current) {
      viewRef.current.scrollLeft = pan.sl - (e.clientX - pan.x);
      viewRef.current.scrollTop = pan.st - (e.clientY - pan.y);
    }
  };

  const onPinchUp = (e: RPointerEvent) => {
    pointersRef.current.delete(e.pointerId);
    if (panRef.current?.id === e.pointerId) panRef.current = null;
    const pinch = pinchRef.current;
    if (pinch && pointersRef.current.size < 2) {
      pinchRef.current = null;
      // One undo step for the whole pinch.
      if (pinch.kind === 'element' && pinch.snapshot
        && pinch.snapshot !== JSON.stringify(docRef.current)) {
        pushHistory(pinch.snapshot);
      }
    }
    if (pointersRef.current.size === 0) pinchSuppressRef.current = false;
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
    key === 'a4' ? t.sizeA4 : key === 'a5' ? 'A5' : key === 'letter' ? 'Letter'
    : key === 'square' ? t.sizeSquare : key;
  const paperLabel = (key: PaperStyle) => ({
    plain: t.paperPlain, lined: t.paperLined,
    grid: t.paperGrid, newspaper: t.paperNewspaper,
  }[key]);
  const fontLabel = (key: FontKey) => ({
    nastaliq: t.fontNastaliq, gulzar: t.fontGulzar, amiri: t.fontAmiri,
    scheherazade: t.fontScheherazade, naskh: t.fontNaskh,
  }[key]);
  const shapeLabel = (key: ShapeKind) => ({
    rect: t.shapeRect, rounded: t.shapeRounded, circle: t.shapeCircle,
    line: t.shapeLine, star: t.shapeStar,
  }[key]);
  const editingTable = doc.elements.find(
    (e): e is TableEl => e.id === tableEditId && e.kind === 'table') ?? null;
  const toolBtn = 'flex min-h-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 shadow-sm active:bg-green-50 disabled:opacity-40';
  const barBtn = (active = false) =>
    `flex h-14 min-w-[54px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[10px] font-semibold leading-tight shadow-sm active:bg-green-50 ${
      active ? 'bg-green-700 text-white' : 'bg-white text-slate-700'}`;
  const togglePanel = (panel: NonNullable<typeof toolPanel>) => {
    setToolPanel((cur) => (cur === panel ? null : panel));
    // Bring the (now shorter) canvas back into view above the panel.
    requestAnimationFrame(() =>
      viewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const panelLabel = toolPanel === 'font' ? t.font
    : toolPanel === 'size' ? t.toolSize
    : toolPanel === 'colour' ? t.toolColour
    : toolPanel === 'place' ? t.placeOnPage
    : toolPanel === 'more' ? t.more : '';

  const anyOverflow = doc.elements.some((e) => overflowsPage(e, page));
  return (
    <div className={fullScreen
      ? `fixed inset-0 z-50 space-y-2 overflow-y-auto bg-green-50 p-2 ${selected ? 'pb-44' : 'pb-24'}`
      : `mx-auto max-w-3xl space-y-3 ${selected ? 'pb-44' : 'pb-24'}`}>
      {/* Top actions: sticky under the app header so Add text is always
          reachable without scrolling back past the canvas. */}
      <div className={`sticky z-30 space-y-2 rounded-2xl bg-green-50/95 p-2 shadow-sm backdrop-blur ${fullScreen ? 'top-0' : 'top-[60px] lg:top-4'}`}>
       <div className="flex flex-wrap items-center gap-2">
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
        <button type="button" className={`${toolBtn} ${fullScreen ? '!bg-green-700 !text-white' : ''}`}
          onClick={() => { setFullScreen(!fullScreen); setZoom(1); }}>
          {fullScreen ? <Minimize size={17} /> : <Maximize size={17} />}
          {fullScreen ? t.exitFullScreen : t.fullScreen}
        </button>
       </div>
       <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
        <button type="button" className={toolBtn} aria-label={t.zoomOut}
          onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.25) * 100) / 100))}>
          <ZoomOut size={16} />{t.zoomOut}
        </button>
        <button type="button" className={`${toolBtn} ${zoom === 1 ? '!bg-green-700 !text-white' : ''}`}
          onClick={() => setZoom(1)}>
          {t.fitPage} {Math.round(zoom * 100)}%
        </button>
        <button type="button" className={toolBtn} aria-label={t.zoomIn}
          onClick={() => setZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))}>
          <ZoomIn size={16} />{t.zoomIn}
        </button>
       </div>
       <div className="flex flex-wrap gap-2">
        <Btn variant={palette === 'shapes' ? 'primary' : 'soft'}
          onClick={() => setPalette(palette === 'shapes' ? null : 'shapes')}>
          <Shapes size={16} />{t.shapes}
        </Btn>
        <Btn variant={palette === 'stickers' ? 'primary' : 'soft'}
          onClick={() => setPalette(palette === 'stickers' ? null : 'stickers')}>
          <Smile size={16} />{t.stickers}
        </Btn>
        <Btn variant="soft" onClick={addTable}><Table2 size={16} />{t.addTable}</Btn>
       </div>
       {palette === 'shapes' && (
        <div className="flex flex-wrap gap-1.5">
          {SHAPE_ORDER.map((shape) => (
            <button key={shape} type="button" className={toolBtn}
              onClick={() => addShape(shape)}>
              {shape === 'circle' ? <Circle size={20} className="text-green-700" />
                : shape === 'star' ? <Star size={20} className="text-green-700" />
                : shape === 'line' ? <Minus size={20} className="text-green-700" />
                : <Square size={20} className={`text-green-700 ${shape === 'rounded' ? 'rounded-md' : ''}`} />}
              {shapeLabel(shape)}
            </button>
          ))}
        </div>
       )}
       {palette === 'stickers' && (
        <div className="flex flex-wrap gap-1.5" dir="ltr">
          {STICKERS.map((sticker) => (
            <button key={sticker} type="button" aria-label={sticker}
              className="flex h-11 w-11 items-center justify-center rounded-lg bg-white text-2xl shadow-sm active:bg-green-50"
              onClick={() => addSticker(sticker)}>
              {sticker}
            </button>
          ))}
        </div>
       )}
      </div>

      {/* Canvas viewport: whole page fits at zoom 1; zoomed = scroll/pan,
          while dragging an element still moves it (touchAction none there). */}
      <div ref={viewRef}
        style={{ touchAction: 'none' }}
        onPointerDownCapture={onPinchDown}
        onPointerMoveCapture={onPinchMove}
        onPointerUpCapture={onPinchUp}
        onPointerCancelCapture={onPinchUp}
        onWheel={(e) => {
          if (!e.ctrlKey) return;
          e.preventDefault();
          setZoom((z) => Math.min(3, Math.max(0.6, z * Math.exp(-e.deltaY * 0.01))));
        }}
        className={`w-full scroll-mt-[190px] overflow-auto rounded-xl bg-slate-200/60 transition-[height] lg:scroll-mt-28 ${
          fullScreen
            ? (selected ? (toolPanel ? 'h-[40dvh]' : 'h-[50dvh]') : 'h-[62dvh]')
            : (selected ? (toolPanel ? 'h-[36vh]' : 'h-[46vh]') : 'h-[58vh]')}`}>
       <div className="flex min-h-full min-w-full items-center justify-center p-1">
      <div ref={wrapRef} dir="ltr"
        className="relative shrink-0 select-none overflow-hidden shadow-md"
        style={{
          width: page.w * scale, height: page.h * scale,
          ...(doc.bg === TRANSPARENT ? CHECKERBOARD : { backgroundColor: doc.bg }),
          ...paperStyleCss(doc.paperStyle ?? 'plain', scale),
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
            <div key={el.id} data-el-id={el.id}
              className="absolute cursor-move"
              style={{
                left: el.x * scale, top: el.y * scale, width: el.w * scale,
                height: h * scale, opacity: el.opacity,
                transform: `rotate(${el.rotation}deg)`,
                outline: isSel ? '2px dashed #15803d'
                  : overflowsPage(el, page) ? '2px dashed #dc2626' : 'none',
                outlineOffset: 4, touchAction: 'none',
              }}
              onPointerDown={(e) => startDrag(e, el, 'move')}
              onDoubleClick={() => {
                if (el.kind === 'text') { setEditingId(el.id); setEditText(el.text); }
                if (el.kind === 'table') { setTableEditId(el.id); setEditCells([...el.cells]); }
              }}>
              {el.kind === 'image' ? (
                <img src={el.src} alt="" draggable={false}
                  className="pointer-events-none h-full w-full object-fill" />
              ) : el.kind === 'shape' ? (
                el.shape === 'star' ? (
                  <svg className="pointer-events-none h-full w-full"
                    viewBox={`0 0 ${el.w} ${h}`} preserveAspectRatio="none" aria-hidden>
                    <polygon fill={el.fill}
                      points={starPoints(el.w, h).map(([px, py]) => `${px},${py}`).join(' ')} />
                  </svg>
                ) : (
                  <div className="pointer-events-none relative h-full w-full" style={{
                    backgroundColor: el.fill,
                    borderRadius: el.shape === 'circle' ? '50%'
                      : el.shape === 'rounded' ? roundedRadius(el.w, h) * scale
                      : el.shape === 'line' ? (h * scale) / 2 : 0,
                  }}>
                    {/* A line is only a few px tall on screen — widen its tap area. */}
                    {el.shape === 'line' && (
                      <span className="pointer-events-auto absolute -inset-y-3 left-0 right-0" />
                    )}
                  </div>
                )
              ) : el.kind === 'sticker' ? (
                <div className="pointer-events-none flex h-full w-full items-center justify-center"
                  style={{ fontSize: el.w * scale * 0.9, lineHeight: 1 }}>
                  {el.sticker}
                </div>
              ) : el.kind === 'table' ? (
                <div dir="rtl" className="pointer-events-none grid h-full w-full"
                  style={{
                    gridTemplateColumns: `repeat(${el.cols}, 1fr)`,
                    gridTemplateRows: `repeat(${el.rows}, 1fr)`,
                    borderTop: `${Math.max(1, 3 * scale)}px solid ${el.color}`,
                    borderLeft: `${Math.max(1, 3 * scale)}px solid ${el.color}`,
                  }}>
                  {el.cells.map((cell, i) => (
                    <div key={i} dir="rtl"
                      className="flex items-center justify-center overflow-hidden text-center"
                      style={{
                        borderRight: `${Math.max(1, 3 * scale)}px solid ${el.color}`,
                        borderBottom: `${Math.max(1, 3 * scale)}px solid ${el.color}`,
                        padding: 14 * scale, color: el.color,
                        fontFamily: NASTALIQ, fontSize: el.fontSize * scale,
                        lineHeight: LINE_HEIGHT, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                      }}>
                      {cell}
                    </div>
                  ))}
                </div>
              ) : (
                <div dir="rtl" className="pointer-events-none whitespace-pre-wrap break-words"
                  style={{
                    fontFamily: fontOf(el).family, fontSize: el.fontSize * scale,
                    lineHeight: lineHeightOf(el), textAlign: el.align,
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
                    className="absolute -top-11 left-1/2 flex h-10 w-10 -translate-x-1/2 items-center justify-center rounded-full bg-green-700 text-white shadow"
                    style={{ touchAction: 'none' }}
                    onPointerDown={(e) => startDrag(e, el, 'rotate')}>
                    <RotateCw size={15} />
                  </button>
                  <button type="button" aria-label={t.fontSize}
                    className="absolute -bottom-5 -right-5 h-11 w-11 rounded-full border-2 border-green-700 bg-white shadow"
                    style={{ touchAction: 'none' }}
                    onPointerDown={(e) => startDrag(e, el, 'resize')} />
                </>
              )}
            </div>
          );
        })}
      </div>
       </div>
      </div>
      <p className="text-center text-xs text-slate-500">{t.designerTapHint}</p>
      {anyOverflow && (
        <p className="text-center text-xs font-semibold text-red-600">{t.textOverflow}</p>
      )}

      {/* Selected element controls: one-row bottom bar (never covers the
          canvas); group buttons open one small panel above the bar. */}
      {selected && (
        <div className="fixed inset-x-0 bottom-16 z-40 mx-auto w-full max-w-3xl px-2">
          {toolPanel && (
            <div className="mb-2 max-h-[35vh] overflow-y-auto rounded-2xl bg-white/95 p-3 shadow-xl backdrop-blur">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-bold text-green-900">{panelLabel}</span>
                <button type="button" aria-label={t.close}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-green-50 text-slate-700"
                  onClick={() => setToolPanel(null)}>
                  <X size={18} />
                </button>
              </div>

              {toolPanel === 'font' && selected.kind === 'text' && (
                <div className="flex flex-wrap gap-1.5">
                  {FONT_ORDER.map((key) => (
                    <button key={key} type="button" aria-label={fontLabel(key)}
                      className={`min-h-11 rounded-lg px-2.5 py-1.5 shadow-sm ${
                        (selected.font ?? 'nastaliq') === key
                          ? 'bg-green-700 text-white' : 'bg-white text-slate-700'}`}
                      onClick={() => patchEl(selected.id, { font: key })}>
                      <span dir="rtl" className="block text-lg"
                        style={{ fontFamily: FONTS[key].family, lineHeight: 1.9 }}>اردو</span>
                      <span className="block text-[10px] font-semibold">{fontLabel(key)}</span>
                    </button>
                  ))}
                </div>
              )}

              {toolPanel === 'size' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {(selected.kind === 'text' || selected.kind === 'table') && (
                    <div>
                      <label className="!text-sm !text-green-900">{t.fontSize}</label>
                      <div className="mb-1 flex items-center gap-2" dir="ltr">
                        <button type="button" className="h-11 w-11 shrink-0 rounded-lg bg-green-100 text-xl font-bold text-green-900"
                          onClick={() => patchEl(selected.id, { fontSize: Math.max(14, Math.round(selected.fontSize) - 1) })}>−</button>
                        <input type="number" min={14} max={220} step={1} value={Math.round(selected.fontSize)}
                          className="!w-24 text-center text-lg font-bold" aria-label={t.fontSize}
                          onChange={(e) => { const v = Number(e.target.value); if (v >= 14 && v <= 220) livePatchEl(selected.id, { fontSize: v }); }}
                          onBlur={endBurst} />
                        <button type="button" className="h-11 w-11 shrink-0 rounded-lg bg-green-100 text-xl font-bold text-green-900"
                          onClick={() => patchEl(selected.id, { fontSize: Math.min(220, Math.round(selected.fontSize) + 1) })}>+</button>
                      </div>
                      <input type="range" min={14} max={220} step={1} value={selected.fontSize}
                        className="h-10 w-full !p-0 accent-green-700"
                        onChange={(e) => livePatchEl(selected.id, { fontSize: Number(e.target.value) })}
                        onPointerUp={endBurst} onBlur={endBurst} />
                      <div className="flex gap-1.5 overflow-x-auto pb-1" dir="ltr">
                        {[16, 20, 24, 28, 32, 40, 52, 64, 80, 100, 130, 170, 220].map((s) => (
                          <button key={s} type="button"
                            className={`h-11 min-w-11 shrink-0 rounded-lg px-2 text-base font-bold ${Math.round(selected.fontSize) === s ? 'bg-green-700 text-white' : 'bg-green-50 text-green-900'}`}
                            onClick={() => patchEl(selected.id, { fontSize: s })}>{s}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  {selected.kind === 'text' && (
                    <div>
                      <label className="!text-sm !text-green-900">{t.lineSpacing} %</label>
                      <div className="mb-1 flex items-center gap-2" dir="ltr">
                        <button type="button" className="h-11 w-11 shrink-0 rounded-lg bg-green-100 text-xl font-bold text-green-900"
                          onClick={() => patchEl(selected.id, { lineSpacing: Math.max(0.7, Math.round((selected.lineSpacing ?? 1) * 100 - 5) / 100) })}>−</button>
                        <input type="number" min={70} max={160} step={5} value={Math.round((selected.lineSpacing ?? 1) * 100)}
                          className="!w-24 text-center text-lg font-bold" aria-label={t.lineSpacing}
                          onChange={(e) => { const v = Number(e.target.value); if (v >= 70 && v <= 160) livePatchEl(selected.id, { lineSpacing: v / 100 }); }}
                          onBlur={endBurst} />
                        <button type="button" className="h-11 w-11 shrink-0 rounded-lg bg-green-100 text-xl font-bold text-green-900"
                          onClick={() => patchEl(selected.id, { lineSpacing: Math.min(1.6, Math.round((selected.lineSpacing ?? 1) * 100 + 5) / 100) })}>+</button>
                      </div>
                      <input type="range" min={70} max={160} step={5}
                        value={(selected.lineSpacing ?? 1) * 100}
                        className="h-10 w-full !p-0 accent-green-700"
                        onChange={(e) => livePatchEl(selected.id, { lineSpacing: Number(e.target.value) / 100 })}
                        onPointerUp={endBurst} onBlur={endBurst} />
                    </div>
                  )}
                  <div>
                    <label>{t.opacity} %</label>
                    <div className="mb-1 flex items-center gap-2" dir="ltr">
                      <button type="button" className="h-11 w-11 shrink-0 rounded-lg bg-green-100 text-xl font-bold text-green-900"
                        onClick={() => patchEl(selected.id, { opacity: Math.max(0.1, Math.round(selected.opacity * 100 - 5) / 100) })}>−</button>
                      <input type="number" min={10} max={100} step={5} value={Math.round(selected.opacity * 100)}
                        className="!w-24 text-center text-lg font-bold" aria-label={t.opacity}
                        onChange={(e) => { const v = Number(e.target.value); if (v >= 10 && v <= 100) livePatchEl(selected.id, { opacity: v / 100 }); }}
                        onBlur={endBurst} />
                      <button type="button" className="h-11 w-11 shrink-0 rounded-lg bg-green-100 text-xl font-bold text-green-900"
                        onClick={() => patchEl(selected.id, { opacity: Math.min(1, Math.round(selected.opacity * 100 + 5) / 100) })}>+</button>
                    </div>
                    <input type="range" min={10} max={100} step={1} value={selected.opacity * 100}
                      className="h-10 w-full !p-0 accent-green-700"
                      onChange={(e) => livePatchEl(selected.id, { opacity: Number(e.target.value) / 100 })}
                      onPointerUp={endBurst} onBlur={endBurst} />
                  </div>
                </div>
              )}

              {toolPanel === 'colour' && (
                <div>
                  {(selected.kind === 'text' || selected.kind === 'table') && (
                    <>
                      <label>{t.textColour}</label>
                      <Swatches colors={TEXT_COLORS} value={selected.color}
                        onPick={(c) => patchEl(selected.id, { color: c })} />
                    </>
                  )}
                  {selected.kind === 'shape' && (
                    <>
                      <label>{t.fillColour}</label>
                      <Swatches colors={SHAPE_COLORS} value={selected.fill}
                        onPick={(c) => patchEl(selected.id, { fill: c })} />
                    </>
                  )}
                </div>
              )}

              {toolPanel === 'place' && (
                <div className="flex flex-wrap gap-1.5">
                  {([['right', t.alignRight], ['centreX', t.alignCenter], ['left', t.alignLeft],
                    ['top', t.placeTop], ['middleY', t.placeMiddle], ['bottom', t.placeBottom]] as const)
                    .map(([where, label]) => (
                      <button key={where} type="button" className={toolBtn}
                        onClick={() => placeOnPage(selected, where)}>
                        {label}
                      </button>
                    ))}
                </div>
              )}

              {toolPanel === 'more' && (
                <div className="flex flex-wrap gap-1.5">
                  {selected.kind === 'text' && (
                    <>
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
                  {selected.kind === 'table' && (
                    <>
                      <button type="button" className={toolBtn}
                        onClick={() => { setTableEditId(selected.id); setEditCells([...selected.cells]); }}>
                        <Pencil size={17} />{t.editTable}
                      </button>
                      {([['rows', t.tableRows], ['cols', t.tableCols]] as const).map(([field, label]) => (
                        <span key={field} className="flex items-center gap-1 rounded-lg bg-white px-1.5 py-1 shadow-sm">
                          <span className="text-[11px] font-semibold text-slate-700">
                            {label} {selected[field]}
                          </span>
                          <button type="button" aria-label={`${label} -`}
                            className="flex h-10 w-10 items-center justify-center rounded-md bg-green-50 text-green-800 disabled:opacity-40"
                            disabled={selected[field] <= 1}
                            onClick={() => resizeTable(selected,
                              field === 'rows' ? selected.rows - 1 : selected.rows,
                              field === 'cols' ? selected.cols - 1 : selected.cols)}>
                            <Minus size={14} />
                          </button>
                          <button type="button" aria-label={`${label} +`}
                            className="flex h-10 w-10 items-center justify-center rounded-md bg-green-50 text-green-800 disabled:opacity-40"
                            disabled={selected[field] >= (field === 'rows' ? 12 : 8)}
                            onClick={() => resizeTable(selected,
                              field === 'rows' ? selected.rows + 1 : selected.rows,
                              field === 'cols' ? selected.cols + 1 : selected.cols)}>
                            <Plus size={14} />
                          </button>
                        </span>
                      ))}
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
              )}
            </div>
          )}

          <div className="flex items-stretch gap-1 rounded-2xl bg-white/95 p-1.5 shadow-xl backdrop-blur">
            <div className="flex flex-1 gap-1 overflow-x-auto">
              {selected.kind === 'text' && (
                <>
                  <button type="button" className={barBtn()}
                    onClick={() => { setEditingId(selected.id); setEditText(selected.text); }}>
                    <Pencil size={18} />{t.editText}
                  </button>
                  {wrapLines(selected).filter((l) => l.trim()).length > 1 && (
                    <button type="button" className={barBtn(true)}
                      onClick={() => splitLines(selected)}>
                      <Scissors size={18} />{t.splitLines}
                    </button>
                  )}
                  <button type="button" className={barBtn()} onClick={() => autoFit(selected)}>
                    <Wand2 size={18} />{t.autoFit}
                  </button>
                  <button type="button" className={barBtn()} onClick={() => makeColumns(selected, 2)}>
                    <Columns2 size={18} />{t.columns} 2
                  </button>
                  <button type="button" className={barBtn()} onClick={() => makeColumns(selected, 3)}>
                    <Columns3 size={18} />{t.columns} 3
                  </button>
                  <button type="button" aria-label={t.bold} className={barBtn(selected.bold)}
                    onClick={() => patchEl(selected.id, { bold: !selected.bold })}>
                    <Bold size={18} />{t.bold}
                  </button>
                  {([['right', AlignRight, t.alignRight], ['center', AlignCenter, t.alignCenter],
                    ['left', AlignLeft, t.alignLeft]] as const).map(([value, Icon, label]) => (
                    <button key={value} type="button" aria-label={label}
                      className={barBtn(selected.align === value)}
                      onClick={() => patchEl(selected.id, { align: value })}>
                      <Icon size={18} />{label}
                    </button>
                  ))}
                  <button type="button" className={barBtn(toolPanel === 'font')}
                    onClick={() => togglePanel('font')}>
                    <Type size={18} />{t.font}
                  </button>
                </>
              )}
              {selected.kind === 'table' && (
                <button type="button" className={barBtn()}
                  onClick={() => { setTableEditId(selected.id); setEditCells([...selected.cells]); }}>
                  <Pencil size={18} />{t.editTable}
                </button>
              )}
              <button type="button" className={barBtn(toolPanel === 'size')}
                onClick={() => togglePanel('size')}>
                <SlidersHorizontal size={18} />{t.toolSize}
              </button>
              {(selected.kind === 'text' || selected.kind === 'table' || selected.kind === 'shape') && (
                <button type="button" className={barBtn(toolPanel === 'colour')}
                  onClick={() => togglePanel('colour')}>
                  <Palette size={18} />{t.toolColour}
                </button>
              )}
              <button type="button" className={barBtn(toolPanel === 'place')}
                onClick={() => togglePanel('place')}>
                <Move size={18} />{t.placeOnPage}
              </button>
              <button type="button" className={barBtn(toolPanel === 'more')}
                onClick={() => togglePanel('more')}>
                <MoreHorizontal size={18} />{t.more}
              </button>
            </div>
            <button type="button" aria-label={t.deselect}
              className="flex w-11 shrink-0 items-center justify-center rounded-xl bg-green-50 text-slate-700 shadow-sm"
              onClick={() => setSelectedId(null)}>
              <X size={20} />
            </button>
          </div>
        </div>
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
          <div>
            <label>{t.paperType}</label>
            <div className="flex flex-wrap gap-1.5">
              {PAPER_STYLES.map((key) => (
                <button key={key} type="button"
                  className={`rounded-lg px-3 py-2 text-sm font-semibold shadow-sm ${
                    (doc.paperStyle ?? 'plain') === key
                      ? 'bg-green-700 text-white' : 'bg-white text-slate-700'}`}
                  onClick={() => patchDoc({ paperStyle: key })}>
                  {paperLabel(key)}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label>{t.pageColour}</label>
              <div className="flex flex-wrap items-center gap-2">
                <Swatches colors={BG_COLORS} value={doc.bg} onPick={(c) => patchDoc({ bg: c })} />
                <button type="button" aria-label={t.transparentBg}
                  onClick={() => patchDoc({ bg: TRANSPARENT })}
                  style={CHECKERBOARD}
                  className={`h-11 w-11 rounded-full border-2 shadow-sm transition ${
                    doc.bg === TRANSPARENT
                      ? 'scale-110 border-green-700 ring-2 ring-green-200' : 'border-slate-300'}`} />
                <span className="text-xs font-semibold text-slate-600">{t.transparentBg}</span>
              </div>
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

      {/* Table cell editor: RTL grid, so the first cell is top-right,
          matching the canvas and the exported PNG. */}
      {editingTable && (
        <Modal title={t.editTable} onClose={() => setTableEditId(null)}>
          <div dir="rtl" className="grid gap-2"
            style={{ gridTemplateColumns: `repeat(${editingTable.cols}, 1fr)` }}>
            {editCells.map((cell, i) => (
              <input key={i} dir="rtl" value={cell} aria-label={`${t.cell} ${i + 1}`}
                placeholder={t.cell}
                className="min-w-0 text-center"
                style={{ fontFamily: NASTALIQ, fontSize: 17, lineHeight: 1.9 }}
                onChange={(e) => setEditCells((cells) =>
                  cells.map((c, j) => (j === i ? e.target.value : c)))} />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {([['rows', t.tableRows], ['cols', t.tableCols]] as const).map(([field, label]) => (
              <span key={field} className="flex items-center gap-1 rounded-lg bg-green-50 px-1.5 py-1">
                <span className="text-xs font-semibold text-slate-700">
                  {label} {editingTable[field]}
                </span>
                <button type="button" aria-label={`${label} -`}
                  className="flex h-10 w-10 items-center justify-center rounded-md bg-white text-green-800 shadow-sm disabled:opacity-40"
                  disabled={editingTable[field] <= 1}
                  onClick={() => resizeTable(editingTable,
                    field === 'rows' ? editingTable.rows - 1 : editingTable.rows,
                    field === 'cols' ? editingTable.cols - 1 : editingTable.cols, editCells)}>
                  <Minus size={14} />
                </button>
                <button type="button" aria-label={`${label} +`}
                  className="flex h-10 w-10 items-center justify-center rounded-md bg-white text-green-800 shadow-sm disabled:opacity-40"
                  disabled={editingTable[field] >= (field === 'rows' ? 12 : 8)}
                  onClick={() => resizeTable(editingTable,
                    field === 'rows' ? editingTable.rows + 1 : editingTable.rows,
                    field === 'cols' ? editingTable.cols + 1 : editingTable.cols, editCells)}>
                  <Plus size={14} />
                </button>
              </span>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <Btn onClick={() => {
              patchEl(editingTable.id, { cells: editCells });
              setTableEditId(null);
            }}>{t.done}</Btn>
            <Btn variant="ghost" onClick={() => setTableEditId(null)}>{t.cancel}</Btn>
          </div>
        </Modal>
      )}

      {/* Text editor sheet */}
      {editingId && (
        <Modal title={t.editText} onClose={() => setEditingId(null)}>
          <textarea dir="rtl" rows={6} autoFocus value={editText}
            placeholder="یہاں اردو میں لکھیں…"
            style={{
              fontFamily: (() => {
                const el = doc.elements.find((e) => e.id === editingId);
                return el?.kind === 'text' ? fontOf(el).family : NASTALIQ;
              })(),
              fontSize: 20, lineHeight: 2.2,
            }}
            onChange={(e) => setEditText(e.target.value)} />
          <div className="mt-3 flex gap-2">
            <Btn onClick={() => {
              const el = doc.elements.find((e) => e.id === editingId);
              if (el?.kind === 'text') {
                const next: TextEl = { ...el, text: editText };
                // Long text shrinks to fit the page instead of overflowing
                // invisibly; user can then cut lines / spacing himself.
                const patch = overflowsPage(next, page)
                  ? { text: editText, ...autoFitPatch(next, page) }
                  : { text: editText };
                patchEl(editingId, patch);
              } else patchEl(editingId, { text: editText });
              setEditingId(null);
            }}>{t.done}</Btn>
            <Btn variant="ghost" onClick={() => setEditingId(null)}>{t.cancel}</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
