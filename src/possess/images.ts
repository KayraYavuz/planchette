/**
 * Possess living images into dead machines, under each machine's real constraints.
 * Every function returns the bytes of a genuine dead-format file.
 */
import { hexToRgb, type RGB } from '../core/bytes';
import { encodeCp437 } from '../core/codepages';
import { VGA_PALETTE } from '../core/exporters';
import { encodeAnsi } from '../encoders/ansi';
import { encodeIlbm, hamEncode } from '../encoders/iff-ilbm';
import { encodeKoala } from '../encoders/koala';
import { encodeMacPaint } from '../encoders/macpaint';
import { encodePcx } from '../encoders/pcx';
import { encodeZx, zxAttr } from '../encoders/zx-scr';
import { C64_PALETTE } from '../formats/koala';
import { ZX_BASE, ZX_BRIGHT } from '../formats/zx-scr';
import { atkinson, bayer, dist, floydSteinberg, medianCut, nearest, orderedNearest, resize, type Rgba } from './quantize';

/** ZX Spectrum: every 8 × 8 cell gets the best ink/paper pair of one brightness. */
export function possessZx(img: Rgba): Uint8Array {
  const src = resize(img, 256, 192, 'cover');
  const bits = new Uint8Array(256 * 192);
  const attrs = new Uint8Array(768);
  const pals = [ZX_BASE, ZX_BRIGHT];
  const d = new Float64Array(64 * 16);
  for (let cy = 0; cy < 24; cy++) {
    for (let cx = 0; cx < 32; cx++) {
      // Distance of each of the 64 pixels to all 16 colours.
      for (let k = 0; k < 64; k++) {
        const x = cx * 8 + (k & 7);
        const y = cy * 8 + (k >> 3);
        const o = (y * 256 + x) * 3;
        for (let c = 0; c < 16; c++) {
          const col = pals[c >> 3]![c & 7]!;
          d[k * 16 + c] = dist(src.rgb[o]!, src.rgb[o + 1]!, src.rgb[o + 2]!, col[0], col[1], col[2]);
        }
      }
      let best = { bright: 0, paper: 0, ink: 0, err: Infinity };
      for (let bright = 0; bright < 2; bright++) {
        for (let i = 0; i < 8; i++) {
          for (let j = i; j < 8; j++) {
            let err = 0;
            for (let k = 0; k < 64; k++) err += Math.min(d[k * 16 + bright * 8 + i]!, d[k * 16 + bright * 8 + j]!);
            if (err < best.err) best = { bright, paper: i, ink: j, err };
          }
        }
      }
      const pal = pals[best.bright]!;
      const p = pal[best.paper]!;
      const q = pal[best.ink]!;
      const span = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2;
      for (let k = 0; k < 64; k++) {
        const x = cx * 8 + (k & 7);
        const y = cy * 8 + (k >> 3);
        const o = (y * 256 + x) * 3;
        let on = 0;
        if (span > 0) {
          // Position of the pixel along the paper→ink line, ordered-dithered.
          const t = ((src.rgb[o]! - p[0]) * (q[0] - p[0]) + (src.rgb[o + 1]! - p[1]) * (q[1] - p[1]) + (src.rgb[o + 2]! - p[2]) * (q[2] - p[2])) / span;
          on = t > bayer(x, y) ? 1 : 0;
        }
        bits[y * 256 + x] = on;
      }
      attrs[cy * 32 + cx] = zxAttr(best.ink, best.paper, best.bright === 1);
    }
  }
  return encodeZx(bits, attrs);
}

/** Commodore 64 Koala: one global background, at most three more colours per 4 × 8 cell. */
export function possessKoala(img: Rgba): Uint8Array {
  const src = resize(img, 160, 200, 'cover', [0, 0, 0], 2);
  const idx = orderedNearest(src, C64_PALETTE, 48);
  const counts = new Uint32Array(16);
  for (const v of idx) counts[v]!++;
  let bg = 0;
  for (let c = 1; c < 16; c++) if (counts[c]! > counts[bg]!) bg = c;
  const pixels = new Uint8Array(160 * 200);
  for (let cy = 0; cy < 25; cy++) {
    for (let cx = 0; cx < 40; cx++) {
      const local = new Uint32Array(16);
      for (let row = 0; row < 8; row++) for (let px = 0; px < 4; px++) local[idx[(cy * 8 + row) * 160 + cx * 4 + px]!]!++;
      local[bg] = 0;
      const chosen = [...local.keys()].filter((c) => local[c]! > 0).sort((a, b) => local[b]! - local[a]!).slice(0, 3);
      const allowed = [bg, ...chosen];
      const allowedPal = allowed.map((c) => C64_PALETTE[c]!);
      for (let row = 0; row < 8; row++) {
        for (let px = 0; px < 4; px++) {
          const i = (cy * 8 + row) * 160 + cx * 4 + px;
          const v = idx[i]!;
          if (allowed.includes(v)) pixels[i] = v;
          else pixels[i] = allowed[nearest(allowedPal, src.rgb[i * 3]!, src.rgb[i * 3 + 1]!, src.rgb[i * 3 + 2]!)]!;
        }
      }
    }
  }
  return encodeKoala(pixels, bg);
}

/** Amiga Hold-And-Modify: 16 base colours from median cut, then greedy HAM6 encoding. */
export function possessHam(img: Rgba, annotation = 'Possessed by Planchette'): Uint8Array {
  const src = resize(img, 320, 256, 'cover');
  const palette = medianCut(src, 16);
  while (palette.length < 16) palette.push([0, 0, 0]);
  const values = hamEncode(320, 256, src.rgb, palette);
  return encodeIlbm({ width: 320, height: 256, planes: 6, values, palette, camg: 0x800, compress: true, annotation, author: 'Planchette' });
}

/** MacPaint: a white 576 × 720 page, Atkinson-dithered like Bill Atkinson intended. */
export function possessMacPaint(img: Rgba): Uint8Array {
  const src = resize(img, 576, 720, 'contain', [255, 255, 255]);
  return encodeMacPaint(atkinson(src));
}

/** PCX VGA: 256 colours chosen by median cut, Floyd–Steinberg dithered, at most 640 × 480. */
export function possessPcx(img: Rgba): Uint8Array {
  const scale = Math.min(1, 640 / img.width, 480 / img.height);
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const src = resize(img, w, h, 'contain');
  const palette = medianCut(src, 256);
  const indices = floydSteinberg(src, palette);
  return encodePcx({ width: w, height: h, mode: 'vga256', indices, palette });
}

const VGA_RGB: RGB[] = VGA_PALETTE.map(hexToRgb);

/** ANSI art: 80 columns of half-blocks (▀) in 16 colours with iCE backgrounds and a SAUCE record. */
export function possessAnsi(img: Rgba, title: string, date: string): Uint8Array {
  const cols = 80;
  let pxRows = Math.round((cols * img.height) / img.width);
  pxRows = Math.max(2, Math.min(100, pxRows + (pxRows & 1)));
  const rows = pxRows / 2;
  const src = resize(img, cols, pxRows, 'contain');
  const idx = orderedNearest(src, VGA_RGB, 40);
  const chars = new Uint8Array(cols * rows);
  const fg = new Uint8Array(cols * rows);
  const bg = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const top = idx[y * 2 * cols + x]!;
      const bottom = idx[(y * 2 + 1) * cols + x]!;
      const i = y * cols + x;
      chars[i] = top === bottom ? 0xdb : 0xdf;
      fg[i] = top;
      bg[i] = bottom;
    }
  }
  const safeTitle = [...title].map((c) => (encodeCp437(c)[0] === 0x3f && c !== '?' ? '_' : c)).join('');
  return encodeAnsi(
    { columns: cols, rows, chars, fg, bg },
    { sauce: { title: safeTitle.slice(0, 35), author: 'Planchette', group: 'Kiroween', date, iceColors: true } },
  );
}
