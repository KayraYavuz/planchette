import type { AnsiResult } from '../core/types';
import { ByteWriter } from './util';

const VGA_TO_ANSI = [0, 4, 2, 6, 1, 5, 3, 7];

export interface SauceInput {
  title: string;
  author: string;
  group: string;
  date: string; // YYYYMMDD
  iceColors?: boolean;
  comments?: string[];
}

/**
 * Encode a character grid as ANSI.SYS escape sequences. Bright foregrounds use bold (1);
 * bright backgrounds use blink (5) and require iCE colours.
 */
export function encodeAnsi(grid: Omit<AnsiResult, 'kind'>, opts: { trimRight?: boolean; sauce?: SauceInput } = {}): Uint8Array {
  const w = new ByteWriter();
  const esc = (s: string) => w.u8(0x1b).ascii(`[${s}`);
  esc('0m');
  let cur = -1;
  for (let y = 0; y < grid.rows; y++) {
    let last = grid.columns - 1;
    if (opts.trimRight) {
      while (last >= 0) {
        const i = y * grid.columns + last;
        if (grid.chars[i] === 0x20 && grid.bg[i] === 0) last--;
        else break;
      }
    }
    for (let x = 0; x <= last; x++) {
      const i = y * grid.columns + x;
      const fg = grid.fg[i]!;
      const bg = grid.bg[i]!;
      const key = (bg << 4) | fg;
      if (key !== cur) {
        const parts = ['0'];
        if (fg & 8) parts.push('1');
        if (bg & 8) parts.push('5');
        parts.push(String(30 + VGA_TO_ANSI[fg & 7]!), String(40 + VGA_TO_ANSI[bg & 7]!));
        esc(`${parts.join(';')}m`);
        cur = key;
      }
      w.u8(grid.chars[i]!);
    }
    if (last < grid.columns - 1 || y < grid.rows - 1) w.u8(0x0d, 0x0a);
  }
  esc('0m');
  if (opts.sauce) {
    const s = opts.sauce;
    const dataSize = w.length;
    w.u8(0x1a);
    const comments = s.comments ?? [];
    if (comments.length) {
      w.ascii('COMNT');
      for (const c of comments) w.ascii(c.slice(0, 64), 64, 0x20);
    }
    w.ascii('SAUCE00').ascii(s.title.slice(0, 35), 35, 0x20).ascii(s.author.slice(0, 20), 20, 0x20).ascii(s.group.slice(0, 20), 20, 0x20);
    w.ascii(s.date.slice(0, 8), 8, 0x20).u32le(dataSize).u8(1, 1).u16le(grid.columns).u16le(grid.rows).u16le(0).u16le(0);
    w.u8(comments.length, s.iceColors ? 1 : 0).ascii('IBM VGA', 22, 0);
  }
  return w.toBytes();
}
