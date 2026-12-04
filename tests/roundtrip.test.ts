/**
 * Property-based round-trip tests: for every dead format, decode(encode(x)) must give back x.
 * These are the "correctness properties" from .kiro/specs/format-necropolis/design.md.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { RGB } from '../src/core/bytes';
import { encodeWk1 } from '../src/encoders/lotus-wk1';
import { lotusWk1 } from '../src/formats/lotus-wk1';
import type { TextRun } from '../src/core/types';
import { encodeAnsi } from '../src/encoders/ansi';
import { encodeBinHex } from '../src/encoders/binhex';
import { encodeCardfile } from '../src/encoders/cardfile';
import { encodeDbf, type DbfFieldSpec } from '../src/encoders/dbase';
import { encodeIlbm } from '../src/encoders/iff-ilbm';
import { encodeKoala } from '../src/encoders/koala';
import { encodePunchedCards } from '../src/encoders/legacy-text';
import { encodeMacPaint } from '../src/encoders/macpaint';
import { encodeNetpbm } from '../src/encoders/netpbm';
import { encodePcx } from '../src/encoders/pcx';
import { base64BlockText, uuencodeText } from '../src/encoders/uuencode';
import { encodeWordStar } from '../src/encoders/wordstar';
import { encodeWrite } from '../src/encoders/write';
import { encodeXbm } from '../src/encoders/xbm';
import { encodeZx } from '../src/encoders/zx-scr';
import { ansi } from '../src/formats/ansi';
import { binhex } from '../src/formats/binhex';
import { cardfile } from '../src/formats/cardfile';
import { dbase } from '../src/formats/dbase';
import { iffIlbm } from '../src/formats/iff-ilbm';
import { C64_PALETTE, koala } from '../src/formats/koala';
import { legacyText } from '../src/formats/legacy-text';
import { macpaint } from '../src/formats/macpaint';
import { netpbm } from '../src/formats/netpbm';
import { pcx } from '../src/formats/pcx';
import { uuencode } from '../src/formats/uuencode';
import { wordstar } from '../src/formats/wordstar';
import { write } from '../src/formats/write';
import { xbm } from '../src/formats/xbm';
import { zxScr } from '../src/formats/zx-scr';
import { holdPlanchette } from '../src/core/seance';
import type { ImageResult, Revived } from '../src/core/types';

const latin = (s: string) => new TextEncoder().encode(s);
const latin1 = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));

function asImage(r: Revived): ImageResult {
  if (r.kind !== 'image') throw new Error(`expected image, got ${r.kind}`);
  return r;
}

function pixel(img: ImageResult, i: number): [number, number, number, number] {
  return [img.rgba[i * 4]!, img.rgba[i * 4 + 1]!, img.rgba[i * 4 + 2]!, img.rgba[i * 4 + 3]!];
}

const dims = (maxW = 40, maxH = 24) => fc.record({ width: fc.integer({ min: 1, max: maxW }), height: fc.integer({ min: 1, max: maxH }) });
const rgb: fc.Arbitrary<RGB> = fc.tuple(fc.nat(255), fc.nat(255), fc.nat(255));

describe('image formats round-trip', () => {
  it('MacPaint: any 576×720 bitmap survives PackBits and an optional MacBinary wrapper', () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 720, maxLength: 720 }), fc.boolean(), (seed, wrap) => {
        // Expand a compact seed into a structured bitmap (runs + noise) to exercise both RLE paths.
        const bits = new Uint8Array(576 * 720);
        for (let y = 0; y < 720; y++) for (let x = 0; x < 576; x++) bits[y * 576 + x] = (seed[y]! >> (x % 8)) & (x < seed[y]! * 2 ? 1 : 0);
        const file = encodeMacPaint(bits, wrap ? { macBinaryName: 'Spooky' } : {});
        expect(macpaint.sniff(file, {})).toBeGreaterThan(0.3);
        const img = asImage(macpaint.decode(file, {}).revived);
        for (let i = 0; i < bits.length; i += 97) expect(pixel(img, i)[0]).toBe(bits[i] ? 0 : 255);
      }),
      { numRuns: 12 },
    );
  });

  it('PCX: 256-colour, EGA planar, 24-bit and mono images decode to the same pixels', () => {
    fc.assert(
      fc.property(dims(), fc.constantFrom('vga256', 'ega16', 'rgb24', 'mono') as fc.Arbitrary<'vga256' | 'ega16' | 'rgb24' | 'mono'>, fc.array(rgb, { minLength: 256, maxLength: 256 }), fc.integer(), ({ width, height }, mode, palette, seed) => {
        const n = width * height;
        const levels = mode === 'vga256' ? 256 : mode === 'ega16' ? 16 : 2;
        const indices = Array.from({ length: n }, (_, i) => Math.abs((seed * (i + 7)) ^ (i * 2654435761)) % levels);
        const rgbData = Array.from({ length: n * 3 }, (_, i) => (seed + i * 31) & 255);
        const file = encodePcx({ width, height, mode, indices, rgb: rgbData, palette });
        expect(pcx.sniff(file, {})).toBeGreaterThan(0.8);
        const img = asImage(pcx.decode(file, {}).revived);
        expect([img.width, img.height]).toEqual([width, height]);
        for (let i = 0; i < n; i++) {
          const [r, g, b] = pixel(img, i);
          const expected = mode === 'rgb24' ? [rgbData[i * 3], rgbData[i * 3 + 1], rgbData[i * 3 + 2]] : mode === 'mono' ? (indices[i] ? [255, 255, 255] : [0, 0, 0]) : palette[indices[i]!]!;
          expect([r, g, b]).toEqual([...expected]);
        }
      }),
      { numRuns: 60 },
    );
  });

  it('IFF ILBM: interleaved bitplanes (1–8 planes, compressed or not) and chunky PBM decode exactly', () => {
    fc.assert(
      fc.property(dims(), fc.integer({ min: 1, max: 8 }), fc.boolean(), fc.boolean(), fc.integer(), ({ width, height }, planes, compress, chunky, seed) => {
        const colours = 1 << (chunky ? 8 : planes);
        const palette: RGB[] = Array.from({ length: colours }, (_, i) => [(i * 37 + seed) & 255, (i * 91) & 255, (i * 53 + 7) & 255]);
        const values = Array.from({ length: width * height }, (_, i) => Math.abs(seed ^ (i * 40503)) % colours);
        const file = encodeIlbm({ width, height, planes, values, palette, compress, chunky });
        expect(iffIlbm.sniff(file, {})).toBeGreaterThan(0.9);
        const img = asImage(iffIlbm.decode(file, {}).revived);
        for (let i = 0; i < values.length; i++) expect(pixel(img, i).slice(0, 3)).toEqual([...palette[values[i]!]!]);
      }),
      { numRuns: 80 },
    );
  });

  it('ZX Spectrum: bitmap thirds and attributes map back to the right ink/paper', () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 6912, maxLength: 6912 }), (raw) => {
        const bits = new Uint8Array(256 * 192);
        for (let i = 0; i < bits.length; i++) bits[i] = (raw[i % 6144]! >> (i % 8)) & 1;
        const attrs = raw.subarray(6144).map((a) => a & 0x7f); // no flash so frame 0 is canonical
        const file = encodeZx(bits, attrs);
        const img = asImage(zxScr.decode(file, {}).revived);
        for (let i = 0; i < bits.length; i += 53) {
          const x = i % 256;
          const y = Math.floor(i / 256);
          const attr = attrs[Math.floor(y / 8) * 32 + Math.floor(x / 8)]!;
          const index = bits[i] ? attr & 7 : (attr >> 3) & 7;
          const level = attr & 0x40 ? 255 : 215;
          const expected = [index & 2 ? level : 0, index & 4 ? level : 0, index & 1 ? level : 0];
          expect(pixel(img, i).slice(0, 3)).toEqual(expected);
        }
      }),
      { numRuns: 25 },
    );
  });

  it('Koala: cells with ≤ 3 colours plus background are reproduced exactly', () => {
    fc.assert(
      fc.property(fc.nat(15), fc.array(fc.tuple(fc.nat(15), fc.nat(15), fc.nat(15)), { minLength: 1000, maxLength: 1000 }), fc.integer(), (bg, cellColours, seed) => {
        const pixels = new Uint8Array(160 * 200);
        for (let y = 0; y < 200; y++) {
          for (let x = 0; x < 160; x++) {
            const cell = Math.floor(y / 8) * 40 + Math.floor(x / 4);
            const choice = Math.abs(seed ^ (x * 7 + y * 13)) % 4;
            pixels[y * 160 + x] = choice === 0 ? bg : cellColours[cell]![choice - 1]!;
          }
        }
        const img = asImage(koala.decode(encodeKoala(pixels, bg), {}).revived);
        for (let y = 0; y < 200; y += 3) {
          for (let x = 0; x < 160; x += 5) {
            expect(pixel(img, y * 320 + x * 2).slice(0, 3)).toEqual([...C64_PALETTE[pixels[y * 160 + x]!]!]);
          }
        }
      }),
      { numRuns: 15 },
    );
  });

  it('Netpbm: all six variants (P1–P6) round-trip, including 16-bit samples', () => {
    fc.assert(
      fc.property(dims(24, 16), fc.constantFrom(1, 2, 3, 4, 5, 6) as fc.Arbitrary<1 | 2 | 3 | 4 | 5 | 6>, fc.constantFrom(1, 15, 255, 65535), fc.integer(), ({ width, height }, kind, maxvalChoice, seed) => {
        const bitmap = kind === 1 || kind === 4;
        const maxval = bitmap ? 1 : maxvalChoice;
        const per = kind === 3 || kind === 6 ? 3 : 1;
        const samples = Array.from({ length: width * height * per }, (_, i) => Math.abs(seed ^ (i * 69069)) % (maxval + 1));
        const img = asImage(netpbm.decode(encodeNetpbm({ kind, width, height, samples, maxval, comment: 'boo' }), {}).revived);
        for (let i = 0; i < width * height; i++) {
          const scale = (v: number) => Math.round((v / maxval) * 255);
          const expected = bitmap ? Array(3).fill(samples[i] ? 0 : 255) : per === 3 ? [scale(samples[i * 3]!), scale(samples[i * 3 + 1]!), scale(samples[i * 3 + 2]!)] : Array(3).fill(scale(samples[i]!));
          expect(pixel(img, i).slice(0, 3)).toEqual(expected);
        }
      }),
      { numRuns: 80 },
    );
  });

  it('XBM: LSB-first C arrays round-trip', () => {
    fc.assert(
      fc.property(dims(40, 40), fc.integer(), ({ width, height }, seed) => {
        const bits = Array.from({ length: width * height }, (_, i) => (Math.abs(seed ^ (i * 2246822519)) >> 3) & 1);
        const img = asImage(xbm.decode(encodeXbm('ghost', width, height, bits, [1, 2]), {}).revived);
        bits.forEach((b, i) => expect(pixel(img, i)[0]).toBe(b ? 0 : 255));
      }),
      { numRuns: 80 },
    );
  });
});

/** Normalised runs: non-empty text, adjacent runs differ in formatting. */
function normalise(runs: TextRun[]): TextRun[] {
  const out: TextRun[] = [];
  const key = (r: TextRun) => `${!!r.bold}${!!r.italic}${!!r.underline}${!!r.strike}`;
  for (const r of runs) {
    if (!r.text) continue;
    const clean: TextRun = { text: r.text };
    if (r.bold) clean.bold = true;
    if (r.italic) clean.italic = true;
    if (r.underline) clean.underline = true;
    if (r.strike) clean.strike = true;
    const last = out[out.length - 1];
    if (last && key(last) === key(clean)) last.text += clean.text;
    else out.push(clean);
  }
  return out;
}

const word = fc.string({ unit: fc.constantFrom(...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'), minLength: 1, maxLength: 9 });
const sentence = fc.array(word, { minLength: 1, maxLength: 14 }).map((ws) => ws.join(' '));

describe('document formats round-trip', () => {
  it('Write: formatted runs (bold / italic / underline) survive the CHP pages', () => {
    const run = fc.record({ text: fc.oneof(sentence, sentence.map((s) => `${s}\n`), fc.constant(' — é ü ß ')), bold: fc.boolean(), italic: fc.boolean(), underline: fc.boolean() });
    fc.assert(
      fc.property(fc.array(run, { minLength: 1, maxLength: 40 }), (raw) => {
        const runs = normalise(raw.map((r) => ({ ...r, text: r.text.replace('—', '-') })));
        fc.pre(runs.length > 0);
        const res = write.decode(encodeWrite(runs), {}).revived;
        if (res.kind !== 'text') throw new Error('expected text');
        expect(normalise(res.runs!)).toEqual(runs);
      }),
      { numRuns: 150 },
    );
  });

  it('WordStar: high-bit words, soft returns and print toggles decode to the original runs', () => {
    const run = fc.record({ text: sentence, bold: fc.boolean(), italic: fc.boolean(), underline: fc.boolean(), strike: fc.boolean() });
    fc.assert(
      fc.property(fc.array(run, { minLength: 1, maxLength: 20 }), fc.integer({ min: 20, max: 70 }), (raw, margin) => {
        // Separate runs with single spaces or newlines, as a writer would.
        const runs = normalise(raw.map((r, i) => ({ ...r, text: (i ? (i % 4 === 0 ? '\n' : ' ') : '') + r.text })));
        const file = encodeWordStar(runs, { margin, dotCommands: ['.op', '.he Kiroween'] });
        const res = wordstar.decode(file, {}).revived;
        if (res.kind !== 'text') throw new Error('expected text');
        expect(res.text).toBe(runs.map((r) => r.text).join(''));
        expect(normalise(res.runs!)).toEqual(runs);
      }),
      { numRuns: 150 },
    );
  });

  it('Cardfile: titles, bodies and pictures round-trip', () => {
    const card = fc.record({
      title: word,
      body: fc.array(sentence, { maxLength: 4 }).map((l) => l.join('\n')),
      picture: fc.option(fc.record({ width: fc.integer({ min: 1, max: 30 }), height: fc.integer({ min: 1, max: 20 }), seed: fc.integer() }), { nil: undefined }),
    });
    fc.assert(
      fc.property(fc.array(card, { minLength: 1, maxLength: 12 }), (cards) => {
        const input = cards.map((c) => ({
          title: c.title,
          body: c.body,
          ...(c.picture ? { picture: { width: c.picture.width, height: c.picture.height, bits: Array.from({ length: c.picture.width * c.picture.height }, (_, i) => (c.picture!.seed >> (i % 31)) & 1) } } : {}),
        }));
        const res = cardfile.decode(encodeCardfile(input), {}).revived;
        if (res.kind !== 'cards') throw new Error('expected cards');
        expect(res.cards.map((c) => [c.title, c.body])).toEqual(input.map((c) => [c.title, c.body]));
        res.cards.forEach((c, i) => {
          const pic = input[i]!.picture;
          expect(!!c.picture).toBe(!!pic);
          if (pic && c.picture) pic.bits.forEach((b, k) => expect(c.picture!.rgba[k * 4]).toBe(b ? 0 : 255));
        });
      }),
      { numRuns: 100 },
    );
  });

  it('dBase: typed fields and deleted (ghost) records round-trip', () => {
    const fields: DbfFieldSpec[] = [
      { name: 'NAME', type: 'C', length: 12 },
      { name: 'AGE', type: 'N', length: 5 },
      { name: 'SCORE', type: 'N', length: 8, decimals: 2 },
      { name: 'ALIVE', type: 'L', length: 1 },
      { name: 'DIED', type: 'D', length: 8 },
    ];
    const row = fc.tuple(
      word.map((w) => w.slice(0, 12)),
      fc.oneof(fc.integer({ min: -999, max: 9999 }), fc.constant(null)),
      fc.integer({ min: -99999, max: 999999 }).map((n) => n / 100),
      fc.oneof(fc.boolean(), fc.constant(null)),
      fc.date({ min: new Date('1900-01-01'), max: new Date('2099-12-31'), noInvalidDate: true }).map((d) => d.toISOString().slice(0, 10)),
    );
    fc.assert(
      fc.property(fc.array(fc.tuple(row, fc.boolean()), { maxLength: 30 }), (records) => {
        const rows = records.map(([r]) => [...r]);
        const deleted = records.map(([, d]) => d);
        const file = encodeDbf({ fields, rows, deleted });
        expect(dbase.sniff(file, {})).toBeGreaterThan(0.8);
        const res = dbase.decode(file, {}).revived;
        if (res.kind !== 'table') throw new Error('expected table');
        expect(res.rows).toEqual(rows);
        expect(res.deleted).toEqual(deleted);
      }),
      { numRuns: 100 },
    );
  });

  it('EBCDIC punched cards decode to the original lines', () => {
    const line = fc.string({ unit: fc.constantFrom(...' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,()=-*\'/'), maxLength: 80 }).map((s) => s.trimEnd());
    fc.assert(
      fc.property(fc.array(line, { minLength: 4, maxLength: 40 }), (lines) => {
        // Real decks are full of words; make sure each card has some letters so detection is meaningful.
        const deck = lines.map((l, i) => `${String(i * 10).padStart(6, '0')} DISPLAY 'HELLO' ${l}`.slice(0, 72).trimEnd());
        const file = encodePunchedCards(deck);
        const out = holdPlanchette(file, { filename: 'DECK.CBL' });
        expect(out.ok && out.handler.id).toBe('legacy-text');
        const res = legacyText.decode(file, { filename: 'DECK.CBL' }).revived;
        if (res.kind !== 'text') throw new Error('expected text');
        expect(res.text).toBe(deck.join('\n'));
      }),
      { numRuns: 60 },
    );
  });
});

describe('Lotus 1-2-3 WK1 round-trip', () => {
  it('P1: a random sparse grid of integers, doubles and labels survives encode → decode', () => {
    const colArb = fc.integer({ min: 0, max: 15 });
    const rowArb = fc.integer({ min: 0, max: 15 });
    const valueArb = fc.oneof(
      fc.integer({ min: -32768, max: 32767 }),
      fc.double({ noNaN: true, noDefaultInfinity: true, min: -1e12, max: 1e12 }),
      fc.string({ unit: fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 '), minLength: 1, maxLength: 20 }),
    );
    fc.assert(
      fc.property(
        fc.array(fc.record({ col: colArb, row: rowArb, value: valueArb }), { minLength: 1, maxLength: 30 }),
        (rawCells) => {
          // Deduplicate: last writer wins, same as spreadsheet semantics
          const seen = new Map<string, typeof rawCells[0]>();
          for (const c of rawCells) seen.set(`${c.col}:${c.row}`, c);
          const cells = [...seen.values()];
          const file = encodeWk1({ cells });
          expect(lotusWk1.sniff(file, {})).toBeGreaterThanOrEqual(0.95);
          const result = lotusWk1.decode(file, {}).revived;
          if (result.kind !== 'table') throw new Error('expected table');
          for (const cell of cells) {
            const v = result.rows[cell.row]?.[cell.col] ?? null;
            if (typeof cell.value === 'number') {
              if (Number.isInteger(cell.value) && !Object.is(cell.value, -0) && cell.value >= -32768 && cell.value <= 32767) {
                expect(v).toBe(cell.value);
              } else {
                // IEEE doubles may have tiny rounding differences from DataView round-trip
                expect(typeof v).toBe('number');
                expect(Math.abs((v as number) - cell.value)).toBeLessThanOrEqual(Math.abs(cell.value) * 1e-12 + 1e-15);
              }
            } else {
              expect(v).toBe(cell.value);
            }
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('P2: FORMULA records always surface their cached numeric result', () => {
    // Build a file manually with a FORMULA record (opcode 0x10) and verify the decoder
    // returns the cached double, not null.
    const col = 2;
    const row = 3;
    const cachedValue = 42.5;

    // Build FORMULA record by hand: opcode 0x0010, body = fmt u8, col u16, row u16, ieee64, flen u16, (empty formula)
    const body = new ArrayBuffer(5 + 8 + 2); // prefix + double + formula-length
    const dv = new DataView(body);
    dv.setUint8(0, 0xff);        // format byte
    dv.setUint16(1, col, true);  // col
    dv.setUint16(3, row, true);  // row
    dv.setFloat64(5, cachedValue, true); // cached result
    dv.setUint16(13, 0, true);   // formula length 0

    // Minimal WK1: BOF + FORMULA + EOF
    const bof = new Uint8Array([0x00, 0x00, 0x02, 0x00, 0x04, 0x04]);
    const fmla = new Uint8Array([0x10, 0x00, 15, 0x00, ...new Uint8Array(body)]);
    const eof  = new Uint8Array([0x01, 0x00, 0x00, 0x00]);
    const file = new Uint8Array([...bof, ...fmla, ...eof]);

    expect(lotusWk1.sniff(file, {})).toBeGreaterThanOrEqual(0.95);
    const result = lotusWk1.decode(file, {}).revived;
    if (result.kind !== 'table') throw new Error('expected table');
    expect(result.rows[row]?.[col]).toBe(cachedValue);
  });
});

describe('art and container formats round-trip', () => {
  it('ANSI: a random 16-colour character grid survives SGR encoding and SAUCE', () => {
    const printable = fc.integer({ min: 0x20, max: 0xff }).filter((c) => c !== 0x7f);
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 80 }), fc.integer({ min: 1, max: 12 }), fc.integer(), fc.boolean(), (columns, rows, seed, withSauce) => {
        const n = columns * rows;
        const chars = Uint8Array.from({ length: n }, (_, i) => 0x20 + (Math.abs(seed ^ (i * 97)) % 0xdf));
        const fg = Uint8Array.from({ length: n }, (_, i) => Math.abs(seed ^ (i * 13)) % 16);
        const bg = Uint8Array.from({ length: n }, (_, i) => Math.abs(seed ^ (i * 29)) % (withSauce ? 16 : 8));
        void printable;
        const file = encodeAnsi(
          { columns, rows, chars, fg, bg },
          withSauce ? { sauce: { title: 'Pumpkin', author: 'Planchette', group: 'Kiroween', date: '20261031', iceColors: true, comments: ['boo'] } } : {},
        );
        const res = ansi.decode(file, {}).revived;
        if (res.kind !== 'ansi') throw new Error('expected ansi');
        // Without SAUCE the canvas is 80 columns wide; compare the painted area.
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < columns; x++) {
            const i = y * columns + x;
            const j = y * res.columns + x;
            expect([res.chars[j], res.fg[j], res.bg[j]]).toEqual([chars[i], fg[i], bg[i]]);
          }
        }
      }),
      { numRuns: 120 },
    );
  });

  it('uuencode and begin-base64 blocks inside arbitrary prose return the buried bytes', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 600 }), fc.boolean(), word, (data, b64, name) => {
        const block = b64 ? base64BlockText(`${name}.bin`, data) : uuencodeText(`${name}.bin`, data);
        const post = latin(`Subject: ${name}\nNewsgroups: alt.test\n\nHere it is:\n\n${block}\n-- \nsig\n`);
        const res = uuencode.decode(post, {}).revived;
        if (res.kind !== 'container') throw new Error('expected container');
        expect(res.entries[0]!.name).toBe(`${name}.bin`);
        expect(res.entries[0]!.bytes).toEqual(data);
      }),
      { numRuns: 150 },
    );
  });

  it('BinHex 4.0: both forks round-trip through RLE + 6-bit text with valid CRCs', () => {
    fc.assert(
      fc.property(word, fc.uint8Array({ maxLength: 700 }), fc.uint8Array({ maxLength: 200 }), fc.boolean(), (name, data, rsrc, runs) => {
        // Inject long runs and literal 0x90 bytes to exercise the RLE edge cases.
        const d = runs ? Uint8Array.from([...data, ...Array(300).fill(0x90), ...Array(5).fill(7)]) : data;
        const text = encodeBinHex(name, 'PNTG', 'MPNT', d, rsrc);
        const out = binhex.decode(latin1(text), {});
        expect(out.warnings).toEqual([]);
        if (out.revived.kind !== 'container') throw new Error('expected container');
        const forks = out.revived.entries;
        expect(forks.find((e) => e.name === name)?.bytes ?? new Uint8Array()).toEqual(d);
        expect(forks.find((e) => e.name === `${name}.rsrc`)?.bytes ?? new Uint8Array()).toEqual(rsrc);
      }),
      { numRuns: 120 },
    );
  });
});
