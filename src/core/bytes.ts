import type { Bytes } from './types';

/** The only error a decoder is allowed to throw. Its message is shown to users. */
export class CorruptFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CorruptFileError';
  }
}

/** Largest image we are willing to allocate (≈ 4096 × 4096). */
export const MAX_PIXELS = 16_777_216;

export function assertImageSize(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new CorruptFileError(`The image claims impossible dimensions (${width} × ${height}).`);
  }
  if (width * height > MAX_PIXELS) {
    throw new CorruptFileError(
      `The image claims to be ${width} × ${height} pixels, which is too large to resurrect safely.`,
    );
  }
}

/** Bounds-checked cursor over a byte array. Every read throws CorruptFileError when out of range. */
export class ByteReader {
  readonly bytes: Bytes;
  pos: number;

  constructor(bytes: Bytes, pos = 0) {
    this.bytes = bytes;
    this.pos = pos;
  }

  get length(): number {
    return this.bytes.length;
  }

  get remaining(): number {
    return this.bytes.length - this.pos;
  }

  get eof(): boolean {
    return this.pos >= this.bytes.length;
  }

  private need(n: number, what: string): void {
    if (n < 0 || this.pos + n > this.bytes.length) {
      throw new CorruptFileError(`The file ends unexpectedly while reading ${what} at byte ${this.pos}.`);
    }
  }

  seek(pos: number): this {
    if (pos < 0 || pos > this.bytes.length) {
      throw new CorruptFileError(`A pointer leads outside the file (offset ${pos}).`);
    }
    this.pos = pos;
    return this;
  }

  skip(n: number): this {
    this.need(n, 'padding');
    this.pos += n;
    return this;
  }

  u8(): number {
    this.need(1, 'a byte');
    return this.bytes[this.pos++]!;
  }

  i8(): number {
    const v = this.u8();
    return v > 127 ? v - 256 : v;
  }

  u16le(): number {
    this.need(2, 'a 16-bit value');
    const b = this.bytes;
    const v = b[this.pos]! | (b[this.pos + 1]! << 8);
    this.pos += 2;
    return v;
  }

  u16be(): number {
    this.need(2, 'a 16-bit value');
    const b = this.bytes;
    const v = (b[this.pos]! << 8) | b[this.pos + 1]!;
    this.pos += 2;
    return v;
  }

  i16be(): number {
    const v = this.u16be();
    return v > 0x7fff ? v - 0x10000 : v;
  }

  i16le(): number {
    const v = this.u16le();
    return v > 0x7fff ? v - 0x10000 : v;
  }

  u32le(): number {
    this.need(4, 'a 32-bit value');
    const b = this.bytes;
    const v = (b[this.pos]! | (b[this.pos + 1]! << 8) | (b[this.pos + 2]! << 16)) + b[this.pos + 3]! * 0x1000000;
    this.pos += 4;
    return v;
  }

  u32be(): number {
    this.need(4, 'a 32-bit value');
    const b = this.bytes;
    const v = b[this.pos]! * 0x1000000 + ((b[this.pos + 1]! << 16) | (b[this.pos + 2]! << 8) | b[this.pos + 3]!);
    this.pos += 4;
    return v;
  }

  /** Read n bytes as Latin-1 characters. */
  ascii(n: number): string {
    this.need(n, 'text');
    let s = '';
    for (let i = 0; i < n; i++) s += String.fromCharCode(this.bytes[this.pos + i]!);
    this.pos += n;
    return s;
  }

  slice(n: number): Bytes {
    this.need(n, 'a data block');
    const out = this.bytes.subarray(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }
}

export function readAscii(bytes: Bytes, start: number, length: number): string {
  let s = '';
  const end = Math.min(bytes.length, start + length);
  for (let i = start; i < end; i++) s += String.fromCharCode(bytes[i]!);
  return s;
}

export function startsWith(bytes: Bytes, signature: string | number[], offset = 0): boolean {
  const sig = typeof signature === 'string' ? [...signature].map((c) => c.charCodeAt(0)) : signature;
  if (offset + sig.length > bytes.length) return false;
  for (let i = 0; i < sig.length; i++) if (bytes[offset + i] !== sig[i]) return false;
  return true;
}

export function u16le(bytes: Bytes, at: number): number {
  return (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8);
}

export function u16be(bytes: Bytes, at: number): number {
  return ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0);
}

export function u32le(bytes: Bytes, at: number): number {
  return u16le(bytes, at) + u16le(bytes, at + 2) * 0x10000;
}

export function u32be(bytes: Bytes, at: number): number {
  return u16be(bytes, at) * 0x10000 + u16be(bytes, at + 2);
}

/** Lower-case extension of a file name without the dot, or ''. */
export function extensionOf(filename: string | undefined): string {
  if (!filename) return '';
  const dot = filename.lastIndexOf('.');
  return dot >= 0 ? filename.slice(dot + 1).toLowerCase() : '';
}

/** True when the filename's extension is in the list. */
export function hasExtension(filename: string | undefined, extensions: readonly string[]): boolean {
  const ext = extensionOf(filename);
  return ext !== '' && extensions.includes(ext);
}

export function clamp01(n: number): number {
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} bytes`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

/** Make an RGBA buffer, asserting the size first. */
export function newRgba(width: number, height: number): Uint8ClampedArray {
  assertImageSize(width, height);
  return new Uint8ClampedArray(width * height * 4);
}

export type RGB = readonly [number, number, number];

export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
