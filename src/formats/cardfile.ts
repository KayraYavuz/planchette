import { CorruptFileError, newRgba, readAscii, startsWith, u16le, u32le } from '../core/bytes';
import { decodeWith } from '../core/codepages';
import type { Bytes, Card, FormatHandler, ImageResult, Region, Resurrection } from '../core/types';

const INDEX_ENTRY = 52;

interface IndexEntry {
  offset: number;
  title: string;
  at: number;
}

function layout(bytes: Bytes): { sig: 'MGC' | 'RRG'; count: number; indexStart: number } | null {
  if (bytes.length < 5) return null;
  if (startsWith(bytes, 'MGC')) return { sig: 'MGC', count: u16le(bytes, 3), indexStart: 5 };
  if (startsWith(bytes, 'RRG') && bytes.length >= 9) return { sig: 'RRG', count: u16le(bytes, 7), indexStart: 9 };
  return null;
}

/** Decode a Cardfile monochrome picture (rows padded to 16 bits, 0 = black). */
function readPicture(bytes: Bytes, at: number, size: number): { image?: ImageResult; next: number } {
  const width = u16le(bytes, at);
  const height = u16le(bytes, at + 2);
  const dataStart = at + 8;
  const next = dataStart + size;
  if (next > bytes.length) throw new CorruptFileError('A card picture runs past the end of the file.');
  const rowBytes = ((width + 15) >> 4) << 1;
  if (!width || !height || rowBytes * height > size || width > 2048 || height > 2048) return { next };
  const rgba = newRgba(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const bit = (bytes[dataStart + y * rowBytes + (x >> 3)]! >> (7 - (x & 7))) & 1;
      const p = (y * width + x) * 4;
      const v = bit ? 255 : 0;
      rgba[p] = rgba[p + 1] = rgba[p + 2] = v;
      rgba[p + 3] = 255;
    }
  }
  return { image: { kind: 'image', width, height, rgba }, next };
}

/**
 * Find the length-prefixed card text that ends exactly at `end` (used when an OLE object of
 * unknown size sits in front of it).
 */
function textEndingAt(bytes: Bytes, from: number, end: number): number | null {
  for (let len = 0; len <= Math.min(0xffff, end - from - 2); len++) {
    if (u16le(bytes, end - len - 2) === len) return end - len - 2;
  }
  return null;
}

export const cardfile: FormatHandler = {
  id: 'cardfile',
  name: 'Windows Cardfile (.CRD)',
  family: 'document',
  extensions: ['crd'],
  born: 1985,
  died: 1995,
  origin: 'Microsoft Windows 1.0 – 3.11',
  causeOfDeath: 'Windows 95 shipped without it; address books moved to Outlook.',
  epitaph: 'A Rolodex in a window: one title, one note, one tiny picture per card.',
  sample: 'spellbook.crd',

  sniff(bytes) {
    const l = layout(bytes);
    if (!l) return 0;
    return l.indexStart + l.count * INDEX_ENTRY <= bytes.length ? 0.95 : 0.2;
  },

  decode(bytes): Resurrection {
    const l = layout(bytes);
    if (!l) throw new CorruptFileError('Missing the Cardfile "MGC" or "RRG" signature.');
    if (l.indexStart + l.count * INDEX_ENTRY > bytes.length) {
      throw new CorruptFileError(`The index promises ${l.count} cards but the file is too short to list them.`);
    }
    const entries: IndexEntry[] = [];
    for (let i = 0; i < l.count; i++) {
      const at = l.indexStart + i * INDEX_ENTRY;
      const offset = u32le(bytes, at + 6);
      const rawTitle = bytes.subarray(at + 11, at + 51);
      const nul = rawTitle.indexOf(0);
      entries.push({ offset, title: decodeWith('windows-1252', rawTitle.subarray(0, nul < 0 ? 40 : nul)), at });
    }
    const sortedOffsets = entries.map((e) => e.offset).sort((a, b) => a - b);
    const regions: Region[] = [
      { start: 0, end: l.indexStart, label: `${l.sig} signature & count`, tone: 'header' },
      { start: l.indexStart, end: l.indexStart + l.count * INDEX_ENTRY, label: 'Card index (titles)', tone: 'index' },
    ];
    const cards: Card[] = [];
    let pictures = 0;
    for (const e of entries) {
      if (e.offset < l.indexStart || e.offset + 4 > bytes.length) {
        throw new CorruptFileError(`Card "${e.title}" points outside the file.`);
      }
      const nextOffset = sortedOffsets.find((o) => o > e.offset) ?? bytes.length;
      let at = e.offset;
      const bmpSize = u16le(bytes, at);
      at += 2;
      let picture: ImageResult | undefined;
      if (bmpSize > 0) {
        const pic = readPicture(bytes, at, bmpSize);
        picture = pic.image;
        if (picture) pictures++;
        at = pic.next;
      }
      if (l.sig === 'RRG') {
        const objectFlag = u16le(bytes, at);
        if (objectFlag !== 0) {
          const textAt = textEndingAt(bytes, at, nextOffset);
          if (textAt === null) throw new CorruptFileError(`Could not find the text of card "${e.title}" after its OLE object.`);
          at = textAt;
        } else {
          at += 2;
        }
      }
      const textLen = u16le(bytes, at);
      if (at + 2 + textLen > bytes.length) throw new CorruptFileError(`The text of card "${e.title}" runs past the end of the file.`);
      const body = decodeWith('windows-1252', bytes.subarray(at + 2, at + 2 + textLen)).replace(/\r\n?/g, '\n');
      regions.push({ start: e.offset, end: at + 2 + textLen, label: `Card: ${e.title || '(untitled)'}`.slice(0, 40), tone: 'text' });
      cards.push(picture ? { title: e.title, body, picture } : { title: e.title, body });
    }
    regions.sort((a, b) => a.start - b.start);
    return {
      revived: { kind: 'cards', cards },
      meta: [
        ['Cards', String(cards.length)],
        ['Variant', l.sig === 'MGC' ? 'MGC – Windows 3.0' : 'RRG – Windows 3.1 (OLE)'],
        ['Pictures', String(pictures)],
        ['First card', cards[0]?.title ?? '—'],
        ['Signature', readAscii(bytes, 0, 3)],
      ],
      regions,
      warnings: [],
    };
  },
};
