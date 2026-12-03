import { CorruptFileError, hasExtension, hexToRgb, newRgba, type RGB } from '../core/bytes';
import type { Bytes, FormatHandler, Resurrection } from '../core/types';

/** Commodore 64 VIC-II palette (Colodore-style). */
export const C64_PALETTE: RGB[] = [
  '#000000', '#ffffff', '#813338', '#75cec8', '#8e3c97', '#56ac4d', '#2e2c9b', '#edf171',
  '#8e5029', '#553800', '#c46c71', '#4a4a4a', '#7b7b7b', '#a9ff9f', '#706deb', '#b2b2b2',
].map(hexToRgb);

export const C64_COLOUR_NAMES = [
  'black', 'white', 'red', 'cyan', 'purple', 'green', 'blue', 'yellow',
  'orange', 'brown', 'light red', 'dark grey', 'grey', 'light green', 'light blue', 'light grey',
];

export const KOALA_SIZE = 10003;

export const koala: FormatHandler = {
  id: 'koala',
  name: 'Koala Painter (C64)',
  family: 'image',
  extensions: ['koa', 'kla', 'gg'],
  born: 1984,
  died: 1994,
  origin: 'Koala Technologies, for the Commodore 64 KoalaPad tablet',
  causeOfDeath: 'The Commodore 64 retired; its multicolour bitmaps were stranded on 1541 floppies.',
  epitaph: 'Four colours per cell, fat pixels, and sixteen of the most beloved hues in computing.',
  sample: 'witch-moon.koa',

  sniff(bytes, ctx) {
    if (bytes.length < KOALA_SIZE || bytes.length > KOALA_SIZE + 16) return 0;
    const ext = hasExtension(ctx.filename, this.extensions);
    if (bytes[0] === 0x00 && bytes[1] === 0x60) return ext ? 0.98 : 0.9;
    return ext ? 0.7 : 0.25;
  },

  decode(bytes: Bytes): Resurrection {
    if (bytes.length < KOALA_SIZE) {
      throw new CorruptFileError(`A Koala picture is ${KOALA_SIZE} bytes; this file has only ${bytes.length}.`);
    }
    const load = bytes[0]! | (bytes[1]! << 8);
    const bitmap = 2;
    const screen = bitmap + 8000;
    const colour = screen + 1000;
    const bgIndex = bytes[colour + 1000]! & 0x0f;
    const width = 320;
    const height = 200;
    const rgba = newRgba(width, height);
    const used = new Set<number>();
    for (let cy = 0; cy < 25; cy++) {
      for (let cx = 0; cx < 40; cx++) {
        const cell = cy * 40 + cx;
        const scr = bytes[screen + cell]!;
        const choices = [bgIndex, scr >> 4, scr & 0x0f, bytes[colour + cell]! & 0x0f];
        for (let row = 0; row < 8; row++) {
          const byte = bytes[bitmap + cell * 8 + row]!;
          for (let px = 0; px < 4; px++) {
            const bits = (byte >> (6 - px * 2)) & 3;
            const ci = choices[bits]!;
            used.add(ci);
            const c = C64_PALETTE[ci]!;
            const y = cy * 8 + row;
            for (let d = 0; d < 2; d++) {
              const x = cx * 8 + px * 2 + d;
              const p = (y * width + x) * 4;
              rgba[p] = c[0];
              rgba[p + 1] = c[1];
              rgba[p + 2] = c[2];
              rgba[p + 3] = 255;
            }
          }
        }
      }
    }
    return {
      revived: { kind: 'image', width, height, rgba },
      meta: [
        ['Dimensions', '160 × 200 multicolour (shown 320 × 200, double-wide pixels)'],
        ['Load address', `$${load.toString(16).toUpperCase().padStart(4, '0')}`],
        ['Background', `${C64_COLOUR_NAMES[bgIndex]} (#${bgIndex})`],
        ['Colours used', `${used.size} of 16`],
      ],
      regions: [
        { start: 0, end: 2, label: 'Load address', tone: 'header' },
        { start: bitmap, end: screen, label: 'Bitmap (8000 bytes)', tone: 'body' },
        { start: screen, end: colour, label: 'Screen RAM colours', tone: 'palette' },
        { start: colour, end: colour + 1000, label: 'Colour RAM', tone: 'palette' },
        { start: colour + 1000, end: colour + 1001, label: 'Background colour', tone: 'meta' },
        ...(bytes.length > KOALA_SIZE ? [{ start: KOALA_SIZE, end: bytes.length, label: 'Trailing bytes', tone: 'trailer' as const }] : []),
      ],
      warnings: load === 0x6000 ? [] : [`Unusual load address $${load.toString(16)} – the bytes were still read as Koala layout.`],
    };
  },
};
