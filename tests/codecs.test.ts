import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CorruptFileError } from '../src/core/bytes';
import { crc16xmodem, entropy, packBits, unpackBits } from '../src/core/codecs';
import { CP037, CP437, decodeCp437, decodeEbcdic, encodeCp437, encodeEbcdic } from '../src/core/codepages';
import { tableToCsv } from '../src/core/exporters';
import type { Cell, TableResult } from '../src/core/types';

const bytes = (max = 2048) => fc.uint8Array({ maxLength: max });

describe('PackBits', () => {
  it('round-trips any byte string (Property: unpack ∘ pack = id)', () => {
    fc.assert(
      fc.property(bytes(), (data) => {
        const packed = packBits(data);
        expect(unpackBits(packed, 0, data.length).data).toEqual(data);
      }),
      { numRuns: 400 },
    );
  });

  it('never expands data by more than 1 byte per 128', () => {
    fc.assert(
      fc.property(bytes(), (data) => {
        expect(packBits(data).length).toBeLessThanOrEqual(data.length + Math.ceil(data.length / 128) + 1);
      }),
    );
  });

  it('reports truncated streams as CorruptFileError', () => {
    expect(() => unpackBits(Uint8Array.of(5, 1, 2), 0, 6)).toThrow(CorruptFileError);
  });
});

describe('CRC-16/XMODEM', () => {
  it('matches the standard check value', () => {
    expect(crc16xmodem(new TextEncoder().encode('123456789'))).toBe(0x31c3);
  });
});

describe('code pages', () => {
  it('CP437 has 256 distinct-enough glyphs with the classic box drawing set', () => {
    expect(CP437).toHaveLength(256);
    expect(CP437[0xdb]).toBe('█');
    expect(CP437[0xc9]).toBe('╔');
    expect(CP437[0x80]).toBe('Ç');
    expect(CP437[0xff]).toBe(' ');
  });

  it('EBCDIC CP037 maps letters, digits and punctuation', () => {
    expect(CP037).toHaveLength(256);
    expect(decodeEbcdic(Uint8Array.of(0xc8, 0xc5, 0xd3, 0xd3, 0xd6, 0x40, 0xf1, 0xf9, 0xf6, 0xf4, 0x5a))).toBe('HELLO 1964!');
  });

  it('round-trips printable ASCII through EBCDIC (Property)', () => {
    fc.assert(
      fc.property(fc.string({ unit: fc.constantFrom(...' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,;:!?()+-*/=<>\'"&%$#@_|'), maxLength: 200 }), (s) => {
        expect(decodeEbcdic(encodeEbcdic(s))).toBe(s);
      }),
    );
  });

  it('round-trips CP437 glyph strings (Property)', () => {
    const glyphs = CP437.slice(0x20, 0x7f).concat(CP437.slice(0x80, 0xff));
    fc.assert(
      fc.property(fc.string({ unit: fc.constantFrom(...glyphs), maxLength: 200 }), (s) => {
        expect(decodeCp437(encodeCp437(s))).toBe(s);
      }),
    );
  });
});

describe('entropy', () => {
  it('is 0 for constant data and 8 for a full byte cycle', () => {
    expect(entropy(new Uint8Array(1000))).toBe(0);
    expect(entropy(Uint8Array.from({ length: 256 }, (_, i) => i))).toBeCloseTo(8, 6);
  });
});

/** Minimal RFC 4180 parser used to verify the CSV exporter. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\r' && text[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else cell += c;
  }
  return rows;
}

describe('CSV exporter', () => {
  it('produces CSV that parses back to the same cells (Property)', () => {
    const cell: fc.Arbitrary<Cell> = fc.oneof(fc.string({ maxLength: 12 }), fc.integer(), fc.boolean(), fc.constant(null));
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5 }).chain((n) => fc.tuple(fc.constant(n), fc.array(fc.array(cell, { minLength: n, maxLength: n }), { maxLength: 8 }))), ([n, rows]) => {
        const t: TableResult = { kind: 'table', columns: Array.from({ length: n }, (_, i) => ({ name: `C${i}`, type: 'Character' })), rows };
        const parsed = parseCsv(tableToCsv(t));
        expect(parsed[0]).toEqual(t.columns.map((c) => c.name));
        rows.forEach((r, i) => {
          expect(parsed[i + 1]).toEqual(r.map((v) => (v === null ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v))));
        });
      }),
    );
  });
});
