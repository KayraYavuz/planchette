/** Mass séance ZIP properties (.kiro/specs/mass-seance/design.md P1–P2). */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { crc32, zip } from '../src/core/zip';

/** Reference reader: walks the central directory and checks every local header. */
function unzip(bytes: Uint8Array): { name: string; data: Uint8Array }[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = bytes.length - 22;
  expect(v.getUint32(eocd, true)).toBe(0x06054b50);
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out: { name: string; data: Uint8Array }[] = [];
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50);
    const crc = v.getUint32(p + 16, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    expect(v.getUint32(local, true)).toBe(0x04034b50);
    const localNameLen = v.getUint16(local + 26, true);
    const data = bytes.subarray(local + 30 + localNameLen, local + 30 + localNameLen + size);
    expect(crc32(data)).toBe(crc);
    out.push({ name, data });
    p += 46 + nameLen;
  }
  return out;
}

describe('zip', () => {
  it('P2: CRC-32 matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('P1: random file sets round-trip through a reference reader, with unique names', () => {
    const name = fc.string({ unit: fc.constantFrom(...'abcdefgh/._-'), minLength: 1, maxLength: 12 }).filter((s) => !s.endsWith('/'));
    fc.assert(
      fc.property(fc.array(fc.record({ name, data: fc.uint8Array({ maxLength: 300 }) }), { maxLength: 12 }), (entries) => {
        const back = unzip(zip(entries));
        expect(back).toHaveLength(entries.length);
        expect(new Set(back.map((b) => b.name)).size).toBe(back.length);
        back.forEach((b, i) => expect(b.data).toEqual(entries[i]!.data));
      }),
      { numRuns: 150 },
    );
  });
});
