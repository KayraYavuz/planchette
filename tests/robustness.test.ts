/**
 * Robustness properties ("never crash on a corpse"):
 *  - sniff() never throws and always returns a number in [0, 1];
 *  - decode() on arbitrary or mutated bytes either succeeds or throws CorruptFileError;
 *  - holdPlanchette() never throws.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { CorruptFileError } from '../src/core/bytes';
import { holdPlanchette } from '../src/core/seance';
import { HANDLERS } from '../src/formats/registry';

const SAMPLES = join(__dirname, '..', 'public', 'samples');
const samples = (() => {
  try {
    return readdirSync(SAMPLES).filter((f) => !f.startsWith('.') && statSync(join(SAMPLES, f)).isFile()).map((f) => ({ name: f, bytes: new Uint8Array(readFileSync(join(SAMPLES, f))) }));
  } catch {
    return [];
  }
})();

function decodeSafely(id: string, bytes: Uint8Array, filename?: string) {
  const h = HANDLERS.find((x) => x.id === id)!;
  try {
    h.decode(bytes, filename ? { filename } : {});
  } catch (e) {
    if (!(e instanceof CorruptFileError)) {
      throw new Error(`${id} threw ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)} on ${bytes.length} bytes`);
    }
  }
}

describe('robustness', () => {
  it.each(HANDLERS.map((h) => [h.id]))('%s: sniff is total and bounded on arbitrary bytes', (id) => {
    const h = HANDLERS.find((x) => x.id === id)!;
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 4096 }), fc.option(fc.constantFrom('a.mac', 'b.pcx', 'c.scr', 'd.txt', 'e.ans', 'f.dbf'), { nil: undefined }), (bytes, filename) => {
        const c = h.sniff(bytes, filename ? { filename } : {});
        expect(Number.isFinite(c)).toBe(true);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(1);
      }),
      { numRuns: 300 },
    );
  });

  it.each(HANDLERS.map((h) => [h.id]))('%s: decode of arbitrary bytes succeeds or throws CorruptFileError', (id) => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 8192 }), (bytes) => decodeSafely(id, bytes)),
      { numRuns: 300 },
    );
  });

  it.runIf(samples.length > 0)('decoders survive bit-flips, truncation and splices of real sample files', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...samples),
        fc.array(fc.tuple(fc.nat(), fc.nat(255)), { maxLength: 12 }),
        fc.option(fc.nat(), { nil: undefined }),
        (sample, flips, cut) => {
          const bytes = sample.bytes.slice(0, cut === undefined ? undefined : cut % (sample.bytes.length + 1));
          for (const [at, v] of flips) if (bytes.length) bytes[at % bytes.length] = v;
          for (const h of HANDLERS) decodeSafely(h.id, bytes, sample.name);
          const outcome = holdPlanchette(bytes, { filename: sample.name });
          expect(typeof outcome.ok).toBe('boolean');
        },
      ),
      { numRuns: 120 },
    );
  });

  it('holdPlanchette never throws on arbitrary input', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 4096 }), (bytes) => {
        const out = holdPlanchette(bytes);
        expect(out.stats.size).toBe(bytes.length);
      }),
      { numRuns: 300 },
    );
  });

  it('random noise is not mistaken for a dead format with high confidence', () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 512, maxLength: 4096 }), (bytes) => {
        const out = holdPlanchette(bytes);
        if (out.ok) expect(out.confidence).toBeLessThan(0.9);
      }),
      { numRuns: 300 },
    );
  });
});

describe('untrusted names from inside dead files', () => {
  it('safeFileName never yields a path, a hidden file or an empty name', async () => {
    const { safeFileName, safeRelativePath } = await import('../src/core/filename');
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), (name) => {
        const safe = safeFileName(name);
        expect(safe).not.toMatch(/[\\/:\x00-\x1f]/);
        expect(safe.startsWith('.')).toBe(false);
        expect(safe.length).toBeGreaterThan(0);
        expect(safeRelativePath(name).split('/')).not.toContain('..');
      }),
      { numRuns: 500 },
    );
  });

  it('a BinHex file named ../../escape.txt cannot write outside the output folder', async () => {
    const { encodeBinHex } = await import('../src/encoders/binhex');
    const { resurrectBytes } = await import('../tools/convert');
    const { mkdtempSync, readdirSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const parent = mkdtempSync(join(tmpdir(), 'planchette-escape-'));
    const out = join(parent, 'out');
    try {
      const evil = new TextEncoder().encode(encodeBinHex('../../escape.txt', 'TEXT', 'ttxt', new TextEncoder().encode('boo')));
      const entry = resurrectBytes(evil, 'evil.hqx', out);
      expect(entry.buried?.[0]?.path.startsWith(out)).toBe(true);
      expect(readdirSync(parent)).toEqual(['out']);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });
});

describe('regressions', () => {
  it('a 21-byte Lotus file claiming cell IV65536 is refused instead of exhausting memory', async () => {
    const { lotusWk1 } = await import('../src/formats/lotus-wk1');
    const bomb = Uint8Array.from([0, 0, 2, 0, 6, 4, 0x0d, 0, 7, 0, 0xff, 0xff, 0xff, 0xff, 0xff, 1, 0, 1, 0, 0, 0]);
    expect(() => lotusWk1.decode(bomb, {})).toThrow(CorruptFileError);
    expect(holdPlanchette(bomb).ok).toBe(false);
  });
});
