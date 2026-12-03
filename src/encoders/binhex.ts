import { crc16xmodem } from '../core/codecs';
import { BINHEX_ALPHABET } from '../formats/binhex';
import { ByteWriter } from './util';

function rle90(data: Uint8Array): number[] {
  const out: number[] = [];
  let i = 0;
  while (i < data.length) {
    const b = data[i]!;
    let run = 1;
    while (i + run < data.length && data[i + run] === b && run < 255) run++;
    const lit = b === 0x90 ? [0x90, 0x00] : [b];
    if (run >= 3) {
      out.push(...lit, 0x90, run);
    } else {
      for (let k = 0; k < run; k++) out.push(...lit);
    }
    i += run;
  }
  return out;
}

/** Encode a Mac file (both forks) as BinHex 4.0 text. */
export function encodeBinHex(name: string, type: string, creator: string, data: Uint8Array, rsrc: Uint8Array = new Uint8Array()): string {
  const header = new ByteWriter().u8(name.length).ascii(name).u8(0).ascii(type, 4, 0x20).ascii(creator, 4, 0x20).u16be(0).u32be(data.length).u32be(rsrc.length).toBytes();
  const w = new ByteWriter().bytes(header).u16be(crc16xmodem(header));
  w.bytes(data).u16be(crc16xmodem(data)).bytes(rsrc).u16be(crc16xmodem(rsrc));
  const packed = rle90(w.toBytes());
  let text = '';
  for (let i = 0; i < packed.length; i += 3) {
    const a = packed[i]!;
    const b = packed[i + 1];
    const c = packed[i + 2];
    text += BINHEX_ALPHABET[a >> 2]!;
    text += BINHEX_ALPHABET[((a << 4) | ((b ?? 0) >> 4)) & 63]!;
    if (b !== undefined) text += BINHEX_ALPHABET[((b << 2) | ((c ?? 0) >> 6)) & 63]!;
    if (c !== undefined) text += BINHEX_ALPHABET[c & 63]!;
  }
  const body = ':' + text + ':';
  const lines: string[] = [];
  for (let i = 0; i < body.length; i += 64) lines.push(body.slice(i, i + 64));
  return `(This file must be converted with BinHex 4.0)\n${lines.join('\n')}\n`;
}
