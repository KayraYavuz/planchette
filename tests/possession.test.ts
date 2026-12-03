/**
 * Possession properties (.kiro/specs/possession/design.md, P1–P7): living files rewritten into dead
 * formats must be genuine files of that format and respect the machine's constraints.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ImageResult } from '../src/core/types';
import { possessKoala, possessMacPaint, possessZx } from '../src/possess/images';
import { TARGETS, classifyLiving, possess, targetsFor, type LivingInput } from '../src/possess/index';
import type { Rgba } from '../src/possess/quantize';
import { fieldNames, parseInline, possessDbf, possessWordStar, possessWrite } from '../src/possess/text';
import { dbase } from '../src/formats/dbase';
import { koala } from '../src/formats/koala';
import { macpaint } from '../src/formats/macpaint';
import { wordstar } from '../src/formats/wordstar';
import { write } from '../src/formats/write';
import { zxScr } from '../src/formats/zx-scr';

/** A random but structured RGBA image (gradients + blocks) from a seed. */
function picture(width: number, height: number, seed: number): Rgba {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      data[p] = (x * 255) / Math.max(1, width - 1);
      data[p + 1] = (y * 255) / Math.max(1, height - 1);
      data[p + 2] = (Math.abs(seed ^ (x * 31 + y * 17)) >> 2) & 255;
      data[p + 3] = (seed & 1) && x === 0 ? 128 : 255;
    }
  }
  return { width, height, data };
}

const asImage = (r: { kind: string }) => r as ImageResult;
const key = (img: ImageResult, x: number, y: number) => {
  const p = (y * img.width + x) * 4;
  return (img.rgba[p]! << 16) | (img.rgba[p + 1]! << 8) | img.rgba[p + 2]!;
};

describe('possession', () => {
  it('P1: every image possession is read back by its own decoder', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 48 }), fc.integer({ min: 1, max: 48 }), fc.integer(), (w, h, seed) => {
        const input: LivingInput = { kind: 'image', name: 'photo.png', rgba: picture(w, h, seed) };
        for (const t of targetsFor(input)) {
          const out = possess(t, input, new Date(2026, 9, 31));
          expect(out.proof.revived.kind === 'image' || out.proof.revived.kind === 'ansi', t.id).toBe(true);
          expect(out.fileName).toBe(`photo.${t.extension}`);
        }
      }),
      { numRuns: 8 },
    );
  });

  it('P2: a possessed Spectrum screen has at most two colours in every 8 × 8 cell', () => {
    fc.assert(
      fc.property(fc.integer({ min: 4, max: 64 }), fc.integer({ min: 4, max: 64 }), fc.integer(), (w, h, seed) => {
        const img = asImage(zxScr.decode(possessZx(picture(w, h, seed)), {}).revived);
        for (let cy = 0; cy < 24; cy++) {
          for (let cx = 0; cx < 32; cx++) {
            const colours = new Set<number>();
            for (let k = 0; k < 64; k++) colours.add(key(img, cx * 8 + (k & 7), cy * 8 + (k >> 3)));
            expect(colours.size).toBeLessThanOrEqual(2);
          }
        }
      }),
      { numRuns: 10 },
    );
  });

  it('P3: a possessed C64 picture uses at most four colours per 4 × 8 cell', () => {
    fc.assert(
      fc.property(fc.integer({ min: 4, max: 64 }), fc.integer({ min: 4, max: 64 }), fc.integer(), (w, h, seed) => {
        const img = asImage(koala.decode(possessKoala(picture(w, h, seed)), {}).revived);
        for (let cy = 0; cy < 25; cy++) {
          for (let cx = 0; cx < 40; cx++) {
            const colours = new Set<number>();
            for (let k = 0; k < 64; k++) colours.add(key(img, cx * 8 + (k & 7), cy * 8 + (k >> 3)));
            expect(colours.size).toBeLessThanOrEqual(4);
          }
        }
      }),
      { numRuns: 10 },
    );
  });

  it('P4: a possessed MacPaint page is pure black and white', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 40 }), fc.integer({ min: 1, max: 40 }), fc.integer(), (w, h, seed) => {
        const img = asImage(macpaint.decode(possessMacPaint(picture(w, h, seed)), {}).revived);
        for (let i = 0; i < img.rgba.length; i += 4 * 97) expect([0, 255]).toContain(img.rgba[i]);
      }),
      { numRuns: 6 },
    );
  });

  it('P5: CSV tables survive possession into dBase with inferred types', () => {
    const word = fc.string({ unit: fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz'), minLength: 1, maxLength: 8 }).map((s) => `x${s}`);
    const row = fc.tuple(
      fc.oneof(word, word.map((s) => `${s}, "quoted"`)),
      fc.integer({ min: -9999, max: 99999 }),
      fc.integer({ min: -99999, max: 999999 }).map((n) => n / 100),
      fc.date({ min: new Date('1900-01-01'), max: new Date('2099-12-31'), noInvalidDate: true }).map((d) => d.toISOString().slice(0, 10)),
      fc.boolean(),
    );
    fc.assert(
      fc.property(fc.array(row, { minLength: 1, maxLength: 20 }), (rows) => {
        const q = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
        const csv = ['Ghost name,Age,Score,Died on,Friendly?', ...rows.map((r) => [q(r[0]), r[1], r[2].toFixed(2), r[3], r[4] ? 'yes' : 'no'].join(','))].join('\n');
        expect(classifyLiving(new TextEncoder().encode(csv), 'ghosts.csv')?.kind).toBe('table');
        const table = dbase.decode(possessDbf(csv, [2026, 10, 31]), {}).revived;
        if (table.kind !== 'table') throw new Error('not a table');
        expect(table.columns.map((c) => c.name)).toEqual(['GHOST_NAME', 'AGE', 'SCORE', 'DIED_ON', 'FRIENDLY']);
        expect(table.rows).toEqual(rows.map((r) => [r[0], r[1], Number(r[2].toFixed(2)), r[3], r[4]]));
      }),
      { numRuns: 80 },
    );
  });

  it('P6: possessed text keeps its words and its **bold** / *italic* runs', () => {
    const word = fc.string({ unit: fc.constantFrom(...'abcdefghijklmnopqrstuvwxyzABCDEFG'), minLength: 1, maxLength: 9 });
    const chunk = fc.tuple(fc.array(word, { minLength: 1, maxLength: 6 }), fc.constantFrom('', '**', '*')).map(([ws, m]) => `${m}${ws.join(' ')}${m}`);
    fc.assert(
      fc.property(fc.array(fc.array(chunk, { minLength: 1, maxLength: 6 }).map((c) => c.join(' ')), { minLength: 1, maxLength: 5 }), (paras) => {
        const text = paras.join('\n\n');
        const plain = parseInline(text).map((r) => r.text).join('');
        const ws = wordstar.decode(possessWordStar(text, 'Letter'), {}).revived;
        const wri = write.decode(possessWrite(text), {}).revived;
        expect(ws.kind === 'text' && ws.text).toBe(plain + '\n');
        expect(wri.kind === 'text' && wri.text).toBe(plain + '\n');
        if (text.includes('**')) expect(ws.kind === 'text' && ws.runs?.some((r) => r.bold)).toBe(true);
      }),
      { numRuns: 80 },
    );
  });

  it('P7: dBase field names are unique, short and legal', () => {
    fc.assert(
      fc.property(fc.array(fc.string({ maxLength: 20 }), { minLength: 1, maxLength: 30 }), (headers) => {
        const names = fieldNames(headers);
        expect(new Set(names).size).toBe(names.length);
        for (const n of names) expect(n).toMatch(/^[A-Z][A-Z0-9_]{0,9}$/);
      }),
    );
  });

  it('classifies living files and leaves dead ones alone', () => {
    expect(classifyLiving(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10))?.kind).toBe('image');
    expect(classifyLiving(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0))?.kind).toBe('image');
    expect(classifyLiving(new TextEncoder().encode('Dear friend,\nthe floppy is gone.'))?.kind).toBe('text');
    expect(classifyLiving(Uint8Array.of(0x00, 0x01, 0x02, 0x03, 0x04, 0xfe, 0xff))).toBeNull();
    expect(TARGETS.length).toBeGreaterThanOrEqual(10);
  });
});
