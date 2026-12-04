import { ByteReader, CorruptFileError, hasExtension } from '../core/bytes';
import { decodeCp437 } from '../core/codepages';
import type { Bytes, Cell, FormatHandler, Region, Resurrection, TableColumn } from '../core/types';

// ── Opcodes ───────────────────────────────────────────────────────────────────
const OP_BOF     = 0x0000;
const OP_EOF     = 0x0001;
const OP_RANGE   = 0x0006;
const OP_INTEGER = 0x000d;
const OP_NUMBER  = 0x000e;
const OP_LABEL   = 0x000f;
const OP_FORMULA = 0x0010;

/** Lotus 1-2-3 Release 2 sheet limits: 256 columns (A–IV) × 8,192 rows. */
const MAX_COLS = 256;
const MAX_ROWS = 8192;
const MAX_CELLS = 500_000;

/** Alignment prefix characters in LABEL records. */
const ALIGN: Record<string, string> = {
  "'": 'left',
  '"': 'right',
  '^': 'centre',
  '\\': 'fill',
};

/** Convert a 0-based column index to a spreadsheet letter (A, B, … Z, AA, AB, …). */
function colName(c: number): string {
  let s = '';
  c += 1;
  while (c > 0) {
    s = String.fromCharCode(0x40 + (c % 26 || 26)) + s;
    c = Math.floor((c - 1) / 26);
  }
  return s;
}

interface ParsedCell {
  col: number;
  row: number;
  value: Cell;
  alignment?: string;
}

interface WalkResult {
  version: number;
  maxCol: number;
  maxRow: number;
  cells: ParsedCell[];
  bofEnd: number;
  rangeEnd: number;
  cellsStart: number;
  cellsEnd: number;
  eofOffset: number;
}

/**
 * Walk every record in the WK1 file.  Returns cell data and byte-region
 * boundaries for the X-ray map.
 */
function walkRecords(bytes: Bytes): WalkResult {
  const r = new ByteReader(bytes);

  // BOF must be the very first record
  const bofOpcode = r.u16le();
  const bofLen    = r.u16le();
  if (bofOpcode !== OP_BOF) throw new CorruptFileError('The file does not start with a Lotus 1-2-3 BOF record.');
  if (bofLen < 2)           throw new CorruptFileError('The BOF record is too short to contain a version number.');
  const bofBodyStart = r.pos;
  const version = r.u16le();
  if (version < 0x0404 || version > 0x0406) {
    // Tolerate nearby version words written by clones and converters.
    if (version < 0x0400 || version > 0x040f) {
      throw new CorruptFileError(`Unexpected Lotus WK1 version 0x${version.toString(16).padStart(4, '0')}; expected 0x0404–0x0406.`);
    }
  }
  // skip any extra BOF bytes
  r.seek(bofBodyStart + bofLen);
  const bofEnd = r.pos;

  let rangeEnd   = bofEnd;
  let cellsStart = bofEnd;
  let cellsEnd   = bofEnd;
  let eofOffset  = bytes.length;

  let maxCol = 0;
  let maxRow = 0;
  const cells: ParsedCell[] = [];
  let seenCell = false;

  while (!r.eof) {
    const recStart  = r.pos;
    const opcode    = r.u16le();
    const recLen    = r.u16le();
    const bodyStart = r.pos;

    // validate length before reading body
    if (bodyStart + recLen > bytes.length) {
      throw new CorruptFileError(`Record at offset 0x${recStart.toString(16)} (opcode 0x${opcode.toString(16)}) has length ${recLen} that runs past the end of the file.`);
    }

    if (opcode === OP_EOF) {
      eofOffset = recStart;
      break;
    }

    if (opcode === OP_RANGE) {
      rangeEnd = bodyStart + recLen;
    }

    const isCellRecord = opcode === OP_INTEGER || opcode === OP_NUMBER ||
                         opcode === OP_LABEL   || opcode === OP_FORMULA;

    if (isCellRecord) {
      if (!seenCell) {
        cellsStart = recStart;
        seenCell   = true;
      }

      // All cell records share a 5-byte prefix: format u8, col u16, row u16
      if (recLen < 5) {
        r.seek(bodyStart + recLen);
        continue;
      }
      const cr   = new ByteReader(bytes, bodyStart);
      cr.u8();                   // format byte (not used in output)
      const col = cr.u16le();
      const row = cr.u16le();

      if (col >= MAX_COLS || row >= MAX_ROWS) {
        throw new CorruptFileError(`A cell claims to be at column ${col + 1}, row ${row + 1}, outside the 256 × 8,192 Lotus 1-2-3 sheet.`);
      }
      if (cells.length >= MAX_CELLS) throw new CorruptFileError('The worksheet holds implausibly many cells.');
      if (col > maxCol) maxCol = col;
      if (row > maxRow) maxRow = row;

      let value: Cell = null;
      let alignment: string | undefined;

      if (opcode === OP_INTEGER) {
        if (recLen >= 7) {
          const iv = cr.i16le();
          value = iv;
        }
      } else if (opcode === OP_NUMBER) {
        if (recLen >= 13) {
          const dv = new DataView(bytes.buffer, bytes.byteOffset + cr.pos, 8);
          value = dv.getFloat64(0, true);
        }
      } else if (opcode === OP_LABEL) {
        // body after prefix: NUL-terminated CP437 text with optional alignment prefix
        const textBytes: number[] = [];
        while (!cr.eof && cr.pos < bodyStart + recLen) {
          const b = cr.u8();
          if (b === 0) break;
          textBytes.push(b);
        }
        const raw = decodeCp437(Uint8Array.from(textBytes));
        if (raw.length > 0 && raw[0]! in ALIGN) {
          alignment = ALIGN[raw[0]!];
          value = raw.slice(1);
        } else {
          value = raw;
        }
      } else if (opcode === OP_FORMULA) {
        // body after prefix: 8-byte cached double result, then compiled formula
        if (recLen >= 13) {
          const dv = new DataView(bytes.buffer, bytes.byteOffset + cr.pos, 8);
          value = dv.getFloat64(0, true);
        }
      }

      cells.push({ col, row, value, alignment });
      cellsEnd = bodyStart + recLen;
    }

    r.seek(bodyStart + recLen);
  }

  return { version, maxCol, maxRow, cells, bofEnd, rangeEnd, cellsStart, cellsEnd, eofOffset };
}

export const lotusWk1: FormatHandler = {
  id: 'lotus-wk1',
  name: 'Lotus 1-2-3 Worksheet (.WK1)',
  family: 'data',
  extensions: ['wk1', 'wks'],
  born: 1983,
  died: 2013,
  origin: 'Lotus Development Corporation, Cambridge MA',
  causeOfDeath: 'Excel overtook it in the Windows era; IBM, which bought Lotus in 1995, retired 1-2-3 in 2013.',
  epitaph: 'The killer app that sold the IBM PC. Its cells held the numbers that ran the 1980s.',
  sample: 'ledger-of-the-dead.wk1',

  sniff(bytes, ctx) {
    if (bytes.length < 6) return 0;
    // opcode must be 0x0000 (BOF), length must be 2
    const opcode = (bytes[0]! | (bytes[1]! << 8));
    const len    = (bytes[2]! | (bytes[3]! << 8));
    if (opcode !== OP_BOF || len !== 2) return 0;
    const version = (bytes[4]! | (bytes[5]! << 8));
    // WK1 Release 2 versions
    if (version >= 0x0404 && version <= 0x0406) {
      return hasExtension(ctx.filename, this.extensions) ? 0.99 : 0.97;
    }
    // Plausible but not canonical version
    if (version >= 0x0400 && version <= 0x040f) {
      return hasExtension(ctx.filename, this.extensions) ? 0.90 : 0.80;
    }
    return 0;
  },

  decode(bytes): Resurrection {
    const w = walkRecords(bytes);

    // Build a sparse grid: grid[row][col] = value
    const grid: Map<number, Map<number, Cell>> = new Map();
    for (const cell of w.cells) {
      let rowMap = grid.get(cell.row);
      if (!rowMap) { rowMap = new Map(); grid.set(cell.row, rowMap); }
      rowMap.set(cell.col, cell.value);
    }

    // Column headers A, B, C…
    const numCols = w.maxCol + 1;
    const numRows = w.maxRow + 1;
    const columns: TableColumn[] = Array.from({ length: numCols }, (_, i) => ({
      name: colName(i),
      type: 'mixed',
    }));

    // Dense rows from row 0 to maxRow
    const rows: Cell[][] = [];
    for (let r = 0; r < numRows; r++) {
      const rowMap = grid.get(r);
      const row: Cell[] = Array.from({ length: numCols }, (_, c) => rowMap?.get(c) ?? null);
      rows.push(row);
    }

    // Regions
    const regions: Region[] = [
      { start: 0, end: w.bofEnd, label: 'BOF', tone: 'header' },
    ];
    if (w.rangeEnd > w.bofEnd) {
      regions.push({ start: w.bofEnd, end: w.rangeEnd, label: 'Dimensions / RANGE', tone: 'meta' });
    }
    if (w.cellsStart < w.cellsEnd) {
      regions.push({ start: w.cellsStart, end: w.cellsEnd, label: `Cells (${w.cells.length})`, tone: 'body' });
    }
    if (w.eofOffset < bytes.length) {
      regions.push({ start: w.eofOffset, end: bytes.length, label: 'EOF', tone: 'trailer' });
    }

    const versionLabel =
      w.version === 0x0404 ? '1-2-3 Release 1A (.WKS)' :
      w.version === 0x0405 ? 'Symphony' :
      w.version === 0x0406 ? '1-2-3 Release 2 (.WK1)' :
      `0x${w.version.toString(16).padStart(4, '0')}`;

    return {
      revived: { kind: 'table', columns, rows },
      meta: [
        ['Format',    'Lotus 1-2-3 WK1'],
        ['Version',   versionLabel],
        ['Dimensions', `${numRows} row${numRows === 1 ? '' : 's'} × ${numCols} column${numCols === 1 ? '' : 's'}`],
        ['Cells',     `${w.cells.length} non-empty`],
        ['Encoding',  'Code Page 437 (DOS)'],
      ],
      regions,
      warnings: [],
    };
  },
};
