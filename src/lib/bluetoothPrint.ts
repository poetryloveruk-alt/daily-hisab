/**
 * Direct Bluetooth (BLE) thermal slip printing.
 *
 * The slip is rendered to a 384px-wide canvas (58mm at 203dpi) and sent to
 * the printer as a 1-bit ESC/POS raster image. Rendering as an image is
 * deliberate: cheap thermal printers have no Urdu font, so sending raw text
 * bytes would print Urdu as garbage. As pixels, Urdu (and everything else)
 * prints exactly as it looks on screen.
 *
 * Note: Web Bluetooth only reaches Bluetooth Low Energy (BLE) printers.
 * Many cheap thermal printers are Bluetooth Classic (SPP) only and will
 * never appear in the browser's device picker — for those, the normal
 * Print button (via the phone's print service) remains the fallback.
 */

// ---------------------------------------------------------------------------
// Minimal Web Bluetooth typings (not in TS's DOM lib; no extra dependency).
// ---------------------------------------------------------------------------

interface BluetoothCharacteristicProperties {
  write?: boolean;
  writeWithoutResponse?: boolean;
}

interface BluetoothRemoteGATTCharacteristic {
  uuid: string;
  properties: BluetoothCharacteristicProperties;
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
}

interface BluetoothRemoteGATTService {
  uuid: string;
  getCharacteristics(): Promise<BluetoothRemoteGATTCharacteristic[]>;
}

interface BluetoothRemoteGATTServer {
  connected: boolean;
  connect(): Promise<BluetoothRemoteGATTServer>;
  disconnect(): void;
  getPrimaryServices(): Promise<BluetoothRemoteGATTService[]>;
}

interface BluetoothDevice {
  name?: string;
  gatt?: BluetoothRemoteGATTServer;
}

interface BluetoothRequestOptions {
  acceptAllDevices?: boolean;
  optionalServices?: (number | string)[];
}

interface WebBluetooth {
  requestDevice(options: BluetoothRequestOptions): Promise<BluetoothDevice>;
}

function webBluetooth(): WebBluetooth | undefined {
  return (navigator as Navigator & { bluetooth?: WebBluetooth }).bluetooth;
}

export function bluetoothPrintSupported(): boolean {
  return typeof navigator !== 'undefined' && !!webBluetooth()?.requestDevice;
}

// ---------------------------------------------------------------------------
// Errors the UI can tell apart.
// ---------------------------------------------------------------------------

export type BluetoothPrintErrorKind =
  | 'unsupported'   // no Web Bluetooth (iPhone Safari, Firefox, insecure page)
  | 'cancelled'     // user closed the device picker — UI stays quiet
  | 'no-receipt'    // nothing on screen to print
  | 'no-writable'   // connected, but no characteristic we can write to
  | 'failed';       // anything else

export class BluetoothPrintError extends Error {
  readonly kind: BluetoothPrintErrorKind;
  constructor(kind: BluetoothPrintErrorKind, message: string) {
    super(message);
    this.name = 'BluetoothPrintError';
    this.kind = kind;
  }
}

// ---------------------------------------------------------------------------
// Slip layout: receipt text -> wrapped, styled lines.
// ---------------------------------------------------------------------------

const WIDTH = 384;            // 58mm at 203dpi
const PADDING = 12;
const CONTENT_WIDTH = WIDTH - PADDING * 2;
const MAX_HEIGHT = 6000;      // ~75cm of slip; far beyond any real receipt
const FONT_STACK = `'Noto Nastaliq Urdu', 'Segoe UI', Roboto, Arial, sans-serif`;

type LineStyle = 'brand' | 'tagline' | 'title' | 'date' | 'body' | 'total' | 'footer';

interface SlipLine {
  /** Left/start text; for two-column rows this is the label. */
  text: string;
  /** Right/end text for two-column rows (label/value), if any. */
  value?: string;
  style: LineStyle;
  separatorBefore?: boolean;
}

const STYLES: Record<LineStyle, { font: string; lineHeight: number; align: 'center' | 'start' }> = {
  brand:   { font: `800 34px ${FONT_STACK}`, lineHeight: 42, align: 'center' },
  tagline: { font: `400 17px ${FONT_STACK}`, lineHeight: 24, align: 'center' },
  title:   { font: `700 24px ${FONT_STACK}`, lineHeight: 32, align: 'center' },
  date:    { font: `400 17px ${FONT_STACK}`, lineHeight: 24, align: 'center' },
  body:    { font: `400 22px ${FONT_STACK}`, lineHeight: 32, align: 'start' },
  total:   { font: `800 27px ${FONT_STACK}`, lineHeight: 38, align: 'start' },
  footer:  { font: `400 17px ${FONT_STACK}`, lineHeight: 26, align: 'center' },
};

/** Nastaliq glyphs are tall; give Urdu lines extra room so nothing clips. */
function lineHeight(style: LineStyle, rtl: boolean): number {
  const base = STYLES[style].lineHeight;
  return rtl ? Math.round(base * 1.35) : base;
}

/** Split one receipt text line into label/value when it is a two-column row. */
function splitRow(line: string): { text: string; value?: string } {
  const parts = line.split('\t').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) return { text: parts[0], value: parts.slice(1).join(' ') };
  return { text: line };
}

function isTotalLine(line: string): boolean {
  // Note: \b is ASCII-only in JS, so it never matches after an Urdu word.
  return /^(amount|grand total|رقم|مجموعی کل)(?=[\s\t:]|$)/i.test(line.trim());
}

/**
 * Read the open receipt as text lines. A plain innerText of the whole slip
 * breaks each label/value row (a flex row on screen) into two lines, so
 * rows are read as tab-joined pairs and everything else line by line.
 */
function extractReceiptText(element: HTMLElement): string {
  const lines: string[] = [];
  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent?.trim();
      if (text) lines.push(text);
      return;
    }
    if (!(node instanceof HTMLElement) || node.tagName === 'BR' || node.tagName === 'IMG') return;
    const style = getComputedStyle(node);
    if (style.display === 'flex' && style.justifyContent === 'space-between' && node.children.length >= 2) {
      const cells = [...node.children]
        .map((child) => (child as HTMLElement).innerText.trim())
        .filter(Boolean);
      if (cells.length) lines.push(cells.join('\t'));
      return;
    }
    if (node.children.length === 0) {
      const text = node.innerText.trim();
      if (text) lines.push(text);
      return;
    }
    node.childNodes.forEach(walk);
  };
  walk(element);
  // Fall back to the plain text if the structure ever changes unexpectedly.
  return lines.length >= 2 ? lines.join('\n') : element.innerText;
}

/**
 * Turn the receipt's innerText into styled lines. Both the receipt modal and
 * the invoice modal render: Daily Hisab / tagline / title / date, then
 * label-value rows, then the amount/total row, then footer lines.
 */
function layoutLines(rawText: string): SlipLine[] {
  let lines = rawText
    .split('\n')
    .map((l) => l.replace(/\s+\t/g, '\t').replace(/\t\s+/g, '\t').trim())
    .filter(Boolean)
    // The logo's alt text can surface in innerText; it is not slip content.
    .filter((l) => l !== 'Daily Hisab logo');

  const brandAt = lines.indexOf('Daily Hisab');
  if (brandAt > 0) lines = lines.slice(brandAt);
  if (lines.length === 0) {
    throw new BluetoothPrintError('no-receipt', 'Receipt is empty.');
  }

  // Header: brand, tagline, title, date (as many of those as exist).
  const headerStyles: LineStyle[] = ['brand', 'tagline', 'title', 'date'];
  const headerCount = Math.min(4, lines.length);
  const result: SlipLine[] = lines
    .slice(0, headerCount)
    .map((text, i) => ({ text, style: headerStyles[i] }));

  const rest = lines.slice(headerCount);
  // The total is the last amount/total row; everything after it is footer.
  let totalAt = -1;
  rest.forEach((line, i) => { if (isTotalLine(line)) totalAt = i; });

  const body = totalAt >= 0 ? rest.slice(0, totalAt) : rest;
  body.forEach((line, i) => {
    result.push({ ...splitRow(line), style: 'body', separatorBefore: i === 0 });
  });

  if (totalAt >= 0) {
    result.push({ ...splitRow(rest[totalAt]), style: 'total', separatorBefore: true });
    rest.slice(totalAt + 1).forEach((line, i) => {
      result.push({ text: line, style: 'footer', separatorBefore: i === 0 });
    });
  }
  return result;
}

/** Wrap one styled line to the slip width, measuring with its real font. */
function wrapLine(
  ctx: CanvasRenderingContext2D, line: SlipLine,
): SlipLine[] {
  ctx.font = STYLES[line.style].font;
  // Two-column row that fits on one line stays as label + value.
  if (line.value) {
    const fits = ctx.measureText(line.text).width
      + ctx.measureText(line.value).width + 24 <= CONTENT_WIDTH;
    if (fits) return [line];
    // Otherwise stack: label, then value on its own line (still bold via style).
    return [
      ...wrapLine(ctx, { text: line.text, style: line.style, separatorBefore: line.separatorBefore }),
      ...wrapLine(ctx, { text: line.value, style: line.style }),
    ];
  }

  const words = line.text.split(/\s+/).filter(Boolean);
  const wrapped: string[] = [];
  let current = '';
  const pushLongWord = (word: string) => {
    // A single word wider than the slip: break it by characters.
    let chunk = '';
    for (const ch of word) {
      if (chunk && ctx.measureText(chunk + ch).width > CONTENT_WIDTH) {
        wrapped.push(chunk);
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    current = chunk;
  };
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= CONTENT_WIDTH) {
      current = candidate;
    } else {
      if (current) wrapped.push(current);
      current = '';
      if (ctx.measureText(word).width > CONTENT_WIDTH) pushLongWord(word);
      else current = word;
    }
  }
  if (current) wrapped.push(current);
  if (wrapped.length === 0) wrapped.push('');
  return wrapped.map((text, i) => ({
    text, style: line.style, separatorBefore: i === 0 ? line.separatorBefore : undefined,
  }));
}

const SEPARATOR_HEIGHT = 18;

function renderSlip(rawText: string): HTMLCanvasElement {
  const rtl = document.documentElement.lang === 'ur';

  // First pass on a scratch canvas: wrap everything, then size the real one.
  const scratch = document.createElement('canvas').getContext('2d');
  if (!scratch) throw new BluetoothPrintError('failed', 'Canvas is not available.');
  const lines = layoutLines(rawText).flatMap((line) => wrapLine(scratch, line));

  const height = Math.min(
    MAX_HEIGHT,
    16 + lines.reduce(
      (sum, l) => sum + lineHeight(l.style, rtl) + (l.separatorBefore ? SEPARATOR_HEIGHT : 0),
      0,
    ) + 16,
  );

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new BluetoothPrintError('failed', 'Canvas is not available.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, WIDTH, height);
  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#000000';
  ctx.textBaseline = 'middle';
  ctx.direction = rtl ? 'rtl' : 'ltr';

  let y = 16;
  for (const line of lines) {
    if (y > height - 8) break;
    if (line.separatorBefore) {
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(PADDING, y + SEPARATOR_HEIGHT / 2);
      ctx.lineTo(WIDTH - PADDING, y + SEPARATOR_HEIGHT / 2);
      ctx.stroke();
      ctx.restore();
      y += SEPARATOR_HEIGHT;
    }
    const lh = lineHeight(line.style, rtl);
    const midY = y + lh / 2;
    ctx.font = STYLES[line.style].font;
    if (line.value) {
      // Label at the start edge, value at the end edge (mirrored for Urdu).
      ctx.textAlign = rtl ? 'right' : 'left';
      ctx.fillText(line.text, rtl ? WIDTH - PADDING : PADDING, midY);
      ctx.textAlign = rtl ? 'left' : 'right';
      ctx.fillText(line.value, rtl ? PADDING : WIDTH - PADDING, midY);
    } else if (STYLES[line.style].align === 'center') {
      ctx.textAlign = 'center';
      ctx.fillText(line.text, WIDTH / 2, midY);
    } else {
      ctx.textAlign = rtl ? 'right' : 'left';
      ctx.fillText(line.text, rtl ? WIDTH - PADDING : PADDING, midY);
    }
    y += lh;
  }
  return canvas;
}

// ---------------------------------------------------------------------------
// Canvas -> ESC/POS raster bytes.
// ---------------------------------------------------------------------------

const BYTES_PER_ROW = WIDTH / 8; // 48 bytes for 384px
const BAND_ROWS = 128;           // rows per GS v 0 command
const THRESHOLD = 160;           // luminance below this prints as a black dot

function canvasToEscPos(canvas: HTMLCanvasElement): Uint8Array<ArrayBuffer> {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new BluetoothPrintError('failed', 'Canvas is not available.');
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);

  const out: number[] = [0x1b, 0x40]; // ESC @ — initialise printer

  for (let bandStart = 0; bandStart < canvas.height; bandStart += BAND_ROWS) {
    const rows = Math.min(BAND_ROWS, canvas.height - bandStart);
    // GS v 0 m xL xH yL yH — raster bit image, normal density.
    out.push(
      0x1d, 0x76, 0x30, 0x00,
      BYTES_PER_ROW & 0xff, (BYTES_PER_ROW >> 8) & 0xff,
      rows & 0xff, (rows >> 8) & 0xff,
    );
    for (let row = 0; row < rows; row++) {
      const y = bandStart + row;
      for (let byteX = 0; byteX < BYTES_PER_ROW; byteX++) {
        let byte = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = byteX * 8 + bit;
          const i = (y * canvas.width + x) * 4;
          const luminance = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          if (luminance < THRESHOLD) byte |= 0x80 >> bit;
        }
        out.push(byte);
      }
    }
  }

  out.push(0x1b, 0x64, 0x03);       // ESC d 3 — feed 3 lines clear of the head
  out.push(0x1d, 0x56, 0x42, 0x00); // GS V 66 0 — partial cut (ignored if no cutter)
  return new Uint8Array(out);
}

// ---------------------------------------------------------------------------
// BLE connection + chunked write.
// ---------------------------------------------------------------------------

/** Services cheap BLE thermal printers commonly expose. */
const PRINTER_SERVICES: (number | string)[] = [
  0xff00, 0x18f0, 0xffe0, 0xffb0,
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
];

/** Writable characteristics those printers use, best first (short UUID form). */
const PREFERRED_CHARACTERISTICS = [
  'ff02', '2af1', 'ffe1', 'ffb1',
  '49535343-8841-43f4-a8d4-ecbe34729bb3',
];

function characteristicRank(uuid: string): number {
  const u = uuid.toLowerCase();
  const idx = PREFERRED_CHARACTERISTICS.findIndex(
    (p) => u === p || u.startsWith(`0000${p}-`) || u === `0000${p}-0000-1000-8000-00805f9b34fb`,
  );
  return idx === -1 ? PREFERRED_CHARACTERISTICS.length : idx;
}

async function findWritableCharacteristic(
  server: BluetoothRemoteGATTServer,
): Promise<BluetoothRemoteGATTCharacteristic> {
  const services = await server.getPrimaryServices();
  const writable: BluetoothRemoteGATTCharacteristic[] = [];
  for (const service of services) {
    try {
      const characteristics = await service.getCharacteristics();
      for (const c of characteristics) {
        if (c.properties.write || c.properties.writeWithoutResponse) writable.push(c);
      }
    } catch {
      // Some services refuse enumeration; keep looking at the rest.
    }
  }
  if (writable.length === 0) {
    throw new BluetoothPrintError(
      'no-writable',
      'This Bluetooth device has no writable printer characteristic.',
    );
  }
  writable.sort((a, b) => characteristicRank(a.uuid) - characteristicRank(b.uuid));
  return writable[0];
}

const CHUNK_BYTES = 180;
const CHUNK_DELAY_MS = 15;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function writeAll(
  characteristic: BluetoothRemoteGATTCharacteristic, bytes: Uint8Array<ArrayBuffer>,
): Promise<void> {
  const withoutResponse = !!characteristic.properties.writeWithoutResponse
    && !!characteristic.writeValueWithoutResponse;
  for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
    const chunk = bytes.subarray(offset, offset + CHUNK_BYTES);
    if (withoutResponse) {
      await characteristic.writeValueWithoutResponse!(chunk);
    } else {
      await characteristic.writeValue(chunk);
    }
    // Small pause so the printer's buffer can drain; without it cheap
    // printers drop bytes and the slip comes out garbled.
    await sleep(CHUNK_DELAY_MS);
  }
}

/**
 * Print the receipt currently shown in #receipt-print to a BLE thermal
 * printer chosen by the user in the browser's device picker.
 */
export async function printReceiptViaBluetooth(): Promise<void> {
  const bluetooth = webBluetooth();
  if (!bluetooth?.requestDevice) {
    throw new BluetoothPrintError(
      'unsupported',
      'Web Bluetooth is not available in this browser.',
    );
  }

  const element = document.getElementById('receipt-print');
  const text = element ? extractReceiptText(element).trim() : '';
  if (!text) {
    throw new BluetoothPrintError('no-receipt', 'No receipt is open to print.');
  }

  // Render before opening the picker, so a layout problem fails fast and
  // the picker only appears when we are ready to send.
  const bytes = canvasToEscPos(renderSlip(text));

  let device: BluetoothDevice;
  try {
    device = await bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: PRINTER_SERVICES,
    });
  } catch (err) {
    // Closing the picker without choosing throws NotFoundError.
    if (err instanceof Error && (err.name === 'NotFoundError' || err.name === 'AbortError')) {
      throw new BluetoothPrintError('cancelled', 'Device selection was cancelled.');
    }
    throw new BluetoothPrintError(
      'failed',
      err instanceof Error ? err.message : 'Could not open the Bluetooth picker.',
    );
  }

  const server = device.gatt;
  if (!server) {
    throw new BluetoothPrintError('failed', 'This device has no Bluetooth GATT server.');
  }

  try {
    await server.connect();
    const characteristic = await findWritableCharacteristic(server);
    await writeAll(characteristic, bytes);
    await sleep(300); // let the last bytes flush before disconnecting
  } catch (err) {
    if (err instanceof BluetoothPrintError) throw err;
    throw new BluetoothPrintError(
      'failed',
      err instanceof Error ? err.message : 'Bluetooth printing failed.',
    );
  } finally {
    try {
      if (server.connected) server.disconnect();
    } catch {
      // Already disconnected; nothing to clean up.
    }
  }
}
