import { ByteReader, CorruptFileError, assertImageSize, hasExtension, newRgba, u16le, type RGB } from '../core/bytes';
import type { Bytes, FormatHandler, Region, Resurrection } from '../core/types';

/** The standard 16-colour EGA palette, used when a PCX header carries no palette. */
export const EGA_PALETTE: RGB[] = [
  [0, 0, 0], [0, 0, 170], [0, 170, 0], [0, 170, 170], [170, 0, 0], [170, 0, 170], [170, 85, 0], [170, 170, 170],
  [85, 85, 85], [85, 85, 255], [85, 255, 85], [85, 255, 255], [255, 85, 85], [255, 85, 255], [255, 255, 85], [255, 255, 255],
];

const VERSIONS = new Set([0, 2, 3, 4, 5]);

interface PcxHeader {
  version: number;
  encoding: number;
  bpp: number;
  width: number;
  height: number;
  planes: number;
  bytesPerLine: number;
  palette16: RGB[];
  hdpi: number;
  vdpi: number;
}

function readHeader(bytes: Bytes): PcxHeader {
  const r = new ByteReader(bytes);
  if (r.u8() !== 0x0a) throw new CorruptFileError('Missing the ZSoft PCX signature byte (0x0A).');
  const version = r.u8();
  const encoding = r.u8();
  const bpp = r.u8();
  const xmin = r.u16le();
  const ymin = r.u16le();
  const xmax = r.u16le();
  const ymax = r.u16le();
  const hdpi = r.u16le();
  const vdpi = r.u16le();
  const palette16: RGB[] = [];
  for (let i = 0; i < 16; i++) palette16.push([r.u8(), r.u8(), r.u8()]);
  r.skip(1);
  const planes = r.u8();
  const bytesPerLine = r.u16le();
  if (xmax < xmin || ymax < ymin) throw new CorruptFileError('The PCX header has an inverted image window.');
  return { version, encoding, bpp, width: xmax - xmin + 1, height: ymax - ymin + 1, planes, bytesPerLine, palette16, hdpi, vdpi };
}

function supported(h: PcxHeader): boolean {
  const combos = ['1x1', '1x2', '1x3', '1x4', '2x1', '4x1', '8x1', '8x3', '8x4'];
  return combos.includes(`${h.bpp}x${h.planes}`);
}

/** Decode the RLE stream into width-independent scanline bytes. */
function decodeRle(bytes: Bytes, start: number, total: number, encoded: boolean): { data: Bytes; next: number } {
  const out = new Uint8Array(total);
  if (!encoded) {
    if (start + total > bytes.length) throw new CorruptFileError('The uncompressed PCX body is shorter than the header promises.');
    out.set(bytes.subarray(start, start + total));
    return { data: out, next: start + total };
  }
  let o = 0;
  let i = start;
  while (o < total) {
    if (i >= bytes.length) throw new CorruptFileError(`The PCX picture data stops after ${o} of ${total} bytes.`);
    const b = bytes[i++]!;
    if (b >= 0xc0) {
      const count = b & 0x3f;
      if (i >= bytes.length) throw new CorruptFileError('A PCX run is missing its colour byte.');
      const v = bytes[i++]!;
      const n = Math.min(count, total - o);
      out.fill(v, o, o + n);
      o += n;
    } else {
      out[o++] = b;
    }
  }
  return { data: out, next: i };
}

export const pcx: FormatHandler = {
  id: 'pcx',
  name: 'ZSoft PC Paintbrush (PCX)',
  family: 'image',
  extensions: ['pcx', 'pcc', 'dcx'],
  born: 1985,
  died: 2000,
  origin: 'ZSoft Corporation, for MS-DOS PC Paintbrush',
  causeOfDeath: 'Out-competed by GIF, then PNG; modern browsers never learned to read it.',
  epitaph: 'It ran-length encoded the DOS era, one 0xC0 byte at a time.',
  sample: 'pumpkin-patch.pcx',

  sniff(bytes, ctx) {
    if (bytes.length < 130 || bytes[0] !== 0x0a) return 0;
    if (!VERSIONS.has(bytes[1]!) || bytes[2]! > 1) return 0;
    try {
      const h = readHeader(bytes);
      if (!supported(h)) return 0.1;
      if (h.width > 16384 || h.height > 16384) return 0;
      if (h.bytesPerLine < Math.ceil((h.width * h.bpp) / 8)) return 0;
      return hasExtension(ctx.filename, this.extensions) ? 0.97 : 0.85;
    } catch {
      return 0;
    }
  },

  decode(bytes): Resurrection {
    const h = readHeader(bytes);
    if (!supported(h)) {
      throw new CorruptFileError(`This PCX uses ${h.bpp} bits × ${h.planes} planes, a combination Planchette cannot read yet.`);
    }
    assertImageSize(h.width, h.height);
    if (h.bytesPerLine < Math.ceil((h.width * h.bpp) / 8)) {
      throw new CorruptFileError('The PCX header says each scanline is shorter than the image is wide.');
    }
    const lineBytes = h.bytesPerLine * h.planes;
    const total = lineBytes * h.height;
    if (total > 256 * 1024 * 1024) throw new CorruptFileError('The PCX body is implausibly large.');
    const { data, next } = decodeRle(bytes, 128, total, h.encoding === 1);

    const regions: Region[] = [
      { start: 0, end: 16, label: 'Header & window', tone: 'header' },
      { start: 16, end: 64, label: '16-colour header palette', tone: 'palette' },
      { start: 64, end: 128, label: 'Planes, pitch & filler', tone: 'header' },
      { start: 128, end: next, label: h.encoding === 1 ? 'RLE scanlines' : 'Raw scanlines', tone: 'body' },
    ];

    // 256-colour palette lives in the last 769 bytes, introduced by 0x0C.
    let palette: RGB[] = h.palette16;
    let paletteNote = 'header (16 colours)';
    if (h.bpp === 8 && h.planes === 1) {
      const at = bytes.length - 769;
      if (at >= 128 && bytes[at] === 0x0c) {
        palette = [];
        for (let i = 0; i < 256; i++) palette.push([bytes[at + 1 + i * 3]!, bytes[at + 2 + i * 3]!, bytes[at + 3 + i * 3]!]);
        regions.push({ start: at, end: bytes.length, label: 'VGA 256-colour palette', tone: 'palette' });
        paletteNote = 'VGA (256 colours)';
      } else {
        palette = Array.from({ length: 256 }, (_, i) => [i, i, i] as RGB);
        paletteNote = 'missing – shown as greyscale';
      }
    } else if (h.bpp === 1 && h.planes === 1) {
      palette = [[0, 0, 0], [255, 255, 255]];
      paletteNote = 'monochrome';
    } else if (h.version === 3 || h.palette16.every(([r, g, b]) => r === 0 && g === 0 && b === 0)) {
      palette = EGA_PALETTE;
      paletteNote = 'default EGA (16 colours)';
    }

    const rgba = newRgba(h.width, h.height);
    for (let y = 0; y < h.height; y++) {
      const line = y * lineBytes;
      for (let x = 0; x < h.width; x++) {
        const p = (y * h.width + x) * 4;
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 255;
        if (h.bpp === 8 && h.planes >= 3) {
          r = data[line + x]!;
          g = data[line + h.bytesPerLine + x]!;
          b = data[line + 2 * h.bytesPerLine + x]!;
          if (h.planes === 4) a = data[line + 3 * h.bytesPerLine + x]!;
        } else {
          let index: number;
          if (h.bpp === 8) index = data[line + x]!;
          else if (h.bpp === 4) index = (data[line + (x >> 1)]! >> (x & 1 ? 0 : 4)) & 0x0f;
          else if (h.bpp === 2) index = (data[line + (x >> 2)]! >> (6 - (x & 3) * 2)) & 0x03;
          else {
            index = 0;
            for (let plane = 0; plane < h.planes; plane++) {
              const bit = (data[line + plane * h.bytesPerLine + (x >> 3)]! >> (7 - (x & 7))) & 1;
              index |= bit << plane;
            }
          }
          const c = palette[index] ?? [0, 0, 0];
          r = c[0];
          g = c[1];
          b = c[2];
        }
        rgba[p] = r;
        rgba[p + 1] = g;
        rgba[p + 2] = b;
        rgba[p + 3] = a;
      }
    }

    const colours = h.bpp * h.planes >= 24 ? 'true colour' : `${2 ** (h.bpp * h.planes)} colours`;
    return {
      revived: { kind: 'image', width: h.width, height: h.height, rgba },
      meta: [
        ['Dimensions', `${h.width} × ${h.height}`],
        ['Colour depth', `${h.bpp} bit × ${h.planes} plane${h.planes > 1 ? 's' : ''} (${colours})`],
        ['Palette', paletteNote],
        ['PCX version', `${h.version} (${['2.5', '?', '2.8 with palette', '2.8 no palette', 'Paintbrush for Windows', '3.0+'][h.version] ?? '?'})`],
        ['Resolution', `${h.hdpi} × ${h.vdpi} DPI`],
        ['Compression', h.encoding === 1 ? 'RLE (0xC0 run markers)' : 'none'],
      ],
      regions,
      warnings: u16le(bytes, 66) % 2 === 1 ? ['Odd bytes-per-line value: the file was written by a non-standard encoder.'] : [],
    };
  },
};
