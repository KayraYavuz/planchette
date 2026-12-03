import { CorruptFileError } from './bytes';
import type { Bytes } from './types';

/**
 * PackBits / ByteRun1 decompression (Apple MacPaint, Amiga IFF, TIFF).
 * Header byte n: 0..127 → copy n+1 literal bytes; -127..-1 → repeat next byte 1-n times; -128 → no-op.
 * Decodes exactly `expected` bytes starting at `offset`.
 */
export function unpackBits(src: Bytes, offset: number, expected: number): { data: Bytes; next: number } {
  const out = new Uint8Array(expected);
  let o = 0;
  let i = offset;
  while (o < expected) {
    if (i >= src.length) {
      throw new CorruptFileError(
        `The compressed picture data ends after ${o} of ${expected} bytes – the file was probably cut short.`,
      );
    }
    const n = src[i++]!;
    if (n < 128) {
      const count = n + 1;
      if (i + count > src.length) {
        throw new CorruptFileError('A literal run in the compressed data runs past the end of the file.');
      }
      if (o + count > expected) {
        throw new CorruptFileError('A literal run in the compressed data overflows its scanline.');
      }
      out.set(src.subarray(i, i + count), o);
      i += count;
      o += count;
    } else if (n > 128) {
      const count = 257 - n;
      if (i >= src.length) throw new CorruptFileError('A repeat run in the compressed data has no value byte.');
      if (o + count > expected) {
        throw new CorruptFileError('A repeat run in the compressed data overflows its scanline.');
      }
      out.fill(src[i++]!, o, o + count);
      o += count;
    }
    // n === 128 is a no-op.
  }
  return { data: out, next: i };
}

/** PackBits compression (inverse of unpackBits). */
export function packBits(data: Bytes): Bytes {
  const out: number[] = [];
  let i = 0;
  while (i < data.length) {
    // Measure repeat run.
    let run = 1;
    while (i + run < data.length && run < 128 && data[i + run] === data[i]) run++;
    if (run >= 2) {
      out.push(257 - run, data[i]!);
      i += run;
      continue;
    }
    // Literal run: until a repeat of 3+ starts or 128 bytes.
    const start = i;
    while (
      i < data.length &&
      i - start < 128 &&
      !(i + 2 < data.length && data[i] === data[i + 1] && data[i] === data[i + 2])
    ) {
      i++;
    }
    out.push(i - start - 1);
    for (let k = start; k < i; k++) out.push(data[k]!);
  }
  return Uint8Array.from(out);
}

/** CRC-16/XMODEM (poly 0x1021, init 0) — used by BinHex 4.0. */
export function crc16xmodem(data: Bytes, start = 0, end = data.length): number {
  let crc = 0;
  for (let i = start; i < end; i++) {
    crc ^= data[i]! << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

/** Shannon entropy in bits per byte (0–8). */
export function entropy(bytes: Bytes, limit = 1 << 20): number {
  const n = Math.min(bytes.length, limit);
  if (n === 0) return 0;
  const counts = new Uint32Array(256);
  for (let i = 0; i < n; i++) counts[bytes[i]!]!++;
  let h = 0;
  for (const c of counts) {
    if (c) {
      const p = c / n;
      h -= p * Math.log2(p);
    }
  }
  return h;
}

/** Byte histogram bucketed into 16 bins (for the X-ray sparkline). */
export function histogram16(bytes: Bytes, limit = 1 << 20): number[] {
  const bins = new Array<number>(16).fill(0);
  const n = Math.min(bytes.length, limit);
  for (let i = 0; i < n; i++) bins[bytes[i]! >> 4]!++;
  return bins;
}
