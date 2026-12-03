import { zxBitmapOffset } from '../formats/zx-scr';

/**
 * Encode a ZX Spectrum screen. `bits` is 256 × 192 (1 = ink), `attrs` is 32 × 24 attribute bytes
 * (bit 7 flash, bit 6 bright, bits 5–3 paper, bits 2–0 ink).
 */
export function encodeZx(bits: ArrayLike<number>, attrs: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(6912);
  for (let y = 0; y < 192; y++) {
    for (let cx = 0; cx < 32; cx++) {
      let byte = 0;
      for (let b = 0; b < 8; b++) if (bits[y * 256 + cx * 8 + b]) byte |= 0x80 >> b;
      out[zxBitmapOffset(y, cx)] = byte;
    }
  }
  for (let i = 0; i < 768; i++) out[6144 + i] = attrs[i]! & 0xff;
  return out;
}

export function zxAttr(ink: number, paper: number, bright = false, flash = false): number {
  return (flash ? 0x80 : 0) | (bright ? 0x40 : 0) | ((paper & 7) << 3) | (ink & 7);
}
