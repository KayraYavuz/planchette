import { CorruptFileError, hasExtension, readAscii, u16le } from '../core/bytes';
import type { AnsiResult, Bytes, FormatHandler, Region, Resurrection } from '../core/types';

export interface Sauce {
  title: string;
  author: string;
  group: string;
  date: string;
  width: number;
  lines: number;
  iceColors: boolean;
  font: string;
  comments: string[];
  /** Byte offset where the SAUCE block (including comments and EOF marker) starts. */
  start: number;
}

/** Read a SAUCE metadata record (the 128-byte trailer used by the ANSI art scene). */
export function readSauce(bytes: Bytes): Sauce | null {
  if (bytes.length < 128) return null;
  const at = bytes.length - 128;
  if (readAscii(bytes, at, 7) !== 'SAUCE00') return null;
  const field = (o: number, n: number) => readAscii(bytes, at + o, n).replace(/\0/g, '').trimEnd();
  const rawDate = field(82, 8);
  const commentCount = bytes[at + 104]!;
  const comments: string[] = [];
  let start = at;
  const comntAt = at - 5 - commentCount * 64;
  if (commentCount > 0 && comntAt >= 0 && readAscii(bytes, comntAt, 5) === 'COMNT') {
    for (let i = 0; i < commentCount; i++) comments.push(readAscii(bytes, comntAt + 5 + i * 64, 64).trimEnd());
    start = comntAt;
  }
  if (start > 0 && bytes[start - 1] === 0x1a) start--;
  return {
    title: field(7, 35),
    author: field(42, 20),
    group: field(62, 20),
    date: /^\d{8}$/.test(rawDate) ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6)}` : rawDate,
    width: u16le(bytes, at + 96),
    lines: u16le(bytes, at + 98),
    iceColors: (bytes[at + 105]! & 1) === 1,
    font: field(106, 22),
    comments,
    start,
  };
}

const MAX_ROWS = 5000;
const ANSI_TO_VGA = [0, 4, 2, 6, 1, 5, 3, 7]; // ANSI colour order → VGA/CGA palette order

/** A small ANSI.SYS terminal emulator that paints into a character grid. */
export function renderAnsi(bytes: Bytes, end: number, columns: number, ice: boolean): AnsiResult {
  const cols = Math.max(1, Math.min(columns, 1000));
  let chars = new Uint8Array(cols * 64).fill(0x20);
  let fg = new Uint8Array(cols * 64).fill(7);
  let bg = new Uint8Array(cols * 64);
  let capacityRows = 64;
  let x = 0;
  let y = 0;
  let maxRow = 0;
  let fgc = 7;
  let bgc = 0;
  let bold = false;
  let blink = false;
  let inverse = false;
  let saved = [0, 0];

  const ensure = (row: number) => {
    if (row >= MAX_ROWS) throw new CorruptFileError(`The artwork is taller than ${MAX_ROWS} lines.`);
    if (row < capacityRows) return;
    let cap = capacityRows;
    while (cap <= row) cap *= 2;
    cap = Math.min(cap, MAX_ROWS);
    const grow = (a: Uint8Array, fill: number) => {
      const n = new Uint8Array(cols * cap).fill(fill);
      n.set(a);
      return n;
    };
    chars = grow(chars, 0x20);
    fg = grow(fg, 7);
    bg = grow(bg, 0);
    capacityRows = cap;
  };
  const put = (code: number) => {
    if (x >= cols) {
      x = 0;
      y++;
    }
    ensure(y);
    const i = y * cols + x;
    let f = fgc + (bold ? 8 : 0);
    let b = bgc + (ice && blink ? 8 : 0);
    if (inverse) [f, b] = [b, f];
    chars[i] = code;
    fg[i] = f;
    bg[i] = b;
    if (y > maxRow) maxRow = y;
    x++;
  };

  for (let i = 0; i < end; i++) {
    const c = bytes[i]!;
    if (c === 0x1a) break;
    if (c === 0x1b && bytes[i + 1] === 0x5b) {
      // CSI: ESC [ params final
      let j = i + 2;
      let params = '';
      while (j < end && j - i < 64 && !(bytes[j]! >= 0x40 && bytes[j]! <= 0x7e)) params += String.fromCharCode(bytes[j++]!);
      if (j >= end) break;
      const final = String.fromCharCode(bytes[j]!);
      i = j;
      if (params.startsWith('?')) continue; // private modes (e.g. ?7h line wrap) – ignore
      const nums = params.split(';').map((p) => (p === '' ? NaN : Number(p)));
      const n1 = Number.isFinite(nums[0]) ? nums[0]! : 1;
      switch (final) {
        case 'm':
          for (const raw of nums.length ? nums : [0]) {
            const p = Number.isFinite(raw) ? raw : 0;
            if (p === 0) {
              fgc = 7;
              bgc = 0;
              bold = blink = inverse = false;
            } else if (p === 1) bold = true;
            else if (p === 5 || p === 6) blink = true;
            else if (p === 7) inverse = true;
            else if (p === 22) bold = false;
            else if (p === 25) blink = false;
            else if (p === 27) inverse = false;
            else if (p >= 30 && p <= 37) fgc = ANSI_TO_VGA[p - 30]!;
            else if (p === 39) fgc = 7;
            else if (p >= 40 && p <= 47) bgc = ANSI_TO_VGA[p - 40]!;
            else if (p === 49) bgc = 0;
            else if (p >= 90 && p <= 97) {
              fgc = ANSI_TO_VGA[p - 90]!;
              bold = true;
            } else if (p >= 100 && p <= 107) {
              bgc = ANSI_TO_VGA[p - 100]!;
              blink = true;
            }
          }
          break;
        case 'A':
          y = Math.max(0, y - n1);
          break;
        case 'B':
          y = Math.min(MAX_ROWS - 1, y + n1);
          break;
        case 'C':
          x = Math.min(cols - 1, x + n1);
          break;
        case 'D':
          x = Math.max(0, x - n1);
          break;
        case 'H':
        case 'f': {
          const row = Number.isFinite(nums[0]) ? nums[0]! : 1;
          const col = Number.isFinite(nums[1]) ? nums[1]! : 1;
          y = Math.max(0, Math.min(MAX_ROWS - 1, row - 1));
          x = Math.max(0, Math.min(cols - 1, col - 1));
          break;
        }
        case 's':
          saved = [x, y];
          break;
        case 'u':
          [x, y] = saved as [number, number];
          break;
        case 'J':
          if (n1 === 2) {
            chars.fill(0x20);
            fg.fill(7);
            bg.fill(0);
            x = y = 0;
          }
          break;
        case 'K': {
          ensure(y);
          for (let k = x; k < cols; k++) {
            chars[y * cols + k] = 0x20;
            bg[y * cols + k] = bgc;
          }
          break;
        }
        default:
          break;
      }
      continue;
    }
    if (c === 0x0d) {
      x = 0;
      continue;
    }
    if (c === 0x0a) {
      y++;
      x = 0;
      ensure(y);
      continue;
    }
    if (c === 0x09) {
      const target = Math.min(cols - 1, (Math.floor(x / 8) + 1) * 8);
      while (x < target) put(0x20);
      continue;
    }
    put(c);
  }
  const rows = Math.max(1, maxRow + 1);
  return {
    kind: 'ansi',
    columns: cols,
    rows,
    chars: chars.slice(0, rows * cols),
    fg: fg.slice(0, rows * cols),
    bg: bg.slice(0, rows * cols),
  };
}

function escapeCount(bytes: Bytes, limit = 65536): number {
  let n = 0;
  const end = Math.min(bytes.length - 1, limit);
  for (let i = 0; i < end; i++) if (bytes[i] === 0x1b && bytes[i + 1] === 0x5b) n++;
  return n;
}

export const ansi: FormatHandler = {
  id: 'ansi',
  name: 'ANSI art (BBS)',
  family: 'art',
  extensions: ['ans', 'nfo', 'diz', 'asc', 'ice'],
  born: 1981,
  died: 1997,
  origin: 'MS-DOS ANSI.SYS & the bulletin board system (BBS) art scene',
  causeOfDeath: 'The World Wide Web replaced dial-up BBSes; the art packs went quiet.',
  epitaph: 'Sixteen colours, 80 columns and a 2400-baud modem were all the canvas it needed.',
  sample: 'kiroween.ans',

  sniff(bytes, ctx) {
    if (readSauce(bytes) && bytes[bytes.length - 128 + 94] === 1) return 0.97; // SAUCE DataType 1 = character
    const escapes = escapeCount(bytes);
    if (escapes >= 8) return hasExtension(ctx.filename, this.extensions) ? 0.95 : 0.85;
    if (escapes >= 1 && hasExtension(ctx.filename, this.extensions)) return 0.8;
    if (hasExtension(ctx.filename, ['nfo', 'diz'])) {
      let high = 0;
      for (let i = 0; i < Math.min(bytes.length, 8192); i++) if (bytes[i]! >= 0xb0 && bytes[i]! <= 0xdf) high++;
      return high > 10 ? 0.75 : 0.4;
    }
    return 0;
  },

  decode(bytes): Resurrection {
    if (!bytes.length) throw new CorruptFileError('The file is empty.');
    const sauce = readSauce(bytes);
    const end = sauce ? sauce.start : bytes.length;
    const columns = sauce && sauce.width > 0 ? sauce.width : 80;
    const grid = renderAnsi(bytes, end, columns, sauce?.iceColors ?? false);
    const regions: Region[] = [{ start: 0, end, label: 'CP437 text & escape codes', tone: 'body' }];
    const meta: [string, string][] = [
      ['Canvas', `${grid.columns} × ${grid.rows} characters`],
      ['Escape sequences', escapeCount(bytes, bytes.length).toLocaleString('en-US')],
    ];
    if (sauce) {
      regions.push({ start: sauce.start, end: bytes.length, label: 'SAUCE metadata record', tone: 'meta' });
      if (sauce.title) meta.unshift(['Title', sauce.title]);
      if (sauce.author) meta.push(['Artist', sauce.author]);
      if (sauce.group) meta.push(['Group', sauce.group]);
      if (sauce.date) meta.push(['Date', sauce.date]);
      if (sauce.font) meta.push(['Font', sauce.font]);
      if (sauce.iceColors) meta.push(['iCE colours', 'yes (16 background colours)']);
      if (sauce.comments.length) meta.push(['Comments', sauce.comments.join(' ')]);
    }
    return { revived: grid, meta, regions, warnings: [] };
  },
};
