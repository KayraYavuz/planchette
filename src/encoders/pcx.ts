import type { RGB } from '../core/bytes';
import { ByteWriter, packRowMsb } from './util';

export type PcxMode = 'vga256' | 'ega16' | 'rgb24' | 'mono';

export interface PcxImage {
  width: number;
  height: number;
  mode: PcxMode;
  /** Palette indices (vga256 / ega16 / mono) – one per pixel. */
  indices?: ArrayLike<number>;
  /** RGB triples per pixel (rgb24). */
  rgb?: ArrayLike<number>;
  palette?: RGB[];
}

function rle(line: Uint8Array, out: ByteWriter): void {
  let i = 0;
  while (i < line.length) {
    const v = line[i]!;
    let run = 1;
    while (i + run < line.length && run < 63 && line[i + run] === v) run++;
    if (run > 1 || v >= 0xc0) out.u8(0xc0 | run, v);
    else out.u8(v);
    i += run;
  }
}

export function encodePcx(img: PcxImage): Uint8Array {
  const { width, height, mode } = img;
  const bpp = mode === 'vga256' || mode === 'rgb24' ? 8 : 1;
  const planes = mode === 'rgb24' ? 3 : mode === 'ega16' ? 4 : 1;
  let bytesPerLine = Math.ceil((width * bpp) / 8);
  bytesPerLine += bytesPerLine & 1;
  const w = new ByteWriter();
  w.u8(0x0a, 5, 1, bpp).u16le(0).u16le(0).u16le(width - 1).u16le(height - 1).u16le(72).u16le(72);
  const pal16 = img.palette ?? [];
  for (let i = 0; i < 16; i++) {
    const c = mode === 'ega16' ? (pal16[i] ?? [0, 0, 0]) : [0, 0, 0];
    w.u8(c[0]!, c[1]!, c[2]!);
  }
  w.u8(0, planes).u16le(bytesPerLine).u16le(1).u16le(0).u16le(0).zeros(54);
  for (let y = 0; y < height; y++) {
    const line = new Uint8Array(bytesPerLine * planes);
    for (let p = 0; p < planes; p++) {
      const off = p * bytesPerLine;
      if (mode === 'vga256') {
        for (let x = 0; x < width; x++) line[off + x] = img.indices![y * width + x]!;
      } else if (mode === 'rgb24') {
        for (let x = 0; x < width; x++) line[off + x] = img.rgb![(y * width + x) * 3 + p]!;
      } else {
        const bits = Array.from({ length: width }, (_, x) => (img.indices![y * width + x]! >> p) & 1);
        line.set(packRowMsb(bits, 0, width, bytesPerLine), off);
      }
    }
    rle(line, w);
  }
  if (mode === 'vga256') {
    w.u8(0x0c);
    for (let i = 0; i < 256; i++) {
      const c = img.palette?.[i] ?? [0, 0, 0];
      w.u8(c[0], c[1], c[2]);
    }
  }
  return w.toBytes();
}
