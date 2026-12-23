import {
  useEffect, useRef, useState, type CSSProperties,
  type PointerEvent as RPointerEvent,
} from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, Bold, BringToFront, Circle, Copy, Download, Eraser,
  Columns2, Columns3, Eye, EyeOff, FlipHorizontal2, FlipVertical2, FolderOpen, Grid3x3,
  Home, ImagePlus, Italic, Layers, LayoutGrid, List, Lock, LockOpen, Maximize, Minus, Minimize,
  MoreHorizontal, Move, Palette, Pencil, Plus, Printer, Redo2, RotateCw, Ruler, Save,
  Scissors, Search, SendToBack, Shapes, Share2, SlidersHorizontal,
  Smile, Square, Star, Table2, Trash2, Type, Underline, Undo2, Wand2, X, ZoomIn, ZoomOut,
} from 'lucide-react';
import type { Ctx } from '../lib/ctx';
import { supabase } from '../lib/supabase';
import { Btn, Card, Modal, useConfirmDelete } from '../components/ui';

type Align = 'right' | 'center' | 'left';
type BorderStyle = 'none' | 'simple' | 'double' | 'decorative' | 'islamic' | 'elegant' | 'floral' | 'golden' | 'wedding';
type PageSizeKey = 'a4' | 'a5' | 'letter' | 'square' | '16:9' | '9:16' | '4:3' | 'post' | 'portraitPost' | 'story' | 'landscape' | 'invite' | 'custom';
type PaperStyle = 'plain' | 'lined' | 'grid' | 'newspaper';
type FontKey = 'nastaliq' | 'gulzar' | 'amiri' | 'scheherazade' | 'naskh';
type ShapeKind = 'rect' | 'rounded' | 'circle' | 'line' | 'star' | 'triangle' | 'arrow' | 'hexagon';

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
const SHAPE_ORDER: ShapeKind[] = ['rect', 'rounded', 'circle', 'line', 'star', 'triangle', 'arrow', 'hexagon'];
const STICKER_CATS: { key: 'catIslamic' | 'catFlowers' | 'catWedding' | 'catBirthday' | 'catDividers' | 'catIcons'; items: string[] }[] = [
  { key: 'catIslamic', items: ['🌙', '☪️', '🕌', '🤲', '📿', '🕋', '✨', '⭐'] },
  { key: 'catFlowers', items: ['🌹', '🌸', '🌺', '🌻', '💐', '🌿', '🍃', '🌷'] },
  { key: 'catWedding', items: ['💍', '👰', '🤵', '💐', '❤️', '🎀', '🕊️', '✨'] },
  { key: 'catBirthday', items: ['🎂', '🎉', '🎈', '🎁', '🥳', '🎊', '🕯️', '⭐'] },
  { key: 'catDividers', items: ['❋ ❋ ❋', '✦ ✦ ✦', '━━ ◆ ━━', '❀ ❀ ❀', '☙ ❧', '✿ ✿ ✿'] },
  { key: 'catIcons', items: ['✅', '📞', '📍', '📌', '📅', '⏰', '🏠', '💬'] },
];
const GRADIENTS: [string, string][] = [
  ['#14532d', '#22c55e'], ['#1e3a8a', '#38bdf8'], ['#7f1d1d', '#f59e0b'],
  ['#581c87', '#ec4899'], ['#111827', '#475569'], ['#fffbeb', '#fde68a'],
  ['#fdf2f8', '#f9a8d4'], ['#0f766e', '#5eead4'],
];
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
  post: { w: 1000, h: 1000 },
  portraitPost: { w: 1000, h: 1250 },
  story: { w: 1000, h: 1778 },
  landscape: { w: 1000, h: 563 },
  invite: { w: 1000, h: 1400 },
  custom: { w: 1000, h: 1000 },
};
const SIZE_ORDER: PageSizeKey[] = ['a4', 'a5', 'letter', 'square', 'post', 'portraitPost', 'story', 'landscape', 'invite', '16:9', '9:16', '4:3', 'custom'];
/** Virtual page size, honouring custom pixel dimensions (width stays 1000). */
const pageOf = (doc: Doc) => doc.size === 'custom' && doc.customW && doc.customH
  ? { w: 1000, h: Math.round(1000 * doc.customH / doc.customW) }
  : PAGE_SIZES[doc.size] ?? PAGE_SIZES.a4;
const PAPER_STYLES: PaperStyle[] = ['plain', 'lined', 'grid', 'newspaper'];

interface BaseEl {
  id: string; x: number; y: number; w: number; rotation: number; opacity: number;
  name?: string; hidden?: boolean; locked?: boolean; groupId?: string;
}
interface TextEl extends BaseEl {
  kind: 'text'; text: string; fontSize: number; color: string;
  bold: boolean; align: Align; stroke: boolean; shadow: boolean;
  /** Optional so drafts saved before font choices still load (Nastaliq). */
  font?: FontKey;
  /** Multiplier on the font's line height (user spacing control). */
  lineSpacing?: number;
  italic?: boolean; underline?: boolean; letterSpacing?: number; bgColor?: string;
}
interface ImageEl extends BaseEl {
  kind: 'image'; src: string; h: number;
  flipH?: boolean; flipV?: boolean; shadow?: boolean;
  borderColor?: string; borderWidth?: number;
  /** Crop fractions (0..0.45) trimmed from each side. */
  crop?: { l: number; t: number; r: number; b: number };
}
interface ShapeEl extends BaseEl { kind: 'shape'; shape: ShapeKind; h: number; fill: string; strokeColor?: string; strokeWidth?: number }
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
  customW?: number; customH?: number;
  /** Gradient background stops; when set, overrides solid bg. */
  gradient?: [string, string] | null;
  bgImage?: string | null; bgOpacity?: number;
  elements: El[];
}
interface SavedDesign {
  id: string; title: string; thumbnail: string | null; local?: boolean;
  data: { version: number; doc: Doc };
  created_at: string; updated_at: string;
}

const STORAGE_KEY = 'dh_urdu_designer_canvas_v2';
const LOCAL_DESIGNS_KEY = 'dh_urdu_designs_local';
function readLocalDesigns(): SavedDesign[] {
  try {
    const raw = localStorage.getItem(LOCAL_DESIGNS_KEY);
    const parsed = raw ? JSON.parse(raw) as SavedDesign[] : [];
    return Array.isArray(parsed) ? parsed.map((d) => ({ ...d, local: true })) : [];
  } catch { return []; }
}
function writeLocalDesigns(list: SavedDesign[]) {
  try { localStorage.setItem(LOCAL_DESIGNS_KEY, JSON.stringify(list)); } catch { /* full */ }
}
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
    name: raw.name, hidden: !!raw.hidden, locked: !!raw.locked, groupId: raw.groupId,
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
        italic: !!raw.italic, underline: !!raw.underline,
        letterSpacing: raw.letterSpacing ?? 0, bgColor: raw.bgColor,
      };
    case 'image':
      return raw.src ? {
        ...base, kind: 'image', src: raw.src, h: raw.h || raw.w,
        flipH: !!raw.flipH, flipV: !!raw.flipV, shadow: !!raw.shadow,
        borderColor: raw.borderColor, borderWidth: raw.borderWidth ?? 0, crop: raw.crop,
      } : null;
    case 'shape':
      return {
        ...base, kind: 'shape', h: raw.h || 200,
        shape: SHAPE_ORDER.includes(raw.shape) ? raw.shape : 'rect',
        fill: raw.fill || '#15803d', strokeColor: raw.strokeColor, strokeWidth: raw.strokeWidth ?? 0,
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

function normalizeDoc(parsed: Doc): Doc {
  return {
    ...DEFAULT_DOC, ...parsed,
    size: PAGE_SIZES[parsed.size] ? parsed.size : 'a4',
    paperStyle: PAPER_STYLES.includes(parsed.paperStyle as PaperStyle)
      ? parsed.paperStyle : 'plain',
    elements: (parsed.elements ?? [])
      .map(normalizeEl).filter((e): e is El => e !== null),
  };
}

function loadDoc(): Doc {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Doc;
      if (parsed && Array.isArray(parsed.elements)) return normalizeDoc(parsed);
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
const wrapCache = new Map<string, string[]>();
function wrapText(text: string, fontCss: string, maxWidth: number): string[] {
  const cacheKey = `${fontCss}|${Math.round(maxWidth)}|${text}`;
  const hit = wrapCache.get(cacheKey);
  if (hit) return hit;
  const result = wrapTextUncached(text, fontCss, maxWidth);
  if (wrapCache.size > 300) wrapCache.clear();
  wrapCache.set(cacheKey, result);
  return result;
}
function wrapTextUncached(text: string, fontCss: string, maxWidth: number): string[] {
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
  // Letter spacing widens every line; shrink the wrap width to match the
  // preview/export instead of overflowing the box.
  wrapText(el.text, `${el.italic ? 'italic ' : ''}${el.bold ? 700 : 400} ${el.fontSize}px ${fontOf(el).family}`,
    Math.max(40, el.w - (el.letterSpacing ?? 0) * 12));
const lineHeightOf = (el: TextEl): number =>
  fontOf(el).lineHeight * (el.lineSpacing ?? 1);
/** Nastaliq glyphs rise ~0.64em above the centre of their line box, so a
 *  text box needs headroom above the first line or the top of the first
 *  line clips at the page edge in preview and export. The pad is part of
 *  the element height everywhere (preview padding, export baseline,
 *  clamping) so all three agree. */
const textTopPad = (el: TextEl): number =>
  el.fontSize * (fontOf(el).lineHeight >= 2 ? 0.75 : 0.35);
const elHeight = (el: El): number =>
  el.kind === 'text'
    ? textTopPad(el) + Math.max(1, wrapLines(el).length) * el.fontSize * lineHeightOf(el)
    : el.h;
const overflowsPage = (el: El, page: { w: number; h: number }): boolean =>
  el.rotation === 0
  && (el.y + elHeight(el) > page.h + 4 || el.y < -4 || el.x < -4 || el.x + el.w > page.w + 4);

/** Keep an element's centre on the page so it can never be lost off-page
 *  (slight bleed past an edge is still allowed). */
function clampCentre(el: El, page: { w: number; h: number }): El {
  const h = elHeight(el);
  return {
    ...el,
    x: Math.min(page.w - el.w / 2, Math.max(-el.w / 2, el.x)),
    y: Math.min(page.h - h / 2, Math.max(-h / 2, el.y)),
  } as El;
}

/** Shrink/widen a long text box so the whole text fits inside the page.
 *  Returns the patch to apply (position, width, font size). */
function autoFitPatch(el: TextEl, page: { w: number; h: number }): Partial<TextEl> {
  const margin = 60;
  const w = page.w - margin * 2;
  const x = margin;
  let fontSize = el.fontSize;
  const heightAt = (fs: number) => elHeight({ ...el, w, x, fontSize: fs });
  // Always recover an off-page / oversized box: shrink until the whole
  // text fits the page height, then place it fully inside the margins.
  while (heightAt(fontSize) > page.h - margin * 2 && fontSize > 10) {
    fontSize = Math.max(10, fontSize * 0.9);
  }
  const h = heightAt(fontSize);
  const y = Math.min(Math.max(el.y, margin), Math.max(margin, page.h - margin - h));
  return { x, y, w, fontSize: Math.round(fontSize * 10) / 10 };
}

/** After any size/font change, keep the element on the page: shrink text
 *  that became taller than the page, then clamp fully inside when it fits
 *  (centre-clamp only for elements larger than the page itself). */
function keepOnPage(el: El, page: { w: number; h: number }): El {
  let out = el;
  if ((out.kind === 'text' || out.kind === 'table') && elHeight(out) > page.h - 80) {
    const ratio = (page.h - 80) / elHeight(out);
    out = { ...out, fontSize: Math.max(10, out.fontSize * ratio) } as El;
  }
  if (out.w > page.w - 40) {
    const ratio = (page.w - 40) / out.w;
    out = { ...out, w: page.w - 40 } as El;
    if (out.kind !== 'text') out = { ...out, h: out.h * ratio } as El;
    if (out.kind === 'text' || out.kind === 'table') {
      out = { ...out, fontSize: Math.max(10, out.fontSize * ratio) } as El;
    }
  }
  const h = elHeight(out);
  const edge = out.kind === 'text' ? 40 : 20;
  const x = out.w <= page.w - edge * 2
    ? Math.min(page.w - edge - out.w, Math.max(edge, out.x))
    : (page.w - out.w) / 2;
  const y = h <= page.h - edge * 2
    ? Math.min(page.h - edge - h, Math.max(edge, out.y))
    : Math.min(page.h - h / 2, Math.max(-h / 2, out.y));
  return { ...out, x, y } as El;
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
function shapePoints(shape: ShapeKind, w: number, h: number): [number, number][] {
  if (shape === 'star') return starPoints(w, h);
  if (shape === 'triangle') return [[w / 2, 0], [w, h], [0, h]];
  if (shape === 'arrow') return [[0, h * 0.32], [w * 0.62, h * 0.32], [w * 0.62, 0], [w, h / 2], [w * 0.62, h], [w * 0.62, h * 0.68], [0, h * 0.68]];
  if (shape === 'hexagon') return [[w * 0.25, 0], [w * 0.75, 0], [w, h / 2], [w * 0.75, h], [w * 0.25, h], [0, h / 2]];
  return [];
}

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

/** Render only the design canvas to PNG/JPG at a chosen pixel width. */
async function renderImage(
  doc: Doc, opts: { format?: 'png' | 'jpeg'; width?: number; quality?: number } = {},
): Promise<Blob> {
  // Await every font actually used on the page (tables are Nastaliq), so
  // the export never falls back to a different face than the preview.
  const used = new Set<FontKey>(['nastaliq']);
  for (const el of doc.elements) if (el.kind === 'text') used.add(el.font ?? 'nastaliq');
  await Promise.allSettled([...used].flatMap((key) => [
    document.fonts.load(`400 40px ${FONTS[key].family}`, 'اردو'),
    document.fonts.load(`700 40px ${FONTS[key].family}`, 'اردو'),
  ]));
  await document.fonts.ready;

  const page = pageOf(doc);
  const S = (opts.width ?? 1240) / page.w;
  const W = Math.round(page.w * S); const H = Math.round(page.h * S);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.scale(S, S);

  const bgAlpha = doc.bgOpacity ?? 1;
  if (doc.gradient) {
    ctx.save(); ctx.globalAlpha = bgAlpha;
    const grad = ctx.createLinearGradient(0, 0, page.w, page.h);
    grad.addColorStop(0, doc.gradient[0]); grad.addColorStop(1, doc.gradient[1]);
    ctx.fillStyle = grad; ctx.fillRect(0, 0, page.w, page.h); ctx.restore();
  } else if (doc.bg !== TRANSPARENT) {
    ctx.save(); ctx.globalAlpha = bgAlpha;
    ctx.fillStyle = doc.bg;
    ctx.fillRect(0, 0, page.w, page.h); ctx.restore();
  }
  if (doc.bgImage) {
    try {
      const bgImg = await loadImage(doc.bgImage);
      const cover = Math.max(page.w / bgImg.naturalWidth, page.h / bgImg.naturalHeight);
      const bw = bgImg.naturalWidth * cover; const bh = bgImg.naturalHeight * cover;
      ctx.save(); ctx.globalAlpha = bgAlpha;
      ctx.drawImage(bgImg, (page.w - bw) / 2, (page.h - bh) / 2, bw, bh);
      ctx.restore();
    } catch { /* ignore broken bg */ }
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
  if (['double', 'decorative', 'islamic', 'elegant', 'floral', 'golden', 'wedding'].includes(doc.border)) {
    ctx.lineWidth = 1.8;
    ctx.strokeRect(inset + 15, inset + 15, page.w - (inset + 15) * 2, page.h - (inset + 15) * 2);
  }
  if (doc.border === 'golden') {
    ctx.strokeStyle = '#b45309'; ctx.lineWidth = 10;
    ctx.strokeRect(inset - 12, inset - 12, page.w - (inset - 12) * 2, page.h - (inset - 12) * 2);
    ctx.strokeStyle = doc.borderColor;
  }
  if (doc.border === 'islamic' || doc.border === 'floral') {
    ctx.fillStyle = doc.borderColor;
    const step = 110;
    for (let x = inset + step; x < page.w - inset; x += step) {
      for (const y of [inset, page.h - inset]) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
        const d = doc.border === 'floral' ? 11 : 9;
        ctx.fillRect(-d, -d, d * 2, d * 2); ctx.restore();
      }
    }
    for (let y = inset + step; y < page.h - inset; y += step) {
      for (const x of [inset, page.w - inset]) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
        ctx.fillRect(-9, -9, 18, 18); ctx.restore();
      }
    }
  }
  if (['decorative', 'islamic', 'wedding', 'floral'].includes(doc.border)) {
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
    if (el.hidden) continue;
    const h = elHeight(el);
    ctx.save();
    ctx.globalAlpha = el.opacity;
    ctx.translate(el.x + el.w / 2, el.y + h / 2);
    ctx.rotate((el.rotation * Math.PI) / 180);
    if (el.kind === 'image') {
      let img: HTMLImageElement;
      try { img = await loadImage(el.src); } catch { ctx.restore(); continue; }
      if (el.shadow) {
        ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 10;
      }
      ctx.save();
      ctx.scale(el.flipH ? -1 : 1, el.flipV ? -1 : 1);
      const crop = el.crop ?? { l: 0, t: 0, r: 0, b: 0 };
      const sx = img.naturalWidth * crop.l; const sy = img.naturalHeight * crop.t;
      const sw = img.naturalWidth * (1 - crop.l - crop.r);
      const sh = img.naturalHeight * (1 - crop.t - crop.b);
      ctx.drawImage(img, sx, sy, sw, sh, -el.w / 2, -h / 2, el.w, h);
      ctx.restore();
      if (el.borderWidth) {
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = el.borderColor ?? '#14532d';
        ctx.lineWidth = el.borderWidth;
        ctx.strokeRect(-el.w / 2, -h / 2, el.w, h);
      }
    } else if (el.kind === 'shape') {
      ctx.fillStyle = el.fill;
      const x = -el.w / 2; const y = -h / 2;
      ctx.beginPath();
      if (el.shape === 'rect') ctx.rect(x, y, el.w, h);
      else if (el.shape === 'rounded') pathRoundRect(ctx, x, y, el.w, h, roundedRadius(el.w, h));
      else if (el.shape === 'circle') ctx.ellipse(0, 0, el.w / 2, h / 2, 0, 0, Math.PI * 2);
      else if (el.shape === 'line') pathRoundRect(ctx, x, y, el.w, h, h / 2);
      else {
        shapePoints(el.shape, el.w, h).forEach(([px, py], i) => {
          if (i === 0) ctx.moveTo(x + px, y + py); else ctx.lineTo(x + px, y + py);
        });
        ctx.closePath();
      }
      ctx.fill();
      if (el.strokeWidth) {
        ctx.strokeStyle = el.strokeColor ?? '#111827';
        ctx.lineWidth = el.strokeWidth;
        ctx.stroke();
      }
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
      ctx.font = `${el.italic ? 'italic ' : ''}${el.bold ? 700 : 400} ${el.fontSize}px ${fontOf(el).family}`;
      try { (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${el.letterSpacing ?? 0}px`; } catch { /* older canvas */ }
      if (el.bgColor) {
        ctx.fillStyle = el.bgColor;
        ctx.fillRect(-el.w / 2 - 14, -h / 2 - 6, el.w + 28, h + 12);
      }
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
        const y = -h / 2 + textTopPad(el) + lineH * (i + 0.5);
        if (el.stroke) {
          ctx.lineWidth = Math.max(1, el.fontSize / 16);
          ctx.strokeStyle = '#ffffff';
          ctx.strokeText(line, x, y);
        }
        ctx.fillStyle = el.color;
        ctx.fillText(line, x, y);
        if (el.underline) {
          const tw = ctx.measureText(line).width;
          const ux = el.align === 'right' ? x - tw : el.align === 'left' ? x : x - tw / 2;
          ctx.fillRect(ux, y + el.fontSize * 0.62, tw, Math.max(2, el.fontSize / 18));
        }
      });
      try { (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px'; } catch { /* noop */ }
    }
    ctx.restore();
  }

  const format = opts.format ?? 'png';
  if (format === 'jpeg' && doc.bg === TRANSPARENT && !doc.gradient && !doc.bgImage) {
    // JPG has no alpha: composite on white so it does not turn black.
    const flat = document.createElement('canvas');
    flat.width = canvas.width; flat.height = canvas.height;
    const fctx = flat.getContext('2d');
    if (fctx) {
      fctx.fillStyle = '#ffffff'; fctx.fillRect(0, 0, flat.width, flat.height);
      fctx.drawImage(canvas, 0, 0);
      return new Promise((resolve, reject) =>
        flat.toBlob((b) => (b ? resolve(b) : reject(new Error('jpg failed'))),
          'image/jpeg', opts.quality ?? 0.92));
    }
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('export failed'))),
      format === 'jpeg' ? 'image/jpeg' : 'image/png', opts.quality ?? 0.92));
}
const renderPng = (doc: Doc) => renderImage(doc);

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
  startDist: number; startAngle: number; snapshot: string; snapshotEls?: El[];
}


/** Editable template library — original sample wording, one per category. */
type TplKey = 'tplIslamicPoster' | 'tplIslamicQuote' | 'tplDurood' | 'tplHadith'
  | 'tplInvitation' | 'tplMilad' | 'tplWedding' | 'tplBirthday' | 'tplPoetry'
  | 'tplMotivational' | 'tplBusiness' | 'tplSocial' | 'tplEvent';
const TEMPLATE_LIB: {
  key: TplKey; size: PageSizeKey; bg: string; gradient?: [string, string];
  border: BorderStyle; borderColor: string; sticker: string;
  title: string; body: string; titleColor: string;
}[] = [
  { key: 'tplIslamicPoster', size: 'portraitPost', bg: '#14532d', gradient: ['#052e16', '#15803d'], border: 'islamic', borderColor: '#f59e0b', sticker: '🕌', title: 'بسم اللہ الرحمن الرحیم', body: 'اللہ تعالیٰ ہم سب کو ایمان، صحت اور سکون عطا فرمائے۔ آمین۔', titleColor: '#fef3c7' },
  { key: 'tplIslamicQuote', size: 'post', bg: '#fffbeb', border: 'elegant', borderColor: '#b45309', sticker: '🌙', title: 'حکمت کی بات', body: 'صبر اور شکر، دونوں ہی مومن کی پہچان ہیں۔', titleColor: '#92400e' },
  { key: 'tplDurood', size: 'post', bg: '#f0fdf4', gradient: ['#f0fdf4', '#bbf7d0'], border: 'islamic', borderColor: '#15803d', sticker: '🤲', title: 'درود و سلام', body: 'اللّٰھم صلِّ علیٰ محمدٍ و علیٰ آلِ محمد\nاے اللہ! ہمارے دلوں کو نور سے بھر دے۔ آمین۔', titleColor: '#14532d' },
  { key: 'tplHadith', size: 'portraitPost', bg: '#eff6ff', border: 'simple', borderColor: '#1d4ed8', sticker: '📿', title: 'فرمانِ نبوی ﷺ', body: 'تم میں بہترین وہ ہے جو دوسروں کے لیے بہترین ہو۔\n(مفہوم)', titleColor: '#1e3a8a' },
  { key: 'tplInvitation', size: 'invite', bg: '#fdf2f8', border: 'wedding', borderColor: '#be123c', sticker: '💐', title: 'دعوت نامہ', body: 'محترم جناب!\nآپ کو ہماری تقریب میں شرکت کی دعوت دی جاتی ہے۔\nتاریخ: ______  وقت: ______\nمقام: ______', titleColor: '#881337' },
  { key: 'tplMilad', size: 'portraitPost', bg: '#14532d', gradient: ['#14532d', '#052e16'], border: 'islamic', borderColor: '#f59e0b', sticker: '✨', title: 'محفلِ میلاد', body: 'آپ سب کو محفلِ میلاد میں شرکت کی دعوت ہے۔\nتاریخ: ______  وقت: ______\nمقام: ______', titleColor: '#fef3c7' },
  { key: 'tplWedding', size: 'invite', bg: '#fffbeb', border: 'wedding', borderColor: '#b45309', sticker: '💍', title: 'شادی مبارک', body: 'دلہا: ______\nدلہن: ______\nتاریخ: ______\nآپ کی آمد ہمارے لیے باعثِ مسرت ہوگی۔', titleColor: '#92400e' },
  { key: 'tplBirthday', size: 'post', bg: '#fdf2f8', gradient: ['#fdf2f8', '#fbcfe8'], border: 'floral', borderColor: '#db2777', sticker: '🎂', title: 'سالگرہ مبارک!', body: 'پیارے ______\nاللہ آپ کو لمبی، صحت مند اور خوشحال زندگی عطا فرمائے۔', titleColor: '#9d174d' },
  { key: 'tplPoetry', size: 'portraitPost', bg: '#111827', border: 'elegant', borderColor: '#f59e0b', sticker: '🌙', title: 'غزل', body: 'دل کی دنیا میں چراغاں سا ہوا ہے شاید\nکوئی یادوں کے دریچے سے گزر آیا ہے', titleColor: '#fde68a' },
  { key: 'tplMotivational', size: 'post', bg: '#eff6ff', gradient: ['#dbeafe', '#93c5fd'], border: 'simple', borderColor: '#1d4ed8', sticker: '⭐', title: 'حوصلہ رکھو', body: 'مشکل وقت ہمیشہ نہیں رہتا،\nمگر حوصلہ رکھنے والے ہمیشہ رہتے ہیں۔', titleColor: '#1e3a8a' },
  { key: 'tplBusiness', size: 'landscape', bg: '#ffffff', border: 'simple', borderColor: '#15803d', sticker: '📞', title: 'ہماری دکان', body: 'معیاری سامان، مناسب قیمت\nرابطہ: ______\nپتہ: ______', titleColor: '#14532d' },
  { key: 'tplSocial', size: 'post', bg: '#581c87', gradient: ['#581c87', '#db2777'], border: 'none', borderColor: '#ffffff', sticker: '✨', title: 'آج کی بات', body: 'اپنی بات یہاں لکھیں اور سب کے ساتھ بانٹیں۔', titleColor: '#ffffff' },
  { key: 'tplEvent', size: 'landscape', bg: '#7f1d1d', gradient: ['#7f1d1d', '#b45309'], border: 'golden', borderColor: '#f59e0b', sticker: '🎉', title: 'عظیم الشان تقریب', body: 'تاریخ: ______  وقت: ______\nمقام: ______\nتمام احباب کو شرکت کی دعوت ہے۔', titleColor: '#fef3c7' },
];

function buildTemplate(tpl: (typeof TEMPLATE_LIB)[number]): Doc {
  const base: Doc = {
    size: tpl.size, bg: tpl.bg, gradient: tpl.gradient ?? null, bgImage: null,
    border: tpl.border, borderColor: tpl.borderColor, paperStyle: 'plain', elements: [],
  };
  const page = pageOf(base);
  const dark = tpl.titleColor === '#ffffff' || tpl.titleColor === '#fef3c7' || tpl.titleColor === '#fde68a';
  const title = textEl({
    text: tpl.title, x: 90, y: page.h * 0.16, w: 820, fontSize: 92, bold: true,
    color: tpl.titleColor,
  });
  const body = textEl({
    text: tpl.body, x: 110, y: page.h * 0.42, w: 780, fontSize: 56,
    color: dark ? '#ffffff' : '#1f2937',
  });
  const sticker: StickerEl = {
    id: uid(), kind: 'sticker', sticker: tpl.sticker, w: 170, h: 170,
    x: (page.w - 170) / 2, y: page.h * 0.05, rotation: 0, opacity: 1,
  };
  const divider: StickerEl = {
    id: uid(), kind: 'sticker', sticker: '❋ ❋ ❋', w: 420, h: 90,
    x: (page.w - 420) / 2, y: page.h * 0.86, rotation: 0, opacity: 0.9,
  };
  return { ...base, elements: [sticker, title, { ...body, ...autoFitPatch(body, page) }, divider] };
}

export default function UrduDesigner({ ctx }: { ctx: Ctx }) {
  const { t } = ctx;
  const { askDelete, confirmModal } = useConfirmDelete(t);
  const [doc, setDoc] = useState<Doc>(loadDoc);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [past, setPast] = useState<string[]>([]);
  const [future, setFuture] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [palette, setPalette] = useState<'shapes' | 'stickers' | null>(null);
  const [stickerCat, setStickerCat] = useState(0);
  // Two main sections only: Create (home + editor) and My Designs.
  const [screen, setScreen] = useState<'home' | 'editor'>('home');
  const [tab, setTab] = useState<'create' | 'mine'>('create');
  const [designs, setDesigns] = useState<SavedDesign[]>([]);
  const [designsError, setDesignsError] = useState(false);
  const [designsLoading, setDesignsLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [listView, setListView] = useState(false);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [designTitle, setDesignTitle] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error' | 'local'>('idle');
  const [linkCopied, setLinkCopied] = useState(false);
  const copyDesignerLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}#urdu-designer`;
    try {
      if (navigator.share) { await navigator.share({ title: t.urduDesigner, url }); return; }
      throw new Error('no share');
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        setLinkCopied(true);
        setTimeout(() => setLinkCopied(false), 2500);
      } catch { window.prompt(t.copyDesignerLink, url); }
    }
  };
  const [showLayers, setShowLayers] = useState(false);
  const [showTools, setShowTools] = useState(() => typeof window === 'undefined' || window.innerWidth > 640);
  const [showRulers, setShowRulers] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [showGuides, setShowGuides] = useState(true);
  const [multiSel, setMultiSel] = useState<string[]>([]);
  const [exportWidth, setExportWidth] = useState(2480);
  const bgFileRef = useRef<HTMLInputElement>(null);
  const clipboardRef = useRef<El | null>(null);
  const lastSavedRef = useRef('');
  const savingRef = useRef(false);
  const [tableEditId, setTableEditId] = useState<string | null>(null);
  const [editCells, setEditCells] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  // Selected-element controls: collapsed to a one-row bottom bar; only one
  // small panel (font/size/colour/place/more) opens above it at a time, so
  // the settings never cover the whole canvas.
  const [toolPanel, setToolPanel] =
    useState<null | 'font' | 'size' | 'colour' | 'place' | 'more' | 'crop'>(null);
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

  const page = pageOf(doc);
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
  }, [screen]);
  // When a panel opens/closes the viewport height changes; at fit zoom the
  // whole page must be visible from its top, never scrolled/clipped.
  useEffect(() => {
    if (zoom <= 1) viewRef.current?.scrollTo({ top: 0, left: 0 });
  }, [toolPanel, selectedId, zoom]);
  const fitScale = Math.min(viewSize.w / page.w, viewSize.h / page.h);
  const scale = Math.max(0.05, fitScale * zoom);

  // Draft auto-save (images are compressed on upload; ignore quota errors).
  useEffect(() => {
    const timer = setTimeout(() => {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(doc)); } catch { /* full */ }
    }, 400);
    return () => clearTimeout(timer);
  }, [doc]);

  const loadDesigns = async () => {
    const local = readLocalDesigns();
    if (!supabase) { setDesigns(local); return; }
    try {
      const { data: auth } = await supabase.auth.getSession();
      if (!auth.session) { setDesigns(local); setDesignsError(false); return; }
      setDesignsLoading(true);
      const { data, error } = await supabase.from('urdu_designs')
        .select('id,title,thumbnail,data,created_at,updated_at')
        .order('updated_at', { ascending: false }).limit(100);
      if (error) { setDesigns(local); setDesignsError(true); return; }
      setDesignsError(false);
      const cloud = (data ?? []) as SavedDesign[];
      setDesigns([...cloud, ...local].sort(
        (a, b) => b.updated_at.localeCompare(a.updated_at)));
    } catch {
      // Offline / network failure: local designs still work.
      setDesigns(local); setDesignsError(true);
    } finally { setDesignsLoading(false); }
  };
  useEffect(() => { void loadDesigns(); }, []);

  const openEditor = (next: Doc, id: string | null, title: string) => {
    setDoc(normalizeDoc(next));
    setCurrentId(id);
    setDesignTitle(title);
    setSelectedId(null); setPast([]); setFuture([]); setZoom(1);
    setSaveState('idle');
    lastSavedRef.current = JSON.stringify({ doc: normalizeDoc(next), title });
    setScreen('editor');
  };
  const createNew = (size: PageSizeKey = 'portraitPost') =>
    openEditor({ ...DEFAULT_DOC, size, elements: [] }, null, '');
  const openDesign = (row: SavedDesign) =>
    openEditor(row.data?.doc ?? DEFAULT_DOC, row.id, row.title);

  const saveDesign = async (quiet = false): Promise<boolean> => {
    if (savingRef.current) return false; // autosave + manual save must not race
    savingRef.current = true;
    setSaveState('saving');
    try {
      // A broken thumbnail must never block saving the design itself.
      let thumbnail: string | null = null;
      try {
        const thumbBlob = await renderImage(docRef.current, { format: 'jpeg', width: 360, quality: 0.72 });
        thumbnail = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(thumbBlob);
        });
      } catch { thumbnail = null; }
      const payload = {
        title: designTitle.trim() || t.untitledDesign,
        data: { version: 1, doc: docRef.current },
        thumbnail,
        updated_at: new Date().toISOString(),
      };
      const saveLocal = () => {
        const now = new Date().toISOString();
        const list = readLocalDesigns();
        const existing = currentId?.startsWith('local-')
          ? list.find((d) => d.id === currentId) : undefined;
        const row: SavedDesign = {
          id: existing?.id ?? `local-${uid()}`,
          title: payload.title, thumbnail, local: true,
          data: payload.data,
          created_at: existing?.created_at ?? now, updated_at: now,
        };
        writeLocalDesigns([row, ...list.filter((d) => d.id !== row.id)]);
        setCurrentId(row.id);
        lastSavedRef.current = JSON.stringify({ doc: docRef.current, title: payload.title });
        setSaveState('local');
        void loadDesigns();
        return true;
      };
      if (!supabase) return saveLocal();
      const { data: auth } = await supabase.auth.getSession();
      if (!auth.session || currentId?.startsWith('local-')) return saveLocal();
      try {
        if (currentId) {
          const { error } = await supabase.from('urdu_designs')
            .update(payload).eq('id', currentId);
          if (error) throw error;
        } else {
          const { data, error } = await supabase.from('urdu_designs')
            .insert(payload).select('id').single();
          if (error) throw error;
          setCurrentId((data as { id: string }).id);
        }
      } catch {
        // Cloud unavailable (e.g. table not created yet): keep it on device.
        return saveLocal();
      }
      lastSavedRef.current = JSON.stringify({ doc: docRef.current, title: payload.title });
      setSaveState('saved');
      void loadDesigns();
      return true;
    } catch {
      setSaveState('error');
      if (!quiet) setFailed(true);
      return false;
    } finally { savingRef.current = false; }
  };
  // Autosave an already-saved design (local draft always backs it up).
  useEffect(() => {
    if (!currentId || screen !== 'editor') return;
    if (JSON.stringify({ doc, title: designTitle.trim() || t.untitledDesign }) === lastSavedRef.current) return;
    const timer = setTimeout(() => { void saveDesign(true); }, 3000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, designTitle, currentId, screen]);

  const duplicateDesign = async (row: SavedDesign) => {
    if (row.local) {
      const now = new Date().toISOString();
      writeLocalDesigns([{ ...row, id: `local-${uid()}`, title: `${row.title} (2)`,
        created_at: now, updated_at: now }, ...readLocalDesigns()]);
      void loadDesigns(); return;
    }
    if (!supabase) return;
    const { error } = await supabase.from('urdu_designs').insert({
      title: `${row.title} (2)`, data: row.data, thumbnail: row.thumbnail,
    });
    if (error) setDesignsError(true); else void loadDesigns();
  };
  const renameDesign = async (row: SavedDesign) => {
    const title = window.prompt(t.designTitle, row.title)?.trim();
    if (!title) return;
    if (row.local) {
      writeLocalDesigns(readLocalDesigns().map((d) => d.id === row.id
        ? { ...d, title, updated_at: new Date().toISOString() } : d));
      void loadDesigns(); return;
    }
    if (!supabase) return;
    const { error } = await supabase.from('urdu_designs')
      .update({ title, updated_at: new Date().toISOString() }).eq('id', row.id);
    if (error) setDesignsError(true); else void loadDesigns();
  };
  const deleteDesign = (row: SavedDesign) =>
    askDelete(t.confirmDeleteDesign, async () => {
    if (row.local) {
      writeLocalDesigns(readLocalDesigns().filter((d) => d.id !== row.id));
      if (currentId === row.id) setCurrentId(null);
      void loadDesigns(); return;
    }
    if (!supabase) return;
    const { error } = await supabase.from('urdu_designs').delete().eq('id', row.id);
    if (error) setDesignsError(true);
    else {
      if (currentId === row.id) setCurrentId(null);
      void loadDesigns();
    }
    }, row.title);
  const downloadDesign = async (row: SavedDesign) => {
    try {
      const blob = await renderImage(normalizeDoc(row.data?.doc ?? DEFAULT_DOC),
        { format: 'png', width: 2480 });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `${row.title || 'urdu-designer'}.png`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch { setDesignsError(true); }
  };

  const pushHistory = (snapshot: string) => {
    setPast((p) => [...p.slice(-49), snapshot]);
    setFuture([]);
  };
  /** Apply a change as one undoable step. */
  const commit = (next: Doc) => { pushHistory(JSON.stringify(docRef.current)); setDoc(next); };
  const patchDoc = (patch: Partial<Doc>) => commit({ ...docRef.current, ...patch });
  /** Live doc change (colour picker / custom size typing); one undo step
   *  is recorded by endBurst on blur/pointer-up, not per keystroke. */
  const livePatchDoc = (patch: Partial<Doc>) => {
    if (!burstSnapshot.current) burstSnapshot.current = JSON.stringify(docRef.current);
    setDoc((d) => ({ ...d, ...patch }));
  };
  const patchEl = (id: string, patch: ElPatch) =>
    commit({
      ...docRef.current,
      elements: docRef.current.elements.map((e) =>
        e.id === id ? keepOnPage({ ...e, ...patch } as El, pageOf(docRef.current)) : e),
    });
  /** Live change during a slider drag; history is recorded once at the end. */
  const livePatchEl = (id: string, patch: ElPatch) => {
    if (!burstSnapshot.current) burstSnapshot.current = JSON.stringify(docRef.current);
    setDoc((d) => ({
      ...d,
      elements: d.elements.map((e) =>
        e.id === id ? keepOnPage({ ...e, ...patch } as El, pageOf(d)) : e),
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
    patchEl(el.id, { rows: r, cols: c, cells, h: Math.round(el.h * r / el.rows) });
    if (tableEditId === el.id) setEditCells(cells);
  };

  const [uploadError, setUploadError] = useState('');
  const validImage = (file: File): boolean => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setUploadError(t.invalidImage); return false;
    }
    if (file.size > 15 * 1024 * 1024) { setUploadError(t.imageTooLarge); return false; }
    setUploadError(''); return true;
  };
  const addImage = async (file: File) => {
    if (!validImage(file)) return;
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      // Cap size + compress so localStorage draft stays small; PNG keeps
      // its transparency instead of turning black through JPEG.
      const maxDim = 1200;
      const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * ratio);
      c.height = Math.round(img.naturalHeight * ratio);
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
      const src = file.type === 'image/png'
        ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.85);
      // Fit inside the page even for very tall/wide photos.
      const fit = Math.min(520 / img.naturalWidth, (page.h - 160) / img.naturalHeight, 1);
      const w = Math.max(80, Math.round(img.naturalWidth * fit));
      const h = Math.max(80, Math.round(img.naturalHeight * fit));
      const el: ImageEl = {
        id: uid(), kind: 'image', src, w, h,
        x: (page.w - w) / 2, y: Math.max(60, (page.h - h) / 2),
        rotation: 0, opacity: 1,
      };
      commit({ ...docRef.current, elements: [...docRef.current.elements, el] });
      setSelectedId(el.id);
    } catch { setUploadError(t.invalidImage); } finally { URL.revokeObjectURL(url); }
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
    const copy = clampCentre({
      ...el, id: uid(), x: el.x + 40, y: el.y + 40,
      ...(el.kind === 'table' ? { cells: [...el.cells] } : {}),
    } as El, page);
    commit({ ...doc, elements: [...doc.elements, copy] });
    setSelectedId(copy.id);
  };
  /** Split one big text box into one element per visible line, stacked in
   *  place with the same settings, so a single line/word can be moved and
   *  enlarged on its own. Uses the wrapped lines the user actually sees. */
  const splitLines = (el: TextEl) => {
    const lines = wrapLines(el).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) return;
    let nextY = el.y;
    const pieces: El[] = lines.map((line) => {
      const piece: TextEl = { ...el, id: uid(), text: line, rotation: 0, y: nextY };
      nextY += elHeight(piece);
      return piece;
    });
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
    const clamped = clampCentre({ ...el, ...patch } as El, page);
    patchEl(el.id, { x: clamped.x, y: clamped.y });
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

  const moveLayer = (id: string, to: 'front' | 'back') => {
    const el = doc.elements.find((e) => e.id === id);
    if (!el) return;
    const rest = doc.elements.filter((e) => e.id !== id);
    commit({ ...doc, elements: to === 'front' ? [...rest, el] : [el, ...rest] });
  };
  const copyEl = (el: El) => {
    clipboardRef.current = JSON.parse(JSON.stringify(el)) as El;
  };
  const pasteEl = () => {
    const src = clipboardRef.current;
    if (!src) return;
    const copy = clampCentre({ ...src, id: uid(), x: src.x + 40, y: src.y + 40, locked: false, hidden: false } as El, page);
    commit({ ...docRef.current, elements: [...docRef.current.elements, copy] });
    setSelectedId(copy.id);
  };
  /** Align/distribute the multi-selected layers (layers panel checkboxes). */
  const alignMulti = (where: 'left' | 'centreX' | 'right' | 'top' | 'middleY' | 'bottom' | 'distribute') => {
    const els = doc.elements.filter((e) => multiSel.includes(e.id));
    if (els.length < 2) return;
    const minX = Math.min(...els.map((e) => e.x));
    const maxX = Math.max(...els.map((e) => e.x + e.w));
    const minY = Math.min(...els.map((e) => e.y));
    const maxY = Math.max(...els.map((e) => e.y + elHeight(e)));
    let elements = doc.elements;
    if (where === 'distribute' && els.length > 2) {
      const sorted = [...els].sort((a, b) => a.x - b.x);
      const step = (maxX - minX) / (sorted.length - 1);
      const pos = new Map(sorted.map((e, i) => [e.id, minX + step * i - e.w / 2]));
      elements = elements.map((e) => pos.has(e.id) ? { ...e, x: pos.get(e.id) } as El : e);
    } else {
      elements = elements.map((e) => {
        if (!multiSel.includes(e.id)) return e;
        const h = elHeight(e);
        const patch: ElPatch =
          where === 'left' ? { x: minX }
          : where === 'right' ? { x: maxX - e.w }
          : where === 'centreX' ? { x: (minX + maxX) / 2 - e.w / 2 }
          : where === 'top' ? { y: minY }
          : where === 'bottom' ? { y: maxY - h }
          : { y: (minY + maxY) / 2 - h / 2 };
        return { ...e, ...patch } as El;
      });
    }
    commit({ ...doc, elements });
  };
  const setGroup = (group: boolean) => {
    if (multiSel.length < 2 && group) return;
    const gid = group ? uid() : undefined;
    commit({
      ...doc,
      elements: doc.elements.map((e) =>
        multiSel.includes(e.id) ? { ...e, groupId: gid } as El : e),
    });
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
      let nx = Math.min(page.w - orig.w / 2, Math.max(-orig.w / 2, orig.x + dx));
      const moveH = elHeight(orig);
      let ny = Math.min(page.h - moveH / 2, Math.max(-moveH / 2, orig.y + dy));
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
    setDoc((d) => {
      if (drag.mode === 'move' && orig.groupId && patch.x !== undefined && patch.y !== undefined) {
        const gdx = patch.x - orig.x; const gdy = patch.y - orig.y;
        const snapshotEls = drag.snapshotEls ?? (drag.snapshotEls = (JSON.parse(drag.snapshot) as Doc).elements);
        return {
          ...d,
          elements: d.elements.map((el) => {
            if (el.groupId !== orig.groupId) return el;
            const o = snapshotEls.find((x) => x.id === el.id);
            return o ? { ...el, x: o.x + gdx, y: o.y + gdy } as El : el;
          }),
        };
      }
      return {
        ...d,
        elements: d.elements.map((el) => (el.id === drag.id ? { ...el, ...patch } as El : el)),
      };
    });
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
  const downloadBlob = (blob: Blob, name = 'urdu-designer.png') => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  const download = async (format: 'png' | 'jpeg' = 'png') => {
    if (busy) return;
    setBusy(true); setFailed(false);
    try {
      const blob = await renderImage(doc, { format, width: exportWidth });
      downloadBlob(blob, `urdu-designer.${format === 'jpeg' ? 'jpg' : 'png'}`);
    } catch { setFailed(true); } finally { setBusy(false); }
  };
  const share = async () => {
    if (busy) return;
    setBusy(true); setFailed(false);
    try {
      const blob = await renderImage(doc, { format: 'png', width: exportWidth });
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

  const sizeLabel = (key: PageSizeKey) => ({
    a4: t.sizeA4, a5: 'A5', letter: 'Letter', square: t.sizeSquare,
    post: t.sizePost, portraitPost: t.sizePortraitPost, story: t.sizeStory,
    landscape: t.sizeLandscape, invite: t.sizeInvite, custom: t.sizeCustom,
    '16:9': '16:9', '9:16': '9:16', '4:3': '4:3',
  }[key]);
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
    line: t.shapeLine, star: t.shapeStar, triangle: t.shapeTriangle,
    arrow: t.shapeArrow, hexagon: t.shapeHexagon,
  }[key]);
  const elLabel = (el: El) => el.name?.trim() || (
    el.kind === 'text' ? (el.text.split('\n')[0].slice(0, 24) || t.addText)
    : el.kind === 'image' ? t.galleryPic
    : el.kind === 'shape' ? shapeLabel(el.shape)
    : el.kind === 'sticker' ? el.sticker : t.addTable);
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
    : toolPanel === 'crop' ? t.crop
    : toolPanel === 'more' ? t.more : '';


  // ---------- Designer home: CREATE | MY DESIGNS only ----------
  if (screen === 'home') {
    const q = search.trim().toLowerCase();
    const visible = designs.filter((d) => !q || d.title.toLowerCase().includes(q));
    const fmtDay = (iso: string) => {
      try { return new Date(iso).toLocaleDateString(); } catch { return ''; }
    };
    const designCard = (row: SavedDesign) => (
      <div key={row.id} className={`overflow-hidden rounded-2xl bg-white shadow-sm ${listView ? 'flex items-center gap-3 p-2' : ''}`}>
        {row.thumbnail
          ? <img src={row.thumbnail} alt="" className={listView ? 'h-16 w-16 shrink-0 rounded-lg object-cover' : 'h-36 w-full object-cover'} />
          : <div className={`flex items-center justify-center bg-green-50 text-3xl ${listView ? 'h-16 w-16 shrink-0 rounded-lg' : 'h-36 w-full'}`}>🎨</div>}
        <div className="min-w-0 flex-1 p-2.5">
          <p className="truncate text-sm font-bold text-slate-800">{row.title}</p>
          <p className="text-[11px] text-slate-500">
            {t.createdOn}: {fmtDay(row.created_at)} · {t.lastModified}: {fmtDay(row.updated_at)}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            <button type="button" className="rounded-lg bg-green-700 px-2.5 py-1.5 text-xs font-bold text-white"
              onClick={() => openDesign(row)}>{t.openDesign}</button>
            <button type="button" aria-label={t.renameDesign} className="rounded-lg bg-green-50 px-2 py-1.5 text-green-800"
              onClick={() => void renameDesign(row)}><Pencil size={14} /></button>
            <button type="button" aria-label={t.duplicate} className="rounded-lg bg-green-50 px-2 py-1.5 text-green-800"
              onClick={() => void duplicateDesign(row)}><Copy size={14} /></button>
            <button type="button" aria-label={t.downloadImage} className="rounded-lg bg-green-50 px-2 py-1.5 text-green-800"
              onClick={() => void downloadDesign(row)}><Download size={14} /></button>
            <button type="button" aria-label={t.delete} className="rounded-lg bg-red-50 px-2 py-1.5 text-red-600"
              onClick={() => void deleteDesign(row)}><Trash2 size={14} /></button>
          </div>
        </div>
      </div>
    );
    return (
      <div className="mx-auto max-w-3xl space-y-4 pb-28">
      {confirmModal}
        <div className="flex items-center gap-3 rounded-3xl bg-gradient-to-l from-green-800 to-green-600 p-4 text-white shadow">
          <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="" className="h-14 w-14 rounded-2xl bg-white/90 p-1" />
          <div className="min-w-0">
            <h2 className="text-xl font-extrabold" style={{ fontFamily: NASTALIQ, lineHeight: 1.9 }}>{t.urduDesigner}</h2>
            <p className="text-xs text-green-100">{t.publicDesignerNote}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white p-1.5 shadow-sm" role="tablist">
          {([['create', t.createTab], ['mine', t.myDesigns]] as const).map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key}
              className={`min-h-11 rounded-xl text-sm font-bold ${tab === key ? 'bg-green-700 text-white' : 'text-slate-700'}`}
              onClick={() => setTab(key)}>{label}</button>
          ))}
        </div>

        {tab === 'create' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Btn onClick={() => createNew()}><Plus size={17} />{t.createNewDesign}</Btn>
              {doc.elements.length > 0 && (
                <Btn variant="soft" onClick={() => setScreen('editor')}>
                  <FolderOpen size={16} />{t.continueDesign}
                </Btn>
              )}
              <Btn variant="soft" onClick={() => void copyDesignerLink()}>
                <Share2 size={16} />{linkCopied ? t.linkCopied : t.copyDesignerLink}
              </Btn>
            </div>
            <div>
              <label>{t.pageSize}</label>
              <div className="flex flex-wrap gap-1.5" dir="ltr">
                {SIZE_ORDER.filter((k) => k !== 'custom').map((key) => (
                  <button key={key} type="button" onClick={() => createNew(key)}
                    className="rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm">
                    {sizeLabel(key)}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label>{t.templatesLibrary}</label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {TEMPLATE_LIB.map((tpl) => (
                  <button key={tpl.key} type="button"
                    className="rounded-2xl p-3 text-start shadow-sm"
                    style={{
                      background: tpl.gradient
                        ? `linear-gradient(135deg, ${tpl.gradient[0]}, ${tpl.gradient[1]})` : tpl.bg,
                      color: tpl.titleColor,
                    }}
                    onClick={() => openEditor(buildTemplate(tpl), null, t[tpl.key])}>
                    <span className="block text-2xl">{tpl.sticker}</span>
                    <span dir="rtl" className="mt-1 block font-bold"
                      style={{ fontFamily: NASTALIQ, lineHeight: 2 }}>{tpl.title}</span>
                    <span className="block text-[11px] font-semibold opacity-90">{t[tpl.key]}</span>
                  </button>
                ))}
              </div>
            <p className="mt-1 text-xs text-slate-500">{t.designerTemplateHint}</p>
            </div>
            {designs.length > 0 && (
              <div>
                <label>{t.recentDesigns}</label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {designs.slice(0, 6).map(designCard)}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="relative flex-1">
                <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={search} onChange={(e) => setSearch(e.target.value)}
                  placeholder={t.searchDesigns} className="!ps-9" aria-label={t.searchDesigns} />
              </span>
              <button type="button" aria-label={t.gridView}
                className={`flex h-11 w-11 items-center justify-center rounded-lg shadow-sm ${!listView ? 'bg-green-700 text-white' : 'bg-white text-slate-700'}`}
                onClick={() => setListView(false)}><LayoutGrid size={18} /></button>
              <button type="button" aria-label={t.listView}
                className={`flex h-11 w-11 items-center justify-center rounded-lg shadow-sm ${listView ? 'bg-green-700 text-white' : 'bg-white text-slate-700'}`}
                onClick={() => setListView(true)}><List size={18} /></button>
            </div>
            {designsLoading && <p className="text-center text-sm text-slate-500">{t.saving}</p>}
            {designsError && (
              <p className="rounded-xl bg-amber-50 p-3 text-center text-xs font-semibold text-amber-800">
                {t.designsLoadFailed}
              </p>
            )}
            {!designsLoading && visible.length === 0 ? (
              <div className="rounded-3xl bg-white p-8 text-center shadow-sm">
                <p className="text-4xl">🎨</p>
                <p className="mt-2 text-sm font-semibold text-slate-600">{t.noDesigns}</p>
                <div className="mt-3 flex justify-center">
                  <Btn onClick={() => createNew()}><Plus size={16} />{t.createNewDesign}</Btn>
                </div>
              </div>
            ) : (
              <div className={listView ? 'space-y-2' : 'grid grid-cols-2 gap-2 sm:grid-cols-3'}>
                {visible.map(designCard)}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  const anyOverflow = doc.elements.some((e) => overflowsPage(e, page));
  return (
    <div className={fullScreen
      ? `fixed inset-0 z-50 space-y-2 overflow-y-auto bg-green-50 p-2 ${selected ? 'pb-64' : 'pb-28'}`
      : `mx-auto max-w-3xl space-y-3 ${selected ? 'pb-64' : 'pb-28'}`}>
      {/* Top actions: sticky under the app header so Add text is always
          reachable without scrolling back past the canvas. */}
      <div className={`sticky z-30 space-y-2 rounded-2xl bg-green-50/95 p-2 shadow-sm backdrop-blur ${fullScreen ? 'top-0' : 'top-[60px] lg:top-4'}`}>
       <div className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1" dir="ltr">
        <Btn onClick={addText}><Type size={16} />{t.addText}</Btn>
        <Btn variant="soft" onClick={() => fileRef.current?.click()}>
          <ImagePlus size={16} />{t.galleryPic}
        </Btn>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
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
        <button type="button" className={`${toolBtn} ${showTools ? '!bg-green-700 !text-white' : ''}`}
          aria-expanded={showTools} onClick={() => setShowTools(!showTools)}>
          <MoreHorizontal size={17} />{t.more}
        </button>
       </div>
       {showTools && !palette && (<>
       {/* All expanded tools in ONE horizontally scrolling row, so the
           sticky header is at most 2 compact rows on a phone. */}
       <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1" dir="ltr">
        <button type="button" className={toolBtn} onClick={() => { setScreen('home'); void loadDesigns(); }}>
          <Home size={17} />{t.backToDesigner}
        </button>
        <input value={designTitle} onChange={(e) => setDesignTitle(e.target.value)}
          placeholder={t.untitledDesign} aria-label={t.designTitle}
          className="!w-36 shrink-0 !py-2 text-sm font-semibold" />
        <Btn onClick={() => void saveDesign()} disabled={saveState === 'saving'}>
          <Save size={16} />{saveState === 'saving' ? t.saving : t.saveDesign}
        </Btn>
        {saveState === 'saved' && <span className="shrink-0 whitespace-nowrap text-xs font-bold text-green-700">✓ {t.savedDesign}</span>}
        {saveState === 'local' && <span className="shrink-0 whitespace-nowrap text-xs font-bold text-green-700">✓ {t.savedOnDevice}</span>}
        {saveState === 'error' && <span className="shrink-0 whitespace-nowrap text-xs font-bold text-red-600">{t.saveFailed}</span>}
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
        <Btn variant={palette === 'shapes' ? 'primary' : 'soft'}
          onClick={() => setPalette(palette === 'shapes' ? null : 'shapes')}>
          <Shapes size={16} />{t.shapes}
        </Btn>
        <Btn variant={palette === 'stickers' ? 'primary' : 'soft'}
          onClick={() => setPalette(palette === 'stickers' ? null : 'stickers')}>
          <Smile size={16} />{t.stickers}
        </Btn>
        <Btn variant="soft" onClick={addTable}><Table2 size={16} />{t.addTable}</Btn>
        <Btn variant={showLayers ? 'primary' : 'soft'} onClick={() => setShowLayers(!showLayers)}>
          <Layers size={16} />{t.layers}
        </Btn>
        <button type="button" className={`${toolBtn} ${showRulers ? '!bg-green-700 !text-white' : ''}`}
          onClick={() => setShowRulers(!showRulers)}><Ruler size={16} />{t.rulers}</button>
        <button type="button" className={`${toolBtn} ${showGrid ? '!bg-green-700 !text-white' : ''}`}
          onClick={() => setShowGrid(!showGrid)}><Grid3x3 size={16} />{t.gridGuides}</button>
        <button type="button" className={`${toolBtn} ${showGuides ? '!bg-green-700 !text-white' : ''}`}
          onClick={() => setShowGuides(!showGuides)}><Move size={16} />{t.alignGuides}</button>
       </div>
       </>)}
       {showTools && palette === 'shapes' && (
        <div className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1" dir="ltr">
          <button type="button" className={toolBtn} aria-label={t.close}
            onClick={() => setPalette(null)}><X size={17} />{t.close}</button>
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
       {showTools && palette === 'stickers' && (
        <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1" dir="ltr">
          <button type="button" className={toolBtn} aria-label={t.close}
            onClick={() => setPalette(null)}><X size={17} />{t.close}</button>
          <div className="flex flex-nowrap gap-1.5">
            {STICKER_CATS.map((cat, i) => (
              <button key={cat.key} type="button"
                className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-bold shadow-sm ${stickerCat === i ? 'bg-green-700 text-white' : 'bg-white text-slate-700'}`}
                onClick={() => setStickerCat(i)}>{t[cat.key]}</button>
            ))}
          </div>
          <div className="flex flex-nowrap gap-1.5" dir="ltr">
          {STICKER_CATS[stickerCat].items.map((sticker) => (
            <button key={sticker} type="button" aria-label={sticker}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white text-2xl shadow-sm active:bg-green-50"
              onClick={() => addSticker(sticker)}>
              {sticker}
            </button>
          ))}
          </div>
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
        className={`w-full scroll-mt-[150px] overflow-auto rounded-xl bg-slate-200/60 lg:scroll-mt-28 ${
          fullScreen
            ? (selected ? (toolPanel ? 'h-[40dvh]' : 'h-[50dvh]') : 'h-[64dvh]')
            : (selected ? (toolPanel ? 'h-[38dvh]' : 'h-[46dvh]') : 'h-[56dvh]')}`}>
       {/* m-auto on the page = safe centring: when the page is taller than
           the viewport (zoom/stale size) its top stays reachable instead
           of being clipped above the scroll origin. */}
       <div className="flex min-h-full min-w-full p-1">
      <div ref={wrapRef} dir="ltr"
        className="relative m-auto shrink-0 select-none overflow-hidden shadow-md"
        style={{ width: page.w * scale, height: page.h * scale }}
        onPointerDown={() => setSelectedId(null)}
        onPointerMove={onDragMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}>
        {/* Background layers match export order: solid/gradient (with
            opacity), paper lines, then background image. Previously the
            paper CSS replaced the gradient and opacity was ignored. */}
        <div className="pointer-events-none absolute inset-0" style={{
          ...(doc.gradient
            ? { backgroundImage: `linear-gradient(135deg, ${doc.gradient[0]}, ${doc.gradient[1]})` }
            : doc.bg === TRANSPARENT ? CHECKERBOARD : { backgroundColor: doc.bg }),
          opacity: doc.bg === TRANSPARENT && !doc.gradient ? 1 : (doc.bgOpacity ?? 1),
        }} />
        <div className="pointer-events-none absolute inset-0"
          style={paperStyleCss(doc.paperStyle ?? 'plain', scale)} />
        {doc.bgImage && (
          <img src={doc.bgImage} alt="" draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            style={{ opacity: doc.bgOpacity ?? 1 }} />
        )}
        {showGrid && (
          <div className="pointer-events-none absolute inset-0" style={{
            backgroundImage: 'repeating-linear-gradient(to right, rgba(21,128,61,0.18) 0 1px, transparent 1px 10%), repeating-linear-gradient(to bottom, rgba(21,128,61,0.18) 0 1px, transparent 1px 10%)',
          }} />
        )}
        {showGuides && (
          <>
            <div className="pointer-events-none absolute bottom-0 top-0 border-l border-dashed border-green-600/50" style={{ left: '50%' }} />
            <div className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-green-600/50" style={{ top: '50%' }} />
          </>
        )}
        {showRulers && (
          <>
            <div className="pointer-events-none absolute left-0 right-0 top-0 flex justify-between bg-white/70 px-1 text-[8px] font-bold text-slate-500" dir="ltr">
              {[0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000].map((n) => <span key={n}>{n}</span>)}
            </div>
            <div className="pointer-events-none absolute bottom-0 left-0 top-0 flex flex-col justify-between bg-white/70 px-0.5 text-[8px] font-bold text-slate-500" dir="ltr">
              {Array.from({ length: 11 }, (_, i) => <span key={i}>{Math.round(page.h * i / 10)}</span>)}
            </div>
          </>
        )}
        {doc.border !== 'none' && (
          <>
            {/* Frame inset matches the exported PNG (38 units), instead of
                a CSS border on the page edge that export never drew. */}
            <div className="pointer-events-none absolute" style={{
              inset: 38 * scale,
              border: `${Math.max(1.5, (doc.border === 'simple' ? 5 : doc.border === 'golden' ? 10 : 3.5) * scale)}px solid ${doc.border === 'golden' ? '#b45309' : doc.borderColor}`,
            }} />
            {['double', 'decorative', 'islamic', 'elegant', 'floral', 'golden', 'wedding'].includes(doc.border) && (
              <div className="pointer-events-none absolute" style={{
                inset: 53 * scale,
                border: `${Math.max(1, 1.8 * scale)}px solid ${doc.borderColor}`,
              }} />
            )}
            {['decorative', 'islamic', 'wedding', 'floral'].includes(doc.border)
              && (['top-0 left-0 border-t-4 border-l-4', 'top-0 right-0 border-t-4 border-r-4',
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

        {doc.elements.filter((el) => !el.hidden).map((el) => {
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
                pointerEvents: el.locked ? 'none' : 'auto',
              }}
              onPointerDown={(e) => startDrag(e, el, 'move')}
              onDoubleClick={() => {
                if (el.kind === 'text') { setEditingId(el.id); setEditText(el.text); }
                if (el.kind === 'table') { setTableEditId(el.id); setEditCells([...el.cells]); }
              }}>
              {el.kind === 'image' ? (
                <div className="pointer-events-none relative h-full w-full overflow-hidden"
                  style={{
                    border: el.borderWidth ? `${Math.max(1, el.borderWidth * scale)}px solid ${el.borderColor ?? '#14532d'}` : undefined,
                    boxShadow: el.shadow ? '0 10px 24px rgba(0,0,0,0.4)' : undefined,
                    boxSizing: 'border-box',
                  }}>
                  <img src={el.src} alt="" draggable={false}
                    className="absolute max-w-none object-fill"
                    style={(() => {
                      const c = el.crop ?? { l: 0, t: 0, r: 0, b: 0 };
                      const fw = 1 - c.l - c.r; const fh = 1 - c.t - c.b;
                      return {
                        width: `${100 / fw}%`, height: `${100 / fh}%`,
                        left: `${-c.l / fw * 100}%`, top: `${-c.t / fh * 100}%`,
                        transform: `scale(${el.flipH ? -1 : 1}, ${el.flipV ? -1 : 1})`,
                      };
                    })()} />
                </div>
              ) : el.kind === 'shape' ? (
                ['star', 'triangle', 'arrow', 'hexagon'].includes(el.shape) ? (
                  <svg className="pointer-events-none h-full w-full"
                    viewBox={`0 0 ${el.w} ${h}`} preserveAspectRatio="none" aria-hidden>
                    <polygon fill={el.fill}
                      stroke={el.strokeWidth ? (el.strokeColor ?? '#111827') : undefined}
                      strokeWidth={el.strokeWidth ?? 0}
                      points={shapePoints(el.shape, el.w, h).map(([px, py]) => `${px},${py}`).join(' ')} />
                  </svg>
                ) : (
                  <div className="pointer-events-none relative h-full w-full" style={{
                    backgroundColor: el.fill,
                    border: el.strokeWidth ? `${Math.max(1, el.strokeWidth * scale)}px solid ${el.strokeColor ?? '#111827'}` : undefined,
                    boxSizing: 'border-box',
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
                    fontStyle: el.italic ? 'italic' : 'normal',
                    textDecoration: el.underline ? 'underline' : 'none',
                    letterSpacing: (el.letterSpacing ?? 0) * scale,
                    backgroundColor: el.bgColor, padding: el.bgColor ? `${6 * scale}px ${14 * scale}px` : undefined,
                    paddingTop: (textTopPad(el) + (el.bgColor ? 6 : 0)) * scale,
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
        <div className="fixed inset-x-0 bottom-16 z-40 mx-auto w-full max-w-3xl px-2" dir="ltr">
          {toolPanel && (
            <div className="mb-2 max-h-[40dvh] overflow-x-hidden overflow-y-auto rounded-2xl bg-white/95 p-2.5 shadow-xl backdrop-blur">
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
                <div className="grid min-w-0 grid-cols-2 gap-2">
                  {(selected.kind === 'text' || selected.kind === 'table') && (
                    <div>
                      <label className="!text-sm !text-green-900">{t.fontSize}</label>
                      <div className="mb-1 flex items-center gap-2" dir="ltr">
                        <button type="button" className="h-11 w-11 shrink-0 rounded-lg bg-green-100 text-xl font-bold text-green-900"
                          onClick={() => patchEl(selected.id, { fontSize: Math.max(14, Math.round(selected.fontSize) - 1) })}>−</button>
                        <input type="number" min={14} max={220} step={1} value={Math.round(selected.fontSize)}
                          className="!w-16 shrink-0 !bg-white text-center text-lg font-bold !text-slate-900" aria-label={t.fontSize}
                          onChange={(e) => { const v = Number(e.target.value); if (v >= 14 && v <= 220) livePatchEl(selected.id, { fontSize: v }); }}
                          onBlur={endBurst} />
                        <button type="button" className="h-11 w-11 shrink-0 rounded-lg bg-green-100 text-xl font-bold text-green-900"
                          onClick={() => patchEl(selected.id, { fontSize: Math.min(220, Math.round(selected.fontSize) + 1) })}>+</button>
                      </div>
                      <input type="range" min={14} max={220} step={1} value={selected.fontSize}
                        className="h-10 w-full !p-0 accent-green-700"
                        onChange={(e) => livePatchEl(selected.id, { fontSize: Number(e.target.value) })}
                        onPointerUp={endBurst} onBlur={endBurst} />
                      <div className="grid grid-cols-5 gap-1 pb-1" dir="ltr">
                        {[16, 20, 24, 28, 32, 40, 52, 64, 80, 100, 130, 170, 220].map((s) => (
                          <button key={s} type="button"
                            className={`h-9 min-w-0 rounded-lg px-0 text-sm font-bold ${Math.round(selected.fontSize) === s ? 'bg-green-700 text-white' : 'bg-green-50 text-green-900'}`}
                            onClick={() => patchEl(selected.id, { fontSize: s })}>{s}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="min-w-0 space-y-2">
                  {selected.kind === 'text' && (
                    <div>
                      <label className="!text-sm !text-green-900">{t.lineSpacing} %</label>
                      <div className="mb-1 flex items-center gap-2" dir="ltr">
                        <button type="button" className="h-11 w-11 shrink-0 rounded-lg bg-green-100 text-xl font-bold text-green-900"
                          onClick={() => patchEl(selected.id, { lineSpacing: Math.max(0.7, Math.round((selected.lineSpacing ?? 1) * 100 - 5) / 100) })}>−</button>
                        <input type="number" min={70} max={160} step={5} value={Math.round((selected.lineSpacing ?? 1) * 100)}
                          className="!w-16 shrink-0 !bg-white text-center text-lg font-bold !text-slate-900" aria-label={t.lineSpacing}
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
                        className="!w-16 shrink-0 !bg-white text-center text-lg font-bold !text-slate-900" aria-label={t.opacity}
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
                  {selected.kind === 'text' && (
                    <>
                      <label className="mt-2">{t.textBackground}</label>
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button"
                          className={`min-h-11 rounded-lg px-3 text-xs font-bold shadow-sm ${!selected.bgColor ? 'bg-green-700 text-white' : 'bg-white text-slate-700'}`}
                          onClick={() => patchEl(selected.id, { bgColor: undefined })}>{t.noBackground}</button>
                        <Swatches colors={BG_COLORS} value={selected.bgColor ?? ''}
                          onPick={(c) => patchEl(selected.id, { bgColor: c })} />
                      </div>
                    </>
                  )}
                  {selected.kind === 'shape' && (
                    <>
                      <label>{t.fillColour}</label>
                      <Swatches colors={SHAPE_COLORS} value={selected.fill}
                        onPick={(c) => patchEl(selected.id, { fill: c })} />
                      <label className="mt-2">{t.borderColour}</label>
                      <Swatches colors={BORDER_COLORS} value={selected.strokeColor ?? ''}
                        onPick={(c) => patchEl(selected.id, { strokeColor: c, strokeWidth: selected.strokeWidth || 6 })} />
                    </>
                  )}
                  {selected.kind === 'image' && (
                    <>
                      <label>{t.imageBorder}</label>
                      <Swatches colors={BORDER_COLORS} value={selected.borderColor ?? ''}
                        onPick={(c) => patchEl(selected.id, { borderColor: c, borderWidth: selected.borderWidth || 6 })} />
                    </>
                  )}
                </div>
              )}

              {toolPanel === 'crop' && selected.kind === 'image' && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {([['l', t.cropLeft], ['r', t.cropRight], ['t', t.cropTop], ['b', t.cropBottom]] as const)
                    .map(([side, label]) => {
                      const crop = selected.crop ?? { l: 0, t: 0, r: 0, b: 0 };
                      return (
                        <div key={side}>
                          <label>{label} ({Math.round(crop[side] * 100)}%)</label>
                          <input type="range" min={0} max={45} step={1} value={crop[side] * 100}
                            className="h-10 w-full !p-0 accent-green-700"
                            onChange={(e) => livePatchEl(selected.id,
                              { crop: { ...crop, [side]: Number(e.target.value) / 100 } })}
                            onPointerUp={endBurst} onBlur={endBurst} />
                        </div>
                      );
                    })}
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
                  {selected.kind === 'text' && (
                    <>
                      <button type="button" aria-label={t.italic}
                        className={`${toolBtn} ${selected.italic ? '!bg-green-700 !text-white' : ''}`}
                        onClick={() => patchEl(selected.id, { italic: !selected.italic })}>
                        <Italic size={17} />{t.italic}
                      </button>
                      <button type="button" aria-label={t.underline}
                        className={`${toolBtn} ${selected.underline ? '!bg-green-700 !text-white' : ''}`}
                        onClick={() => patchEl(selected.id, { underline: !selected.underline })}>
                        <Underline size={17} />{t.underline}
                      </button>
                      <span className="flex items-center gap-1 rounded-lg bg-white px-1.5 py-1 shadow-sm">
                        <span className="text-[11px] font-semibold text-slate-700">
                          {t.letterSpacing} {selected.letterSpacing ?? 0}
                        </span>
                        <button type="button" aria-label={`${t.letterSpacing} -`}
                          className="flex h-10 w-10 items-center justify-center rounded-md bg-green-50 text-green-800"
                          onClick={() => patchEl(selected.id, { letterSpacing: Math.max(0, (selected.letterSpacing ?? 0) - 1) })}>
                          <Minus size={14} /></button>
                        <button type="button" aria-label={`${t.letterSpacing} +`}
                          className="flex h-10 w-10 items-center justify-center rounded-md bg-green-50 text-green-800"
                          onClick={() => patchEl(selected.id, { letterSpacing: Math.min(20, (selected.letterSpacing ?? 0) + 1) })}>
                          <Plus size={14} /></button>
                      </span>
                    </>
                  )}
                  {selected.kind === 'image' && (
                    <>
                      <button type="button" className={toolBtn}
                        onClick={() => patchEl(selected.id, { flipH: !selected.flipH })}>
                        <FlipHorizontal2 size={17} />{t.flipHorizontal}
                      </button>
                      <button type="button" className={toolBtn}
                        onClick={() => patchEl(selected.id, { flipV: !selected.flipV })}>
                        <FlipVertical2 size={17} />{t.flipVertical}
                      </button>
                      <button type="button" className={toolBtn} onClick={() => togglePanel('crop')}>
                        <Scissors size={17} />{t.crop}
                      </button>
                      <button type="button" aria-label={t.shadow}
                        className={`${toolBtn} ${selected.shadow ? '!bg-green-700 !text-white' : ''}`}
                        onClick={() => patchEl(selected.id, { shadow: !selected.shadow })}>
                        <Type size={17} className="opacity-50" />{t.shadow}
                      </button>
                      <span className="flex items-center gap-1 rounded-lg bg-white px-1.5 py-1 shadow-sm">
                        <span className="text-[11px] font-semibold text-slate-700">
                          {t.borderWidth} {selected.borderWidth ?? 0}
                        </span>
                        <button type="button" aria-label={`${t.borderWidth} -`}
                          className="flex h-10 w-10 items-center justify-center rounded-md bg-green-50 text-green-800"
                          onClick={() => patchEl(selected.id, { borderWidth: Math.max(0, (selected.borderWidth ?? 0) - 2) })}>
                          <Minus size={14} /></button>
                        <button type="button" aria-label={`${t.borderWidth} +`}
                          className="flex h-10 w-10 items-center justify-center rounded-md bg-green-50 text-green-800"
                          onClick={() => patchEl(selected.id, { borderWidth: Math.min(40, (selected.borderWidth ?? 0) + 2) })}>
                          <Plus size={14} /></button>
                      </span>
                    </>
                  )}
                  {selected.kind === 'shape' && (
                    <span className="flex items-center gap-1 rounded-lg bg-white px-1.5 py-1 shadow-sm">
                      <span className="text-[11px] font-semibold text-slate-700">
                        {t.borderWidth} {selected.strokeWidth ?? 0}
                      </span>
                      <button type="button" aria-label={`${t.borderWidth} -`}
                        className="flex h-10 w-10 items-center justify-center rounded-md bg-green-50 text-green-800"
                        onClick={() => patchEl(selected.id, { strokeWidth: Math.max(0, (selected.strokeWidth ?? 0) - 2) })}>
                        <Minus size={14} /></button>
                      <button type="button" aria-label={`${t.borderWidth} +`}
                        className="flex h-10 w-10 items-center justify-center rounded-md bg-green-50 text-green-800"
                        onClick={() => patchEl(selected.id, { strokeWidth: Math.min(40, (selected.strokeWidth ?? 0) + 2) })}>
                        <Plus size={14} /></button>
                    </span>
                  )}
                  <button type="button" className={toolBtn} onClick={() => copyEl(selected)}>
                    <Copy size={17} />{t.copyElement}
                  </button>
                  <button type="button" className={toolBtn} onClick={pasteEl}>
                    <Copy size={17} />{t.pasteElement}
                  </button>
                  <button type="button" className={toolBtn} onClick={() => duplicate(selected)}>
                    <Copy size={17} />{t.duplicate}
                  </button>
                  <button type="button" className={toolBtn} onClick={() => moveLayer(selected.id, 'front')}>
                    <BringToFront size={17} />{t.bringToFront}
                  </button>
                  <button type="button" className={toolBtn} onClick={() => moveLayer(selected.id, 'back')}>
                    <SendToBack size={17} />{t.sendToBack}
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
            <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto" dir="ltr">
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
              {(selected.kind === 'text' || selected.kind === 'table' || selected.kind === 'shape' || selected.kind === 'image') && (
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


      {/* Layers panel */}
      {showLayers && (
        <Card className="!p-3">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-bold text-green-900">{t.layers}</span>
            <span className="flex-1" />
            <button type="button" className={toolBtn}
              onClick={() => setMultiSel(doc.elements.map((e) => e.id))}>{t.selectAll}</button>
            <button type="button" className={toolBtn} disabled={multiSel.length < 2}
              onClick={() => setGroup(true)}>{t.groupElements}</button>
            <button type="button" className={toolBtn} disabled={!multiSel.length}
              onClick={() => setGroup(false)}>{t.ungroupElements}</button>
          </div>
          {multiSel.length >= 2 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {([['left', t.alignLeft], ['centreX', t.alignCenter], ['right', t.alignRight],
                ['top', t.placeTop], ['middleY', t.placeMiddle], ['bottom', t.placeBottom],
                ['distribute', t.distribute]] as const).map(([where, label]) => (
                <button key={where} type="button" className={toolBtn}
                  onClick={() => alignMulti(where)}>{label}</button>
              ))}
            </div>
          )}
          {doc.elements.length === 0
            ? <p className="text-center text-xs text-slate-500">{t.designerEmptyHint}</p>
            : (
              <ul className="max-h-[40vh] space-y-1 overflow-y-auto">
                {[...doc.elements].reverse().map((el) => (
                  <li key={el.id}
                    className={`flex items-center gap-1 rounded-lg px-2 py-1.5 ${el.id === selectedId ? 'bg-green-100' : 'bg-white shadow-sm'}`}>
                    <input type="checkbox" className="!w-5 shrink-0" aria-label={elLabel(el)}
                      checked={multiSel.includes(el.id)}
                      onChange={(e) => setMultiSel((m) => e.target.checked
                        ? [...m, el.id] : m.filter((x) => x !== el.id))} />
                    <button type="button" className="min-w-0 flex-1 truncate text-start text-xs font-semibold text-slate-700"
                      onClick={() => { if (!el.locked) setSelectedId(el.id); }}>
                      {el.groupId ? '⛓ ' : ''}{elLabel(el)}
                    </button>
                    {el.id === selectedId && (
                      <input value={el.name ?? ''} placeholder={t.layerName} aria-label={t.layerName}
                        className="!w-24 !py-1 text-xs"
                        onChange={(e) => livePatchEl(el.id, { name: e.target.value })}
                        onBlur={endBurst} />
                    )}
                    <button type="button" aria-label={t.bringForward} className="rounded-md bg-green-50 p-2 text-green-800"
                      onClick={() => reorder(el.id, 1)}><BringToFront size={14} /></button>
                    <button type="button" aria-label={t.sendBackward} className="rounded-md bg-green-50 p-2 text-green-800"
                      onClick={() => reorder(el.id, -1)}><SendToBack size={14} /></button>
                    <button type="button" aria-label={el.hidden ? t.showLayer : t.hideLayer}
                      className="rounded-md bg-green-50 p-2 text-green-800"
                      onClick={() => { patchEl(el.id, { hidden: !el.hidden }); if (!el.hidden && selectedId === el.id) setSelectedId(null); }}>
                      {el.hidden ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                    <button type="button" aria-label={el.locked ? t.unlockLayer : t.lockLayer}
                      className="rounded-md bg-green-50 p-2 text-green-800"
                      onClick={() => patchEl(el.id, { locked: !el.locked })}>
                      {el.locked ? <Lock size={14} /> : <LockOpen size={14} />}
                    </button>
                    <button type="button" aria-label={t.delete} className="rounded-md bg-red-50 p-2 text-red-600"
                      onClick={() => removeEl(el.id)}><Trash2 size={14} /></button>
                  </li>
                ))}
              </ul>
            )}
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
          {doc.size === 'custom' && (
            <div className="flex items-end gap-2" dir="ltr">
              <span className="flex-1">
                <label>{t.widthPx}</label>
                <input type="number" min={100} max={8000} value={doc.customW ?? 1080}
                  onChange={(e) => livePatchDoc({ customW: Math.min(8000, Math.max(100, Number(e.target.value) || 1080)) })} onBlur={endBurst} />
              </span>
              <span className="flex-1">
                <label>{t.heightPx}</label>
                <input type="number" min={100} max={8000} value={doc.customH ?? 1080}
                  onChange={(e) => livePatchDoc({ customH: Math.min(8000, Math.max(100, Number(e.target.value) || 1080)) })} onBlur={endBurst} />
              </span>
            </div>
          )}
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
                <Swatches colors={BG_COLORS} value={doc.bg} onPick={(c) => patchDoc({ bg: c, gradient: null })} />
                <button type="button" aria-label={t.transparentBg}
                  onClick={() => patchDoc({ bg: TRANSPARENT, gradient: null, bgImage: null })}
                  style={CHECKERBOARD}
                  className={`h-11 w-11 rounded-full border-2 shadow-sm transition ${
                    doc.bg === TRANSPARENT
                      ? 'scale-110 border-green-700 ring-2 ring-green-200' : 'border-slate-300'}`} />
                <span className="text-xs font-semibold text-slate-600">{t.transparentBg}</span>
              </div>
            </div>
            <div>
              <label>{t.gradientBg}</label>
              <div className="flex flex-wrap gap-2">
                {GRADIENTS.map(([a, b]) => (
                  <button key={a + b} type="button" aria-label={`${a} ${b}`}
                    style={{ background: `linear-gradient(135deg, ${a}, ${b})` }}
                    className={`h-11 w-11 rounded-full border-2 shadow-sm ${doc.gradient?.[0] === a && doc.gradient?.[1] === b ? 'scale-110 border-green-700 ring-2 ring-green-200' : 'border-slate-300'}`}
                    onClick={() => patchDoc({ gradient: [a, b] })} />
                ))}
                <label className="flex h-11 items-center gap-1 rounded-lg bg-white px-2 text-xs font-semibold text-slate-700 shadow-sm">
                  {t.customColour}
                  <input type="color" className="!w-9 !border-0 !p-0" aria-label={t.customColour}
                    value={doc.bg.startsWith('#') ? doc.bg : '#ffffff'}
                    onChange={(e) => livePatchDoc({ bg: e.target.value, gradient: null })} onBlur={endBurst} />
                </label>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Btn variant="soft" onClick={() => bgFileRef.current?.click()}>
                  <ImagePlus size={15} />{t.bgImage}
                </Btn>
                <input ref={bgFileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f || !validImage(f)) return;
                    void (async () => {
                      try {
                        const url = URL.createObjectURL(f);
                        const img = await loadImage(url);
                        URL.revokeObjectURL(url);
                        const ratio = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
                        const c = document.createElement('canvas');
                        c.width = Math.round(img.naturalWidth * ratio);
                        c.height = Math.round(img.naturalHeight * ratio);
                        c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
                        patchDoc({ bgImage: c.toDataURL('image/jpeg', 0.85) });
                      } catch { setUploadError(t.invalidImage); }
                    })();
                  }} />
                {(doc.gradient || doc.bgImage) && (
                  <Btn variant="ghost" onClick={() => patchDoc({ gradient: null, bgImage: null })}>
                    <Eraser size={15} />{t.removeBg}
                  </Btn>
                )}
              </div>
              <label className="mt-2">{t.bgOpacity} ({Math.round((doc.bgOpacity ?? 1) * 100)}%)</label>
              <input type="range" min={10} max={100} value={(doc.bgOpacity ?? 1) * 100}
                className="h-10 w-full !p-0 accent-green-700"
                onChange={(e) => {
                  if (!burstSnapshot.current) burstSnapshot.current = JSON.stringify(docRef.current);
                  setDoc((d) => ({ ...d, bgOpacity: Number(e.target.value) / 100 }));
                }}
                onPointerUp={endBurst} onBlur={endBurst} />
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
                <option value="islamic">{t.frameIslamic}</option>
                <option value="elegant">{t.frameElegant}</option>
                <option value="floral">{t.frameFloral}</option>
                <option value="golden">{t.frameGolden}</option>
                <option value="wedding">{t.frameWedding}</option>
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
      <div className="flex flex-wrap items-end justify-center gap-2 pb-2">
        <span>
          <label>{t.exportWidth}</label>
          <span className="flex gap-1" dir="ltr">
            {[1240, 2480].map((w) => (
              <button key={w} type="button"
                className={`min-h-11 rounded-lg px-3 text-sm font-bold shadow-sm ${exportWidth === w ? 'bg-green-700 text-white' : 'bg-white text-slate-700'}`}
                onClick={() => setExportWidth(w)}>{w}{w === 2480 ? ` (${t.highRes})` : ''}</button>
            ))}
            <input type="number" min={200} max={6000} step={10} value={exportWidth}
              className="!w-24 text-center font-bold" aria-label={t.exportWidth}
              onChange={(e) => setExportWidth(Math.min(6000, Math.max(200, Number(e.target.value) || 1240)))} />
          </span>
        </span>
        <Btn disabled={!doc.elements.length || busy} onClick={() => void download('png')}>
          <Download size={16} />{t.downloadPng}
        </Btn>
        <Btn variant="soft" disabled={!doc.elements.length || busy} onClick={() => void download('jpeg')}>
          <Download size={16} />{t.downloadJpg}
        </Btn>
        <Btn variant="soft" disabled={!doc.elements.length || busy} onClick={share}>
          <Share2 size={16} />{t.share}
        </Btn>
        <Btn variant="soft" disabled={!doc.elements.length || busy} onClick={print}>
          <Printer size={16} />{t.print} A4
        </Btn>
      </div>
      {failed && <p className="text-center text-xs text-red-600">{t.error}</p>}
      {uploadError && <p className="text-center text-xs font-semibold text-red-600">{uploadError}</p>}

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
