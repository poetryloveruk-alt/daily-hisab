/**
 * Hand-rolled barcode generation + rendering (no dependency, bundle stays lean).
 *
 * Generated codes are EAN-13 with prefix 200 (GS1 "restricted circulation /
 * in-store" range, meant exactly for shop-printed labels). Rendering supports
 * EAN-13, UPC-A (12 digits) and EAN-8 natively, and falls back to Code 128-B
 * for any other text (e.g. a manually typed manufacturer code), so every
 * stored barcode can be printed as a scannable label.
 */

/** EAN-13 check digit for the first 12 digits. */
export function ean13CheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10;
}

export function isValidEan13(code: string): boolean {
  return /^\d{13}$/.test(code) && ean13CheckDigit(code.slice(0, 12)) === Number(code[12]);
}

/**
 * New in-store EAN-13: 200 + 9 digits + check digit. Retries until the code
 * is not in `taken` (barcodes already on the owner's products).
 */
export function generateEan13(taken: Set<string>): string {
  for (;;) {
    let body = '200';
    while (body.length < 12) {
      body += String(Math.floor(Math.random() * 10));
    }
    const code = body + String(ean13CheckDigit(body));
    if (!taken.has(code)) return code;
  }
}

/** Normalise a scanned/typed code for matching: trim, drop spaces/hyphens. */
export function normalizeBarcode(raw: string): string {
  return raw.trim().replace(/[\s-]/g, '');
}

// ---- EAN encoding tables (L = odd parity, G = even parity, R = right) ----
const L = ['0001101', '0011001', '0010011', '0111101', '0100011',
  '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101',
  '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = ['1110010', '1100110', '1101100', '1000010', '1011100',
  '1001110', '1010000', '1000100', '1001000', '1110100'];
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
  'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

/** 95-module bit string for a 13-digit EAN (check digit recomputed if wrong). */
function ean13Modules(code13: string): string {
  const digits = code13.slice(0, 12) + String(ean13CheckDigit(code13.slice(0, 12)));
  const parity = PARITY[Number(digits[0])];
  let bits = '101';
  for (let i = 1; i <= 6; i++) {
    bits += (parity[i - 1] === 'L' ? L : G)[Number(digits[i])];
  }
  bits += '01010';
  for (let i = 7; i <= 12; i++) bits += R[Number(digits[i])];
  return bits + '101';
}

function ean8Modules(code8: string): string {
  let bits = '101';
  for (let i = 0; i < 4; i++) bits += L[Number(code8[i])];
  bits += '01010';
  for (let i = 4; i < 8; i++) bits += R[Number(code8[i])];
  return bits + '101';
}

// ---- Code 128-B fallback (widths per symbol value 0..106, stop = 106) ----
const C128 = (
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 ' +
  '221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 ' +
  '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 ' +
  '212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 ' +
  '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 ' +
  '231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 ' +
  '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 ' +
  '112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
  '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 ' +
  '214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 ' +
  '114131 311141 411131 211412 211214 211232 2331112'
).split(' ');

function code128Modules(text: string): string {
  const values = [104]; // Start B
  for (const ch of text) {
    const v = ch.charCodeAt(0) - 32;
    values.push(v >= 0 && v <= 94 ? v : 0);
  }
  let checksum = values[0];
  for (let i = 1; i < values.length; i++) checksum += values[i] * i;
  values.push(checksum % 103, 106);
  let bits = '';
  for (const v of values) {
    const widths = C128[v];
    for (let i = 0; i < widths.length; i++) {
      bits += (i % 2 === 0 ? '1' : '0').repeat(Number(widths[i]));
    }
  }
  return bits;
}

/** Module bit string for any stored barcode. */
export function barcodeModules(rawCode: string): string {
  const code = normalizeBarcode(rawCode);
  if (/^\d{13}$/.test(code)) return ean13Modules(code);
  if (/^\d{12}$/.test(code)) return ean13Modules('0' + code); // UPC-A = EAN-13 with leading 0
  if (/^\d{8}$/.test(code)) return ean8Modules(code);
  return code128Modules(code || '0');
}

/**
 * Standalone SVG markup for a barcode with the digits printed underneath.
 * Used for label printing (string) — the React component reuses the same
 * geometry via barcodeModules().
 */
export function barcodeSvgString(rawCode: string, widthMm = 40, heightMm = 16): string {
  const code = normalizeBarcode(rawCode);
  const bits = barcodeModules(code);
  const quiet = 8; // quiet-zone modules each side, scanners need the margin
  const total = bits.length + quiet * 2;
  const barH = 70;
  let rects = '';
  let run = 0;
  for (let i = 0; i <= bits.length; i++) {
    if (bits[i] === '1') { run++; continue; }
    if (run > 0) {
      rects += `<rect x="${quiet + i - run}" y="0" width="${run}" height="${barH}"/>`;
      run = 0;
    }
  }
  const esc = code.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${widthMm}mm" height="${heightMm}mm" ` +
    `viewBox="0 0 ${total} 84" preserveAspectRatio="none" role="img" aria-label="${esc}">` +
    `<rect width="${total}" height="84" fill="#fff"/><g fill="#000">${rects}</g>` +
    `<text x="${total / 2}" y="82" text-anchor="middle" font-family="monospace" ` +
    `font-size="11" letter-spacing="1">${esc}</text></svg>`;
}
