import { encodeCp437 } from '../core/codepages';
import { ByteWriter } from './util';

export type WkCellValue = number | string | null;

export interface WkCell {
  col: number;
  row: number;
  value: WkCellValue;
  /** Alignment prefix for string cells. Default: left ('). */
  alignment?: 'left' | 'right' | 'centre' | 'fill';
}

export interface WkWorksheet {
  cells: WkCell[];
  /** BOF version word. Default 0x0406 (1-2-3 Release 2, .WK1). */
  version?: number;
}

const ALIGN_PREFIX: Record<string, string> = {
  left:   "'",
  right:  '"',
  centre: '^',
  fill:   '\\',
};

/** Write a 4-byte record header: opcode u16le, length u16le. */
function header(w: ByteWriter, opcode: number, length: number): void {
  w.u16le(opcode).u16le(length);
}

/** Encode a Lotus 1-2-3 WK1 file from a sparse grid of cells. */
export function encodeWk1(sheet: WkWorksheet): Uint8Array {
  const w     = new ByteWriter();
  const ver   = sheet.version ?? 0x0406;

  // ── BOF (0x0000, length 2) ────────────────────────────────────────────────
  header(w, 0x0000, 2);
  w.u16le(ver);

  // ── RANGE (0x0006, length 16): start and end col/row ─────────────────────
  let maxCol = 0;
  let maxRow = 0;
  for (const c of sheet.cells) {
    if (c.col > maxCol) maxCol = c.col;
    if (c.row > maxRow) maxRow = c.row;
  }
  header(w, 0x0006, 16);
  w.u16le(0).u16le(0).u16le(maxCol).u16le(maxRow);  // start, end (col-row pairs)
  w.u16le(0).u16le(0).u16le(maxCol).u16le(maxRow);  // repeated for WK1 compatibility

  // ── Cell records ─────────────────────────────────────────────────────────
  for (const cell of sheet.cells) {
    const { col, row, value } = cell;
    const fmt = 0xff; // unformatted

    if (value === null || value === undefined) {
      continue; // sparse: skip empty cells
    }

    if (typeof value === 'number') {
      // INTEGER if the value fits in a signed 16-bit integer, otherwise NUMBER
      // -0 must stay a NUMBER: the INTEGER record cannot carry the sign of zero.
      if (Number.isInteger(value) && !Object.is(value, -0) && value >= -32768 && value <= 32767) {
        // INTEGER (0x000D): fmt u8, col u16, row u16, value i16  → 7 bytes body
        header(w, 0x000d, 7);
        w.u8(fmt).u16le(col).u16le(row);
        // i16le
        const iv = value < 0 ? value + 65536 : value;
        w.u16le(iv);
      } else {
        // NUMBER (0x000E): fmt u8, col u16, row u16, ieee64 le  → 13 bytes body
        header(w, 0x000e, 13);
        w.u8(fmt).u16le(col).u16le(row);
        const buf = new ArrayBuffer(8);
        new DataView(buf).setFloat64(0, value, true);
        w.bytes(new Uint8Array(buf));
      }
    } else {
      // LABEL (0x000F): fmt u8, col u16, row u16, NUL-terminated CP437 text
      const prefix = ALIGN_PREFIX[cell.alignment ?? 'left']!;
      const encoded = encodeCp437(prefix + String(value));
      // body = 5 prefix bytes + encoded bytes + 1 NUL
      header(w, 0x000f, 5 + encoded.length + 1);
      w.u8(fmt).u16le(col).u16le(row);
      w.bytes(encoded);
      w.u8(0x00); // NUL terminator
    }
  }

  // ── EOF (0x0001, length 0) ────────────────────────────────────────────────
  header(w, 0x0001, 0);

  return w.toBytes();
}
