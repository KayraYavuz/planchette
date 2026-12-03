import { packBits } from '../core/codecs';
import { MACPAINT_HEIGHT, MACPAINT_WIDTH } from '../formats/macpaint';
import { ByteWriter, packRowMsb } from './util';

/** Classic MacPaint fill patterns (8 bytes each) – a plausible subset, repeated to 38. */
const PATTERNS = [
  [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff],
  [0xdd, 0xff, 0x77, 0xff, 0xdd, 0xff, 0x77, 0xff],
  [0xaa, 0x55, 0xaa, 0x55, 0xaa, 0x55, 0xaa, 0x55],
  [0x88, 0x00, 0x22, 0x00, 0x88, 0x00, 0x22, 0x00],
  [0x80, 0x40, 0x20, 0x10, 0x08, 0x04, 0x02, 0x01],
  [0xff, 0x80, 0x80, 0x80, 0xff, 0x08, 0x08, 0x08],
];

export interface MacPaintOptions {
  /** Wrap in a 128-byte MacBinary header with this file name. */
  macBinaryName?: string;
}

/** Encode a 576 × 720 bitmap (1 = black) as a MacPaint document. */
export function encodeMacPaint(bits: ArrayLike<number>, opts: MacPaintOptions = {}): Uint8Array {
  const doc = new ByteWriter();
  doc.u32be(2);
  for (let i = 0; i < 38; i++) doc.bytes(PATTERNS[i % PATTERNS.length]!);
  doc.zeros(204);
  for (let y = 0; y < MACPAINT_HEIGHT; y++) {
    doc.bytes(packBits(packRowMsb(bits, y * MACPAINT_WIDTH, MACPAINT_WIDTH, 72)));
  }
  const data = doc.toBytes();
  if (!opts.macBinaryName) return data;
  const name = opts.macBinaryName.slice(0, 63);
  const mb = new ByteWriter();
  mb.u8(0, name.length).ascii(name, 63).ascii('PNTG').ascii('MPNT');
  mb.zeros(83 - mb.length);
  mb.u32be(data.length).u32be(0);
  mb.zeros(128 - mb.length);
  mb.bytes(data).align(128);
  return mb.toBytes();
}
