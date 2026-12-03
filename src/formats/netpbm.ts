import { CorruptFileError, assertImageSize, newRgba } from '../core/bytes';
import type { Bytes, FormatHandler, Resurrection } from '../core/types';

const NAMES: Record<string, string> = {
  P1: 'PBM bitmap (ASCII)',
  P2: 'PGM greymap (ASCII)',
  P3: 'PPM pixmap (ASCII)',
  P4: 'PBM bitmap (binary)',
  P5: 'PGM greymap (binary)',
  P6: 'PPM pixmap (binary)',
};

const isSpace = (b: number) => b === 0x20 || b === 0x09 || b === 0x0a || b === 0x0d || b === 0x0b || b === 0x0c;

/** Tokeniser for the ASCII header (and ASCII rasters) honouring '#' comments. */
class Tokens {
  pos: number;
  comments: string[] = [];
  constructor(private bytes: Bytes, pos: number) {
    this.pos = pos;
  }
  skipSpace(): void {
    const b = this.bytes;
    while (this.pos < b.length) {
      if (isSpace(b[this.pos]!)) this.pos++;
      else if (b[this.pos] === 0x23) {
        let s = '';
        while (this.pos < b.length && b[this.pos] !== 0x0a && b[this.pos] !== 0x0d) s += String.fromCharCode(b[this.pos++]!);
        this.comments.push(s.slice(1).trim());
      } else break;
    }
  }
  int(what: string): number {
    this.skipSpace();
    const b = this.bytes;
    let n = 0;
    let digits = 0;
    while (this.pos < b.length && b[this.pos]! >= 0x30 && b[this.pos]! <= 0x39) {
      n = n * 10 + (b[this.pos]! - 0x30);
      this.pos++;
      digits++;
      if (n > 1e9) throw new CorruptFileError(`The ${what} value is absurdly large.`);
    }
    if (!digits) throw new CorruptFileError(`Expected a number for the ${what} at byte ${this.pos}.`);
    return n;
  }
  /** P1 rasters may pack bits with no whitespace between them. */
  bit(): number {
    this.skipSpace();
    const c = this.bytes[this.pos];
    if (c !== 0x30 && c !== 0x31) throw new CorruptFileError(`Expected 0 or 1 in the bitmap at byte ${this.pos}.`);
    this.pos++;
    return c - 0x30;
  }
}

export const netpbm: FormatHandler = {
  id: 'netpbm',
  name: 'Netpbm (PBM / PGM / PPM)',
  family: 'image',
  extensions: ['pbm', 'pgm', 'ppm', 'pnm'],
  born: 1988,
  died: 'undead',
  origin: "Jef Poskanzer's Pbmplus toolkit for Unix",
  causeOfDeath: 'Never died – but no web browser ever agreed to open it.',
  epitaph: 'So simple you can write it by hand; so plain that browsers pretend not to see it.',
  sample: 'ghost.ppm',

  sniff(bytes) {
    if (bytes.length < 7 || bytes[0] !== 0x50) return 0;
    const k = bytes[1]!;
    if (k < 0x31 || k > 0x36 || !isSpace(bytes[2]!)) return 0;
    try {
      const t = new Tokens(bytes, 2);
      t.int('width');
      t.int('height');
      return 0.92;
    } catch {
      return 0;
    }
  },

  decode(bytes): Resurrection {
    if (bytes.length < 3 || bytes[0] !== 0x50) throw new CorruptFileError('Missing the Netpbm "P" magic number.');
    const magic = `P${String.fromCharCode(bytes[1]!)}`;
    if (!NAMES[magic]) throw new CorruptFileError(`Unknown Netpbm variant ${magic}.`);
    const kind = Number(magic[1]);
    const t = new Tokens(bytes, 2);
    const width = t.int('width');
    const height = t.int('height');
    const bitmap = kind === 1 || kind === 4;
    const maxval = bitmap ? 1 : t.int('maximum value');
    if (maxval < 1 || maxval > 65535) throw new CorruptFileError(`Invalid maximum sample value ${maxval}.`);
    assertImageSize(width, height);
    const headerEnd = t.pos + 1; // exactly one whitespace after the header for binary variants
    const rgba = newRgba(width, height);
    const channels = kind === 3 || kind === 6 ? 3 : 1;
    const scale = (v: number) => Math.round((Math.min(v, maxval) / maxval) * 255);

    if (kind <= 3) {
      for (let i = 0; i < width * height; i++) {
        const p = i * 4;
        if (kind === 1) {
          const v = t.bit() ? 0 : 255;
          rgba[p] = rgba[p + 1] = rgba[p + 2] = v;
        } else if (kind === 2) {
          rgba[p] = rgba[p + 1] = rgba[p + 2] = scale(t.int('grey sample'));
        } else {
          rgba[p] = scale(t.int('red sample'));
          rgba[p + 1] = scale(t.int('green sample'));
          rgba[p + 2] = scale(t.int('blue sample'));
        }
        rgba[p + 3] = 255;
      }
    } else if (kind === 4) {
      const rowBytes = Math.ceil(width / 8);
      if (headerEnd + rowBytes * height > bytes.length) throw new CorruptFileError('The binary bitmap is shorter than its header promises.');
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const bit = (bytes[headerEnd + y * rowBytes + (x >> 3)]! >> (7 - (x & 7))) & 1;
          const p = (y * width + x) * 4;
          const v = bit ? 0 : 255;
          rgba[p] = rgba[p + 1] = rgba[p + 2] = v;
          rgba[p + 3] = 255;
        }
      }
    } else {
      const bytesPerSample = maxval > 255 ? 2 : 1;
      const need = width * height * channels * bytesPerSample;
      if (headerEnd + need > bytes.length) throw new CorruptFileError('The binary raster is shorter than its header promises.');
      let at = headerEnd;
      const read = () => {
        const v = bytesPerSample === 2 ? (bytes[at]! << 8) | bytes[at + 1]! : bytes[at]!;
        at += bytesPerSample;
        return scale(v);
      };
      for (let i = 0; i < width * height; i++) {
        const p = i * 4;
        if (channels === 1) rgba[p] = rgba[p + 1] = rgba[p + 2] = read();
        else {
          rgba[p] = read();
          rgba[p + 1] = read();
          rgba[p + 2] = read();
        }
        rgba[p + 3] = 255;
      }
    }

    const meta: [string, string][] = [
      ['Variant', `${magic} – ${NAMES[magic]}`],
      ['Dimensions', `${width} × ${height}`],
    ];
    if (!bitmap) meta.push(['Max sample value', String(maxval)]);
    if (t.comments.length) meta.push(['Comment', t.comments.join(' / ').slice(0, 200)]);
    return {
      revived: { kind: 'image', width, height, rgba },
      meta,
      regions: [
        { start: 0, end: Math.min(headerEnd, bytes.length), label: 'Text header', tone: 'header' },
        { start: Math.min(headerEnd, bytes.length), end: bytes.length, label: kind <= 3 ? 'ASCII samples' : 'Binary raster', tone: 'body' },
      ],
      warnings: [],
    };
  },
};
