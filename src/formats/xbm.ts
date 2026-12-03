import { CorruptFileError, assertImageSize, newRgba } from '../core/bytes';
import type { Bytes, FormatHandler, Resurrection } from '../core/types';

function headText(bytes: Bytes, max = 4096): string {
  let s = '';
  const n = Math.min(bytes.length, max);
  for (let i = 0; i < n; i++) s += String.fromCharCode(bytes[i]!);
  return s;
}

export const xbm: FormatHandler = {
  id: 'xbm',
  name: 'X BitMap (XBM)',
  family: 'image',
  extensions: ['xbm', 'bm', 'bitmap'],
  born: 1985,
  died: 2006,
  origin: 'MIT X Window System (X10 / X11)',
  causeOfDeath: 'Browsers dropped XBM support in the 2000s; icons went colour.',
  epitaph: 'An image that is also C source code. Compile it, or let us see it.',
  sample: 'skull.xbm',

  sniff(bytes) {
    const s = headText(bytes, 2048);
    if (!/#define\s+\S*_?width\s+\d+/.test(s)) return 0;
    return /_bits\s*\[\s*\]/.test(headText(bytes, 8192)) ? 0.97 : 0.6;
  },

  decode(bytes): Resurrection {
    const text = headText(bytes, bytes.length);
    const w = /#define\s+(\S*?)_?width\s+(\d+)/.exec(text);
    const h = /#define\s+\S*?_?height\s+(\d+)/.exec(text);
    if (!w || !h) throw new CorruptFileError('The XBM source has no width/height #define lines.');
    const name = w[1] || 'image';
    const width = Number(w[2]);
    const height = Number(h[1]);
    assertImageSize(width, height);
    const arrayMatch = /(static\s+)?(unsigned\s+)?(char|short)\s+\S+?\s*\[\s*\]\s*=\s*\{/.exec(text);
    if (!arrayMatch) throw new CorruptFileError('The XBM source has no _bits[] array.');
    const x10 = arrayMatch[3] === 'short';
    const bodyStart = arrayMatch.index + arrayMatch[0].length;
    const close = text.indexOf('}', bodyStart);
    const body = text.slice(bodyStart, close < 0 ? text.length : close);
    const values = body
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean)
      .map((v) => {
        const n = /^0x/i.test(v) ? parseInt(v, 16) : parseInt(v, 10);
        if (!Number.isFinite(n)) throw new CorruptFileError(`"${v.slice(0, 12)}" is not a number in the bitmap array.`);
        return n;
      });
    const unitBits = x10 ? 16 : 8;
    const unitsPerRow = Math.ceil(width / unitBits);
    if (values.length < unitsPerRow * height) {
      throw new CorruptFileError(`The bitmap array has ${values.length} values but needs ${unitsPerRow * height}.`);
    }
    const rgba = newRgba(width, height);
    let ink = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const unit = values[y * unitsPerRow + Math.floor(x / unitBits)]!;
        const on = (unit >> (x % unitBits)) & 1; // least-significant bit is the leftmost pixel
        ink += on;
        const p = (y * width + x) * 4;
        const v = on ? 0 : 255;
        rgba[p] = rgba[p + 1] = rgba[p + 2] = v;
        rgba[p + 3] = 255;
      }
    }
    const hot = /#define\s+\S*_x_hot\s+(\d+)[\s\S]*?#define\s+\S*_y_hot\s+(\d+)/.exec(text);
    const meta: [string, string][] = [
      ['C identifier', name],
      ['Dimensions', `${width} × ${height} (1-bit)`],
      ['Dialect', x10 ? 'X10 (16-bit shorts)' : 'X11 (8-bit chars)'],
      ['Ink coverage', `${((ink / (width * height)) * 100).toFixed(1)}%`],
    ];
    if (hot) meta.push(['Cursor hot spot', `${hot[1]}, ${hot[2]}`]);
    return {
      revived: { kind: 'image', width, height, rgba },
      meta,
      regions: [
        { start: 0, end: bodyStart, label: '#define header (C source)', tone: 'header' },
        { start: bodyStart, end: close < 0 ? bytes.length : close + 1, label: 'Hex pixel array', tone: 'body' },
      ],
      warnings: [],
    };
  },
};
