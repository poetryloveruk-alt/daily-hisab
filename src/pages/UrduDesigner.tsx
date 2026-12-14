import { useEffect, useState } from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, Bold, Download, Eraser, Printer, Share2,
} from 'lucide-react';
import type { Ctx } from '../lib/ctx';
import { Btn, Card, Field } from '../components/ui';

type Align = 'right' | 'center' | 'left';
type BorderStyle = 'none' | 'simple' | 'double' | 'decorative';

interface DesignerDraft {
  title: string; body: string;
  bodySize: number; headingSize: number; lineSpacing: number;
  align: Align; bold: boolean;
  textColor: string; bgColor: string;
  borderStyle: BorderStyle; borderColor: string;
}

const STORAGE_KEY = 'dh_urdu_designer_draft';
const NASTALIQ = '"Noto Nastaliq Urdu", "Segoe UI", serif';

const DEFAULTS: DesignerDraft = {
  title: '', body: '',
  bodySize: 26, headingSize: 44, lineSpacing: 2.2,
  align: 'right', bold: false,
  textColor: '#14532d', bgColor: '#ffffff',
  borderStyle: 'decorative', borderColor: '#15803d',
};

const TEXT_COLORS = ['#111827', '#14532d', '#1e3a8a', '#7f1d1d', '#581c87', '#9a3412'];
const BG_COLORS = ['#ffffff', '#fffbeb', '#f0fdf4', '#eff6ff', '#fdf2f8', '#fefce8'];
const BORDER_COLORS = ['#15803d', '#111827', '#b45309', '#1d4ed8', '#be123c', '#7c3aed'];

/** Editable example pages — the user overwrites them with their own words. */
const TEMPLATES: { key: 'tplNotice' | 'tplPriceList' | 'tplThanks'; title: string; body: string }[] = [
  {
    key: 'tplNotice',
    title: 'اہم اطلاع',
    body: 'تمام معزز گاہکوں کو اطلاع دی جاتی ہے کہ دکان بروز جمعہ نماز کے وقت بند رہے گی۔\nآپ کے تعاون کا شکریہ۔',
  },
  {
    key: 'tplPriceList',
    title: 'قیمتوں کی فہرست',
    body: 'چائے کا کپ — ۱۰۰ روپے\nسموسہ — ۵۰ روپے\nپکوڑے (پاؤ) — ۱۵۰ روپے\nکولڈ ڈرنک — ۸۰ روپے',
  },
  {
    key: 'tplThanks',
    title: 'شکریہ',
    body: 'آپ کی آمد اور اعتماد کا دل سے شکریہ۔\nاللہ تعالیٰ آپ کو ہمیشہ خوش رکھے۔ آمین۔',
  },
];

function loadDraft(): DesignerDraft {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<DesignerDraft>) };
  } catch {
    return DEFAULTS;
  }
}

/** Wrap one paragraph into lines that fit maxWidth at the current canvas font. */
function wrapParagraph(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let line = words[0];
  for (const word of words.slice(1)) {
    const candidate = `${line} ${word}`;
    if (ctx.measureText(candidate).width <= maxWidth) line = candidate;
    else { lines.push(line); line = word; }
  }
  lines.push(line);
  return lines;
}

/**
 * Render the designed page to an A4-ratio PNG (1240×1754). Text is drawn with
 * the loaded Nastaliq webfont; if the writing is long, everything shrinks
 * proportionally so nothing silently falls off the page.
 */
async function renderPagePng(d: DesignerDraft): Promise<Blob> {
  await document.fonts.load(`400 40px "Noto Nastaliq Urdu"`);
  await document.fonts.load(`700 40px "Noto Nastaliq Urdu"`);
  await document.fonts.ready;

  const W = 1240; const H = 1754; const MARGIN = 110;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');

  ctx.fillStyle = d.bgColor;
  ctx.fillRect(0, 0, W, H);

  // Border / frame
  ctx.strokeStyle = d.borderColor;
  if (d.borderStyle === 'simple' || d.borderStyle === 'double' || d.borderStyle === 'decorative') {
    ctx.lineWidth = d.borderStyle === 'simple' ? 6 : 4;
    ctx.strokeRect(48, 48, W - 96, H - 96);
  }
  if (d.borderStyle === 'double' || d.borderStyle === 'decorative') {
    ctx.lineWidth = 2;
    ctx.strokeRect(66, 66, W - 132, H - 132);
  }
  if (d.borderStyle === 'decorative') {
    // Corner ornaments: L brackets with a small diamond at each corner.
    ctx.lineWidth = 7;
    ctx.fillStyle = d.borderColor;
    const L = 110; const inset = 48;
    const corners: [number, number, number, number][] = [
      [inset, inset, 1, 1], [W - inset, inset, -1, 1],
      [inset, H - inset, 1, -1], [W - inset, H - inset, -1, -1],
    ];
    for (const [x, y, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x + sx * L, y); ctx.lineTo(x, y); ctx.lineTo(x, y + sy * L);
      ctx.stroke();
      ctx.save();
      ctx.translate(x + sx * 30, y + sy * 30);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-11, -11, 22, 22);
      ctx.restore();
    }
  }

  const weight = d.bold ? 700 : 400;
  const maxWidth = W - MARGIN * 2;
  const top = 150; const bottom = H - 130;
  const title = d.title.trim();
  const paragraphs = d.body.split('\n');

  // Lay out at a scale, shrinking until heading + body fit the page.
  let scale = 2.4; // preview px -> canvas px
  let headingPx = 0; let bodyPx = 0; let lineH = 0;
  let headingLines: string[] = []; let bodyLines: string[] = [];
  for (let attempt = 0; attempt < 40; attempt++) {
    headingPx = d.headingSize * scale;
    bodyPx = d.bodySize * scale;
    lineH = bodyPx * d.lineSpacing;
    ctx.font = `700 ${headingPx}px ${NASTALIQ}`;
    headingLines = title ? wrapParagraph(ctx, title, maxWidth) : [];
    ctx.font = `${weight} ${bodyPx}px ${NASTALIQ}`;
    bodyLines = paragraphs.flatMap((p) => wrapParagraph(ctx, p, maxWidth));
    const headingH = headingLines.length ? headingLines.length * headingPx * 1.9 + 30 : 0;
    if (top + headingH + bodyLines.length * lineH <= bottom || scale <= 0.55) break;
    scale *= 0.94;
  }

  ctx.fillStyle = d.textColor;
  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';
  let y = top;

  if (headingLines.length) {
    ctx.font = `700 ${headingPx}px ${NASTALIQ}`;
    ctx.textAlign = 'center';
    for (const line of headingLines) {
      y += headingPx * 0.95;
      ctx.fillText(line, W / 2, y);
      y += headingPx * 0.95;
    }
    y += 30;
  }

  ctx.font = `${weight} ${bodyPx}px ${NASTALIQ}`;
  ctx.textAlign = d.align;
  const x = d.align === 'right' ? W - MARGIN : d.align === 'left' ? MARGIN : W / 2;
  for (const line of bodyLines) {
    y += lineH / 2;
    if (line) ctx.fillText(line, x, y);
    y += lineH / 2;
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png failed'))), 'image/png'));
}

/** Print only the designed page on A4, keeping its colours and frame. */
function printDesignerPage() {
  const source = document.getElementById('designer-page');
  if (!source) return;
  document.body.dataset.printSize = 'designer';
  let style = document.getElementById('dh-page-size') as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = 'dh-page-size';
    document.head.appendChild(style);
  }
  style.textContent = '@page { size: A4; margin: 10mm; }';
  const clone = source.cloneNode(true) as HTMLElement;
  clone.removeAttribute('id');
  clone.classList.add('dh-designer-clone');
  document.body.appendChild(clone);
  const cleanup = () => {
    delete document.body.dataset.printSize;
    style?.remove();
    clone.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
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

export default function UrduDesigner({ ctx }: { ctx: Ctx }) {
  const { t } = ctx;
  const [draft, setDraft] = useState<DesignerDraft>(loadDraft);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // Keep the design on this device so leaving the page never loses it.
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  }, [draft]);

  const set = (patch: Partial<DesignerDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const hasText = Boolean(draft.title.trim() || draft.body.trim());

  const download = async () => {
    if (busy) return;
    setBusy(true); setFailed(false);
    try {
      const blob = await renderPagePng(draft);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'urdu-designer.png'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch { setFailed(true); } finally { setBusy(false); }
  };

  const share = async () => {
    if (busy) return;
    setBusy(true); setFailed(false);
    try {
      const blob = await renderPagePng(draft);
      const file = new File([blob], 'urdu-designer.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: draft.title.trim() || t.urduDesigner });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'urdu-designer.png'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
    } catch (err) {
      // Cancelling the share sheet is not a failure.
      if (!(err instanceof DOMException && err.name === 'AbortError')) setFailed(true);
    } finally { setBusy(false); }
  };

  const borderCss: Record<BorderStyle, string> = {
    none: 'none',
    simple: `3px solid ${draft.borderColor}`,
    double: `5px double ${draft.borderColor}`,
    decorative: `3px solid ${draft.borderColor}`,
  };
  const alignBtn = (value: Align, Icon: typeof AlignRight, label: string) => (
    <button type="button" aria-label={label} title={label} onClick={() => set({ align: value })}
      className={`rounded-lg px-3 py-2 ${draft.align === value ? 'bg-green-700 text-white' : 'bg-white text-slate-700'}`}>
      <Icon size={17} />
    </button>
  );

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card>
        <div className="space-y-4">
          <div>
            <label>{t.designerTemplates}</label>
            <div className="flex flex-wrap gap-2">
              {TEMPLATES.map((tpl) => (
                <Btn key={tpl.key} variant="soft"
                  onClick={() => set({ title: tpl.title, body: tpl.body })}>
                  {t[tpl.key]}
                </Btn>
              ))}
            </div>
            <p className="mt-1 text-xs text-slate-500">{t.designerTemplateHint}</p>
          </div>

          <Field label={t.designerTitle}>
            <input dir="rtl" value={draft.title} placeholder="اہم اطلاع"
              style={{ fontFamily: NASTALIQ, lineHeight: 2 }}
              onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field label={t.designerBody}>
            <textarea dir="rtl" rows={7} value={draft.body}
              placeholder="یہاں اردو میں لکھیں…"
              style={{ fontFamily: NASTALIQ, fontSize: 18, lineHeight: 2.2 }}
              onChange={(e) => set({ body: e.target.value })} />
          </Field>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={`${t.fontSize} (${draft.bodySize})`}>
              <input type="range" min={16} max={48} step={1} value={draft.bodySize}
                className="!p-0 accent-green-700"
                onChange={(e) => set({ bodySize: Number(e.target.value) })} />
            </Field>
            <Field label={`${t.headingSize} (${draft.headingSize})`}>
              <input type="range" min={28} max={72} step={1} value={draft.headingSize}
                className="!p-0 accent-green-700"
                onChange={(e) => set({ headingSize: Number(e.target.value) })} />
            </Field>
            <Field label={`${t.lineSpacing} (${draft.lineSpacing.toFixed(1)})`}>
              <input type="range" min={1.8} max={3} step={0.1} value={draft.lineSpacing}
                className="!p-0 accent-green-700"
                onChange={(e) => set({ lineSpacing: Number(e.target.value) })} />
            </Field>
          </div>

          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label>{t.alignment}</label>
              <div className="flex overflow-hidden rounded-lg border border-slate-300" dir="ltr">
                {alignBtn('left', AlignLeft, t.alignLeft)}
                {alignBtn('center', AlignCenter, t.alignCenter)}
                {alignBtn('right', AlignRight, t.alignRight)}
              </div>
            </div>
            <Btn variant={draft.bold ? 'primary' : 'ghost'} onClick={() => set({ bold: !draft.bold })}>
              <Bold size={16} />{t.bold}
            </Btn>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div><label>{t.textColour}</label>
              <Swatches colors={TEXT_COLORS} value={draft.textColor} onPick={(c) => set({ textColor: c })} /></div>
            <div><label>{t.pageColour}</label>
              <Swatches colors={BG_COLORS} value={draft.bgColor} onPick={(c) => set({ bgColor: c })} /></div>
            <Field label={t.borderStyle}>
              <select value={draft.borderStyle}
                onChange={(e) => set({ borderStyle: e.target.value as BorderStyle })}>
                <option value="none">{t.borderNone}</option>
                <option value="simple">{t.borderSimple}</option>
                <option value="double">{t.borderDouble}</option>
                <option value="decorative">{t.borderDecorative}</option>
              </select>
            </Field>
            <div><label>{t.borderColour}</label>
              <Swatches colors={BORDER_COLORS} value={draft.borderColor} onPick={(c) => set({ borderColor: c })} /></div>
          </div>

          <Btn variant="ghost" disabled={!hasText}
            onClick={() => set({ title: '', body: '' })}>
            <Eraser size={16} />{t.designerClear}
          </Btn>
        </div>
      </Card>

      <Card>
        <h3 className="mb-3 font-bold">{t.designerPreview}</h3>
        <div id="designer-page" dir="rtl" className="relative mx-auto w-full max-w-[520px] overflow-hidden shadow-sm"
          style={{
            backgroundColor: draft.bgColor, color: draft.textColor,
            border: borderCss[draft.borderStyle],
            minHeight: 520, padding: '36px 30px 44px',
            fontFamily: NASTALIQ,
            WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact',
          }}>
          {draft.borderStyle === 'decorative' && (
            <>
              <div className="pointer-events-none absolute inset-[7px]"
                style={{ border: `1.5px solid ${draft.borderColor}` }} />
              {(['top-0 start-0 border-t-4 border-s-4', 'top-0 end-0 border-t-4 border-e-4',
                'bottom-0 start-0 border-b-4 border-s-4', 'bottom-0 end-0 border-b-4 border-e-4'] as const)
                .map((pos) => (
                  <span key={pos} className={`pointer-events-none absolute h-12 w-12 ${pos}`}
                    style={{ borderColor: draft.borderColor }} />
                ))}
            </>
          )}
          {draft.title.trim() && (
            <div className="relative mb-2 text-center font-bold"
              style={{ fontSize: draft.headingSize, lineHeight: 1.9 }}>
              {draft.title}
            </div>
          )}
          <div className="relative whitespace-pre-wrap break-words"
            style={{
              fontSize: draft.bodySize, lineHeight: draft.lineSpacing,
              textAlign: draft.align, fontWeight: draft.bold ? 700 : 400,
            }}>
            {draft.body.trim() ? draft.body : (
              <span className="text-slate-400" style={{ fontSize: 20 }}>{t.designerHint}</span>
            )}
          </div>
        </div>

        <div className="no-print mt-4 flex flex-wrap justify-center gap-2">
          <Btn disabled={!hasText || busy} onClick={download}>
            <Download size={16} />{t.downloadImage}
          </Btn>
          <Btn variant="soft" disabled={!hasText || busy} onClick={share}>
            <Share2 size={16} />{t.share}
          </Btn>
          <Btn variant="soft" disabled={!hasText} onClick={printDesignerPage}>
            <Printer size={16} />{t.print} A4
          </Btn>
        </div>
        {failed && <p className="mt-2 text-center text-xs text-red-600">{t.error}</p>}
      </Card>
    </div>
  );
}
