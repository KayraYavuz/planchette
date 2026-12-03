import { CorruptFileError, hasExtension, newRgba, startsWith, type RGB } from '../core/bytes';
import type { Bytes, FormatHandler, Region, Resurrection } from '../core/types';

export const ZX_SIZE = 6912;
const PLUS3_HEADER = 128;

export const ZX_BASE: RGB[] = [
  [0, 0, 0], [0, 0, 215], [215, 0, 0], [215, 0, 215], [0, 215, 0], [0, 215, 215], [215, 215, 0], [215, 215, 215],
];
export const ZX_BRIGHT: RGB[] = [
  [0, 0, 0], [0, 0, 255], [255, 0, 0], [255, 0, 255], [0, 255, 0], [0, 255, 255], [255, 255, 0], [255, 255, 255],
];

/** Byte offset of pixel row y (0–191), character column cx (0–31) in Spectrum display memory. */
export function zxBitmapOffset(y: number, cx: number): number {
  return ((y & 0xc0) << 5) | ((y & 0x07) << 8) | ((y & 0x38) << 2) | cx;
}

function screenStart(bytes: Bytes): number {
  if (startsWith(bytes, 'PLUS3DOS') && bytes.length >= PLUS3_HEADER + ZX_SIZE) return PLUS3_HEADER;
  return 0;
}

export const zxScr: FormatHandler = {
  id: 'zx-scr',
  name: 'ZX Spectrum SCREEN$',
  family: 'image',
  extensions: ['scr'],
  born: 1982,
  died: 1992,
  origin: 'Sinclair Research ZX Spectrum',
  causeOfDeath: 'Amstrad stopped making Spectrums in 1992; the screens lived on only in emulators.',
  epitaph: '256 × 192 pixels, two colours per 8 × 8 cell, and attribute clash forever.',
  sample: 'graveyard.scr',

  sniff(bytes, ctx) {
    const start = screenStart(bytes);
    if (start) return 0.97;
    if (bytes.length !== ZX_SIZE) return 0;
    return hasExtension(ctx.filename, this.extensions) ? 0.95 : 0.55;
  },

  decode(bytes): Resurrection {
    const start = screenStart(bytes);
    if (bytes.length < start + ZX_SIZE) {
      throw new CorruptFileError(`A Spectrum screen needs ${ZX_SIZE} bytes; this file has ${bytes.length - start}.`);
    }
    const width = 256;
    const height = 192;
    const frame0 = newRgba(width, height);
    const frame1 = newRgba(width, height);
    let flashing = 0;
    let brightCells = 0;
    for (let cy = 0; cy < 24; cy++) {
      for (let cx = 0; cx < 32; cx++) {
        const attr = bytes[start + 6144 + cy * 32 + cx]!;
        const flash = (attr & 0x80) !== 0;
        const pal = attr & 0x40 ? ZX_BRIGHT : ZX_BASE;
        if (attr & 0x40) brightCells++;
        if (flash) flashing++;
        const ink = pal[attr & 7]!;
        const paper = pal[(attr >> 3) & 7]!;
        for (let row = 0; row < 8; row++) {
          const y = cy * 8 + row;
          const byte = bytes[start + zxBitmapOffset(y, cx)]!;
          for (let bit = 0; bit < 8; bit++) {
            const on = (byte >> (7 - bit)) & 1;
            const p = (y * width + cx * 8 + bit) * 4;
            const c0 = on ? ink : paper;
            const c1 = flash ? (on ? paper : ink) : c0;
            frame0[p] = c0[0];
            frame0[p + 1] = c0[1];
            frame0[p + 2] = c0[2];
            frame0[p + 3] = 255;
            frame1[p] = c1[0];
            frame1[p + 1] = c1[1];
            frame1[p + 2] = c1[2];
            frame1[p + 3] = 255;
          }
        }
      }
    }
    const regions: Region[] = [];
    if (start) regions.push({ start: 0, end: start, label: '+3DOS header', tone: 'meta' });
    regions.push(
      { start: start, end: start + 2048, label: 'Bitmap – top third', tone: 'body' },
      { start: start + 2048, end: start + 4096, label: 'Bitmap – middle third', tone: 'body' },
      { start: start + 4096, end: start + 6144, label: 'Bitmap – bottom third', tone: 'body' },
      { start: start + 6144, end: start + ZX_SIZE, label: 'Attributes (ink/paper)', tone: 'palette' },
    );
    if (bytes.length > start + ZX_SIZE) {
      regions.push({ start: start + ZX_SIZE, end: bytes.length, label: 'Trailing bytes', tone: 'trailer' });
    }
    return {
      revived: {
        kind: 'image',
        width,
        height,
        rgba: frame0,
        ...(flashing ? { frames: [frame0, frame1], frameDelayMs: 320 } : {}),
      },
      meta: [
        ['Dimensions', '256 × 192 (32 × 24 attribute cells)'],
        ['Memory layout', 'Interleaved thirds, as at address 16384'],
        ['Bright cells', String(brightCells)],
        ['Flashing cells', flashing ? `${flashing} (animated at 1.56 Hz)` : 'none'],
      ],
      regions,
      warnings: [],
    };
  },
};
