import { CorruptFileError, hasExtension, newRgba, readAscii, startsWith, u32be } from '../core/bytes';
import { unpackBits } from '../core/codecs';
import type { Bytes, FormatHandler, Region, Resurrection, SniffContext } from '../core/types';

export const MACPAINT_WIDTH = 576;
export const MACPAINT_HEIGHT = 720;
const ROW_BYTES = 72;
const HEADER = 512;

/** Detect a 128-byte MacBinary wrapper and return the data-fork offset and Mac type code. */
export function macBinaryInfo(bytes: Bytes): { offset: number; type: string; name: string; dataLength: number } | null {
  if (bytes.length < 128 + HEADER) return null;
  if (bytes[0] !== 0 || bytes[74] !== 0 || bytes[82] !== 0) return null;
  const nameLen = bytes[1]!;
  if (nameLen < 1 || nameLen > 63) return null;
  const type = readAscii(bytes, 65, 4);
  const dataLength = u32be(bytes, 83);
  if (dataLength === 0 || 128 + dataLength > bytes.length + 128) return null;
  if (!/^[\x20-\x7e]{4}$/.test(type)) return null;
  return { offset: 128, type, name: readAscii(bytes, 2, nameLen), dataLength };
}

function plausibleVersion(bytes: Bytes, at: number): boolean {
  return bytes[at] === 0 && bytes[at + 1] === 0 && bytes[at + 2] === 0 && [0, 1, 2, 3].includes(bytes[at + 3]!);
}

/** Try to decode the PackBits body; returns null when it doesn't fit MacPaint's geometry. */
function tryBody(bytes: Bytes, start: number): { data: Bytes; next: number } | null {
  try {
    return unpackBits(bytes, start, ROW_BYTES * MACPAINT_HEIGHT);
  } catch {
    return null;
  }
}

export const macpaint: FormatHandler = {
  id: 'macpaint',
  name: 'MacPaint',
  family: 'image',
  extensions: ['mac', 'pntg', 'pnt', 'macp'],
  born: 1984,
  died: 1998,
  origin: 'Apple Macintosh (Bill Atkinson)',
  causeOfDeath: 'Colour screens arrived; Apple stopped selling MacPaint in 1998.',
  epitaph: 'Here lie 576 × 720 black-and-white pixels that taught the world to draw with a mouse.',
  sample: 'haunted-house.mac',

  sniff(bytes: Bytes, ctx: SniffContext): number {
    if (ctx.macType === 'PNTG') return 0.99;
    const mb = macBinaryInfo(bytes);
    if (mb && mb.type === 'PNTG') return 0.99;
    const base = mb ? mb.offset : 0;
    if (bytes.length < base + HEADER + 2 * MACPAINT_HEIGHT) return 0;
    if (!plausibleVersion(bytes, base)) return 0;
    // Cheap structural check: the first scanlines must unpack to exactly 72-byte rows.
    try {
      unpackBits(bytes, base + HEADER, ROW_BYTES * 8);
    } catch {
      return 0;
    }
    return hasExtension(ctx.filename, this.extensions) ? 0.9 : 0.45;
  },

  decode(bytes: Bytes): Resurrection {
    const regions: Region[] = [];
    const meta: [string, string][] = [];
    const mb = macBinaryInfo(bytes);
    let base = 0;
    if (mb && (mb.type === 'PNTG' || !plausibleVersion(bytes, 0))) {
      base = mb.offset;
      regions.push({ start: 0, end: 128, label: 'MacBinary wrapper', tone: 'meta' });
      meta.push(['Original Mac name', mb.name], ['Mac type', mb.type]);
    }
    if (bytes.length < base + HEADER + 2) {
      throw new CorruptFileError('This file is too short to hold a MacPaint header and picture.');
    }
    const version = u32be(bytes, base);
    const body = tryBody(bytes, base + HEADER);
    if (!body) {
      throw new CorruptFileError('The MacPaint picture data is incomplete – fewer than 720 scanlines could be unpacked.');
    }
    regions.push(
      { start: base, end: base + 4, label: 'Version', tone: 'header' },
      { start: base + 4, end: base + 308, label: '38 fill patterns', tone: 'palette' },
      { start: base + 308, end: base + HEADER, label: 'Reserved padding', tone: 'meta' },
      { start: base + HEADER, end: body.next, label: 'PackBits scanlines', tone: 'body' },
    );
    if (body.next < bytes.length) {
      regions.push({ start: body.next, end: bytes.length, label: 'Trailing bytes', tone: 'trailer' });
    }

    const rgba = newRgba(MACPAINT_WIDTH, MACPAINT_HEIGHT);
    const data = body.data;
    let black = 0;
    for (let i = 0; i < data.length; i++) {
      const byte = data[i]!;
      for (let bit = 0; bit < 8; bit++) {
        const p = (i * 8 + bit) * 4;
        const on = (byte >> (7 - bit)) & 1;
        const v = on ? 0 : 255;
        black += on;
        rgba[p] = v;
        rgba[p + 1] = v;
        rgba[p + 2] = v;
        rgba[p + 3] = 255;
      }
    }
    meta.push(
      ['Dimensions', `${MACPAINT_WIDTH} × ${MACPAINT_HEIGHT} (1-bit)`],
      ['Header version', String(version)],
      ['Compression', 'PackBits per scanline'],
      ['Ink coverage', `${((black / (MACPAINT_WIDTH * MACPAINT_HEIGHT)) * 100).toFixed(1)}% black`],
    );
    return {
      revived: { kind: 'image', width: MACPAINT_WIDTH, height: MACPAINT_HEIGHT, rgba },
      meta,
      regions,
      warnings: startsWith(bytes, [0, 0, 0], base) ? [] : ['Unusual header version; the picture may still be fine.'],
    };
  },
};
