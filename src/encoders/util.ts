/** Small growable byte buffer used by the encoders ("embalmers"). */
export class ByteWriter {
  private buf: number[] = [];

  get length(): number {
    return this.buf.length;
  }

  u8(...values: number[]): this {
    for (const v of values) this.buf.push(v & 255);
    return this;
  }

  u16le(v: number): this {
    return this.u8(v, v >> 8);
  }

  u16be(v: number): this {
    return this.u8(v >> 8, v);
  }

  u32le(v: number): this {
    return this.u8(v, v >> 8, v >> 16, v >>> 24);
  }

  u32be(v: number): this {
    return this.u8(v >>> 24, v >> 16, v >> 8, v);
  }

  ascii(s: string, padTo?: number, pad = 0): this {
    for (const ch of s) this.buf.push(ch.charCodeAt(0) & 255);
    if (padTo !== undefined) for (let i = s.length; i < padTo; i++) this.buf.push(pad);
    return this;
  }

  bytes(b: ArrayLike<number>): this {
    for (let i = 0; i < b.length; i++) this.buf.push(b[i]! & 255);
    return this;
  }

  zeros(n: number): this {
    for (let i = 0; i < n; i++) this.buf.push(0);
    return this;
  }

  /** Pad with zeros to a multiple of `size`. */
  align(size: number): this {
    while (this.buf.length % size) this.buf.push(0);
    return this;
  }

  set(at: number, v: number): this {
    this.buf[at] = v & 255;
    return this;
  }

  setU16le(at: number, v: number): this {
    return this.set(at, v).set(at + 1, v >> 8);
  }

  setU32le(at: number, v: number): this {
    return this.set(at, v).set(at + 1, v >> 8).set(at + 2, v >> 16).set(at + 3, v >>> 24);
  }

  toBytes(): Uint8Array {
    return Uint8Array.from(this.buf);
  }
}

export function latin1Bytes(s: string): Uint8Array {
  return Uint8Array.from([...s].map((c) => c.charCodeAt(0) & 255));
}

/** Pack a row of 0/1 values MSB-first into bytes of `rowBytes` length. */
export function packRowMsb(bits: ArrayLike<number>, start: number, width: number, rowBytes: number): Uint8Array {
  const out = new Uint8Array(rowBytes);
  for (let x = 0; x < width; x++) if (bits[start + x]) out[x >> 3]! |= 0x80 >> (x & 7);
  return out;
}
