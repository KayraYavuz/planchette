import type { Cell } from '../core/types';
import { ByteWriter } from './util';

export interface DbfFieldSpec {
  name: string;
  type: 'C' | 'N' | 'L' | 'D';
  length: number;
  decimals?: number;
}

export interface DbfTable {
  fields: DbfFieldSpec[];
  rows: Cell[][];
  deleted?: boolean[];
  /** [year, month, day] of last update. */
  updated?: [number, number, number];
  /** Language driver byte (0x03 = Windows ANSI). Default 0x01 (CP437). */
  language?: number;
}

function formatCell(f: DbfFieldSpec, v: Cell): string {
  const len = f.length;
  if (v === null) return ' '.repeat(len);
  switch (f.type) {
    case 'N':
      return (typeof v === 'number' ? v.toFixed(f.decimals ?? 0) : String(v)).padStart(len).slice(-len);
    case 'L':
      return (v === true ? 'T' : v === false ? 'F' : '?').padEnd(len);
    case 'D':
      return String(v).replace(/-/g, '').padEnd(len).slice(0, len);
    default:
      return String(v).padEnd(len).slice(0, len);
  }
}

/** Encode a dBase III table (version 0x03). */
export function encodeDbf(t: DbfTable): Uint8Array {
  const recordLength = 1 + t.fields.reduce((n, f) => n + f.length, 0);
  const headerLength = 32 + t.fields.length * 32 + 1;
  const [y, m, d] = t.updated ?? [1989, 10, 31];
  const w = new ByteWriter();
  w.u8(0x03, y - 1900, m, d).u32le(t.rows.length).u16le(headerLength).u16le(recordLength).zeros(17).u8(t.language ?? 0x01).zeros(2);
  for (const f of t.fields) {
    w.ascii(f.name.toUpperCase().slice(0, 10), 11).ascii(f.type).zeros(4).u8(f.length, f.decimals ?? 0).zeros(14);
  }
  w.u8(0x0d);
  t.rows.forEach((row, i) => {
    w.u8(t.deleted?.[i] ? 0x2a : 0x20);
    t.fields.forEach((f, k) => {
      for (const ch of formatCell(f, row[k] ?? null)) w.u8(ch.charCodeAt(0) < 256 ? ch.charCodeAt(0) : 0x3f);
    });
  });
  w.u8(0x1a);
  return w.toBytes();
}
