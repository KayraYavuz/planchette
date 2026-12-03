import { CorruptFileError, hasExtension, readAscii, u16le, u32le } from '../core/bytes';
import { decodeCp437, decodeWith } from '../core/codepages';
import type { Bytes, Cell, FormatHandler, Region, Resurrection, TableColumn } from '../core/types';

const VERSIONS: Record<number, string> = {
  0x02: 'FoxBASE',
  0x03: 'dBase III / IV (no memo)',
  0x04: 'dBase IV / 7',
  0x30: 'Visual FoxPro',
  0x31: 'Visual FoxPro (autoincrement)',
  0x43: 'dBase IV SQL table',
  0x63: 'dBase IV SQL system',
  0x83: 'dBase III+ with memo',
  0x8b: 'dBase IV with memo',
  0xcb: 'dBase IV SQL with memo',
  0xf5: 'FoxPro 2.x with memo',
  0xfb: 'FoxBASE with memo',
};

const ANSI_DRIVERS = new Set([0x03, 0x57, 0x58, 0x59, 0xc8, 0xc9, 0xca, 0xcb]);

export interface DbfField {
  name: string;
  type: string;
  length: number;
  decimals: number;
  offset: number;
}

interface DbfHeader {
  version: number;
  updated: string;
  records: number;
  headerLength: number;
  recordLength: number;
  language: number;
  fields: DbfField[];
}

function readHeader(bytes: Bytes): DbfHeader {
  if (bytes.length < 33) throw new CorruptFileError('Too short to be a dBase table.');
  const version = bytes[0]!;
  if (!(version in VERSIONS)) throw new CorruptFileError(`Unknown dBase version byte 0x${version.toString(16)}.`);
  const yy = bytes[1]!;
  const mm = bytes[2]!;
  const dd = bytes[3]!;
  const year = 1900 + yy; // dBase stores years since 1900
  const records = u32le(bytes, 4);
  const headerLength = u16le(bytes, 8);
  const recordLength = u16le(bytes, 10);
  const language = bytes[29]!;
  if (headerLength < 33 || headerLength > bytes.length) throw new CorruptFileError('The dBase header length points outside the file.');
  if (recordLength < 1) throw new CorruptFileError('The dBase record length is zero.');
  const fields: DbfField[] = [];
  let offset = 1; // byte 0 of each record is the deletion flag
  for (let at = 32; at + 32 <= headerLength && bytes[at] !== 0x0d; at += 32) {
    const rawName = bytes.subarray(at, at + 11);
    const nul = rawName.indexOf(0);
    const name = readAscii(rawName, 0, nul < 0 ? 11 : nul).trim();
    const type = String.fromCharCode(bytes[at + 11]!);
    const length = bytes[at + 16]!;
    const decimals = bytes[at + 17]!;
    if (!/^[A-Za-z0-9_ ]*$/.test(name)) throw new CorruptFileError(`Field ${fields.length + 1} has an unreadable name.`);
    fields.push({ name: name || `FIELD${fields.length + 1}`, type, length, decimals, offset });
    offset += length;
    if (fields.length > 1024) throw new CorruptFileError('Too many fields for a dBase table.');
  }
  if (!fields.length) throw new CorruptFileError('The table defines no fields.');
  if (offset > recordLength) throw new CorruptFileError('The fields are wider than the declared record length.');
  return {
    version,
    updated: `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`,
    records,
    headerLength,
    recordLength,
    language,
    fields,
  };
}

function typeName(f: DbfField): string {
  return (
    {
      C: `Character(${f.length})`,
      N: f.decimals ? `Numeric(${f.length},${f.decimals})` : `Numeric(${f.length})`,
      F: `Float(${f.length},${f.decimals})`,
      L: 'Logical',
      D: 'Date',
      M: 'Memo',
      I: 'Integer',
      Y: 'Currency',
      B: 'Double',
      T: 'DateTime',
      G: 'General (OLE)',
      '0': 'Null flags',
    }[f.type] ?? `Type ${f.type}`
  );
}

function parseCell(f: DbfField, raw: Bytes, decode: (b: Bytes) => string): Cell {
  switch (f.type) {
    case 'N':
    case 'F': {
      const s = readAscii(raw, 0, raw.length).trim();
      if (!s || /^\*+$/.test(s)) return null;
      const n = Number(s);
      return Number.isFinite(n) ? n : s;
    }
    case 'L': {
      const c = String.fromCharCode(raw[0] ?? 0x3f).toUpperCase();
      return 'TY'.includes(c) ? true : 'FN'.includes(c) ? false : null;
    }
    case 'D': {
      const s = readAscii(raw, 0, raw.length).trim();
      if (!/^\d{8}$/.test(s)) return null;
      return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
    }
    case 'I':
      return raw.length >= 4 ? (raw[0]! | (raw[1]! << 8) | (raw[2]! << 16) | (raw[3]! << 24)) : null;
    case 'B':
      return raw.length >= 8 ? new DataView(raw.buffer, raw.byteOffset, 8).getFloat64(0, true) : null;
    case 'Y':
      return raw.length >= 8 ? Number(new DataView(raw.buffer, raw.byteOffset, 8).getBigInt64(0, true)) / 10000 : null;
    case 'M':
    case 'G': {
      const s = readAscii(raw, 0, raw.length).trim();
      const block = raw.length === 4 ? u32le(raw, 0) : Number(s);
      return block ? `[memo block ${block}]` : null;
    }
    default:
      return decode(raw).replace(/\0+$/, '').trimEnd();
  }
}

export const dbase: FormatHandler = {
  id: 'dbase',
  name: 'dBase / FoxPro table (.DBF)',
  family: 'data',
  extensions: ['dbf'],
  born: 1980,
  died: 2000,
  origin: 'Ashton-Tate dBase II / III, later Borland & Microsoft FoxPro',
  causeOfDeath: 'SQL databases and Access took over; Excel 2007 dropped .DBF saving.',
  epitaph: 'Every 1980s small business kept its secrets in fixed-width records here.',
  sample: 'haunts.dbf',

  sniff(bytes, ctx) {
    if (bytes.length < 65 || !(bytes[0]! in VERSIONS)) return 0;
    const mm = bytes[2]!;
    const dd = bytes[3]!;
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return 0;
    try {
      const h = readHeader(bytes);
      const expected = h.headerLength + h.records * h.recordLength;
      if (expected > bytes.length + 1 || expected < bytes.length - 512) return 0.3;
      return hasExtension(ctx.filename, this.extensions) ? 0.98 : 0.9;
    } catch {
      return 0;
    }
  },

  decode(bytes): Resurrection {
    const h = readHeader(bytes);
    const ansi = ANSI_DRIVERS.has(h.language);
    const decode = ansi ? (b: Bytes) => decodeWith('windows-1252', b) : decodeCp437;
    const available = Math.floor((bytes.length - h.headerLength) / h.recordLength);
    const count = Math.min(h.records, available);
    const fields = h.fields.filter((f) => f.type !== '0');
    const columns: TableColumn[] = fields.map((f) => ({ name: f.name, type: typeName(f) }));
    const rows: Cell[][] = [];
    const deleted: boolean[] = [];
    for (let r = 0; r < count; r++) {
      const at = h.headerLength + r * h.recordLength;
      const flag = bytes[at]!;
      if (flag === 0x1a) break;
      deleted.push(flag === 0x2a);
      rows.push(fields.map((f) => parseCell(f, bytes.subarray(at + f.offset, at + f.offset + f.length), decode)));
    }
    const ghosts = deleted.filter(Boolean).length;
    const regions: Region[] = [
      { start: 0, end: 32, label: 'Table header', tone: 'header' },
      { start: 32, end: h.headerLength, label: `Field descriptors (${h.fields.length})`, tone: 'index' },
      { start: h.headerLength, end: h.headerLength + rows.length * h.recordLength, label: `Records (${rows.length})`, tone: 'body' },
    ];
    const tail = h.headerLength + rows.length * h.recordLength;
    if (tail < bytes.length) regions.push({ start: tail, end: bytes.length, label: 'End-of-file marker', tone: 'trailer' });
    const warnings: string[] = [];
    if (count < h.records) warnings.push(`The header promises ${h.records} records but only ${count} fit in the file.`);
    if (h.version === 0x83 || h.version === 0x8b || h.version === 0xf5) {
      warnings.push('Memo text lives in a separate .DBT/.FPT file; memo fields show their block numbers.');
    }
    return {
      revived: { kind: 'table', columns, rows, deleted },
      meta: [
        ['Dialect', VERSIONS[h.version]!],
        ['Last updated', h.updated],
        ['Records', `${rows.length.toLocaleString('en-US')} (${ghosts} deleted ghost${ghosts === 1 ? '' : 's'})`],
        ['Fields', h.fields.map((f) => `${f.name} ${f.type}`).join(', ')],
        ['Record length', `${h.recordLength} bytes`],
        ['Text encoding', ansi ? 'Windows-1252 (ANSI driver)' : 'Code page 437 (DOS)'],
      ],
      regions,
      warnings,
    };
  },
};
