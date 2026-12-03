/**
 * Possession: the séance in reverse. Living files are rewritten into dead formats, then read back by
 * Planchette's own decoders to prove the result is a genuine file of that format.
 */
import { CorruptFileError, startsWith } from '../core/bytes';
import type { Bytes, Resurrection } from '../core/types';
import { uuencodeText } from '../encoders/uuencode';
import { handlerById } from '../formats/registry';
import { possessAnsi, possessHam, possessKoala, possessMacPaint, possessPcx, possessZx } from './images';
import type { Rgba } from './quantize';
import { parseDelimited, possessDbf, possessPunchedCards, possessWordStar, possessWrite } from './text';

export type LivingKind = 'image' | 'text' | 'table';

export interface Living {
  kind: LivingKind;
  /** Human description, e.g. "a PNG image". */
  label: string;
}

/** Decide whether bytes are a living (modern) file Planchette can possess. */
export function classifyLiving(bytes: Bytes, filename = ''): Living | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47])) return { kind: 'image', label: 'a PNG image' };
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { kind: 'image', label: 'a JPEG photo' };
  if (startsWith(bytes, 'GIF8')) return { kind: 'image', label: 'a GIF image' };
  if (startsWith(bytes, 'RIFF') && startsWith(bytes, 'WEBP', 8)) return { kind: 'image', label: 'a WebP image' };
  if (startsWith(bytes, 'BM') && bytes.length > 54) return { kind: 'image', label: 'a BMP image' };
  if (startsWith(bytes, 'ftypavif', 4)) return { kind: 'image', label: 'an AVIF image' };
  if (!bytes.length || bytes.length > 4 * 1024 * 1024) return null;
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  // Mostly printable, few control characters.
  let control = 0;
  for (const ch of text.slice(0, 20000)) {
    const c = ch.charCodeAt(0);
    if (c < 0x20 && c !== 0x0a && c !== 0x0d && c !== 0x09) control++;
  }
  if (control > 2) return null;
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (/\.(csv|tsv)$/i.test(filename) || (lines.length >= 2 && looksTabular(text))) return { kind: 'table', label: 'a spreadsheet (CSV)' };
  return { kind: 'text', label: 'a plain text file' };
}

function looksTabular(text: string): boolean {
  const rows = parseDelimited(text.slice(0, 8192)).slice(0, 20);
  if (rows.length < 2) return false;
  const width = rows[0]!.length;
  return width >= 2 && rows.every((r) => r.length === width);
}

/** A living file ready for possession. `bytes` holds the original file when there is one. */
export type LivingInput =
  | { kind: 'image'; name: string; rgba: Rgba; bytes?: Bytes }
  | { kind: 'text'; name: string; text: string; bytes?: Bytes }
  | { kind: 'table'; name: string; text: string; bytes?: Bytes }
  | { kind: 'any'; name: string; bytes: Bytes };

export interface PossessionTarget {
  id: string;
  /** Format produced. */
  format: string;
  machine: string;
  year: number;
  /** The constraint the possession has to live with, in plain words. */
  constraint: string;
  accepts: (LivingKind | 'any')[];
  /** Decoder used to verify (and preview) the possessed file. */
  handlerId: string;
  extension: string;
  make(input: LivingInput, today: Date): Bytes;
}

const stamp = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
const base = (name: string) => name.replace(/\.[^.]+$/, '') || 'possessed';

function image(input: LivingInput): Rgba {
  if (input.kind !== 'image') throw new CorruptFileError('This possession needs an image.');
  return input.rgba;
}

function text(input: LivingInput): string {
  if (input.kind !== 'text' && input.kind !== 'table') throw new CorruptFileError('This possession needs text.');
  return input.text;
}

export const TARGETS: readonly PossessionTarget[] = [
  {
    id: 'zx',
    format: 'ZX Spectrum SCREEN$',
    machine: 'Sinclair ZX Spectrum',
    year: 1982,
    constraint: 'Two colours per 8 × 8 cell, so attribute clash comes with the territory.',
    accepts: ['image'],
    handlerId: 'zx-scr',
    extension: 'scr',
    make: (i) => possessZx(image(i)),
  },
  {
    id: 'koala',
    format: 'Koala Painter',
    machine: 'Commodore 64',
    year: 1984,
    constraint: 'Sixteen fixed colours, four per 4 × 8 cell, pixels twice as wide as tall.',
    accepts: ['image'],
    handlerId: 'koala',
    extension: 'koa',
    make: (i) => possessKoala(image(i)),
  },
  {
    id: 'ham',
    format: 'IFF ILBM in HAM6',
    machine: 'Commodore Amiga',
    year: 1985,
    constraint: '16 base colours; any other pixel may only change red, green or blue of its left neighbour.',
    accepts: ['image'],
    handlerId: 'iff-ilbm',
    extension: 'iff',
    make: (i) => possessHam(image(i), `Possessed from ${i.name} by Planchette`),
  },
  {
    id: 'macpaint',
    format: 'MacPaint',
    machine: 'Apple Macintosh 128K',
    year: 1984,
    constraint: 'Black and white only, on a 576 × 720 page, Atkinson-dithered.',
    accepts: ['image'],
    handlerId: 'macpaint',
    extension: 'mac',
    make: (i) => possessMacPaint(image(i)),
  },
  {
    id: 'pcx',
    format: 'PCX (VGA 256 colours)',
    machine: 'IBM PC with VGA',
    year: 1987,
    constraint: 'One palette of 256 colours for the whole picture.',
    accepts: ['image'],
    handlerId: 'pcx',
    extension: 'pcx',
    make: (i) => possessPcx(image(i)),
  },
  {
    id: 'ansi',
    format: 'ANSI art',
    machine: 'Dial-up BBS, MS-DOS',
    year: 1990,
    constraint: '80 text columns, 16 colours, two pixels per character cell.',
    accepts: ['image'],
    handlerId: 'ansi',
    extension: 'ans',
    make: (i, d) => possessAnsi(image(i), base(i.name), stamp(d)),
  },
  {
    id: 'wordstar',
    format: 'WordStar 4',
    machine: 'CP/M and MS-DOS',
    year: 1987,
    constraint: '7-bit text; the high bit marks word ends; **bold** and *italic* become print codes.',
    accepts: ['text'],
    handlerId: 'wordstar',
    extension: 'ws',
    make: (i) => possessWordStar(text(i), base(i.name)),
  },
  {
    id: 'write',
    format: 'Microsoft Write',
    machine: 'Windows 3.1',
    year: 1992,
    constraint: 'Windows-1252 text with bold and italic kept in 128-byte formatting pages.',
    accepts: ['text'],
    handlerId: 'write',
    extension: 'wri',
    make: (i) => possessWrite(text(i)),
  },
  {
    id: 'cards',
    format: 'EBCDIC punched cards',
    machine: 'IBM System/360',
    year: 1964,
    constraint: '72 characters per card, sequence numbers in columns 73–80, no line breaks at all.',
    accepts: ['text'],
    handlerId: 'legacy-text',
    extension: 'cbl',
    make: (i) => possessPunchedCards(text(i)),
  },
  {
    id: 'dbase',
    format: 'dBase III table',
    machine: 'MS-DOS',
    year: 1984,
    constraint: 'Fixed-width fields with 10-character names and inferred types.',
    accepts: ['table'],
    handlerId: 'dbase',
    extension: 'dbf',
    make: (i, d) => possessDbf(text(i), [d.getFullYear(), d.getMonth() + 1, d.getDate()]),
  },
  {
    id: 'uuencode',
    format: 'uuencoded Usenet post',
    machine: 'Usenet over UUCP',
    year: 1993,
    constraint: '45 bytes per line of printable characters, ready for alt.binaries.',
    accepts: ['any'],
    handlerId: 'uuencode',
    extension: 'uue',
    make: (i) => {
      const bytes = i.bytes ?? (i.kind === 'text' || i.kind === 'table' ? new TextEncoder().encode(i.text) : new Uint8Array(0));
      const header = `Newsgroups: alt.binaries.possessed\nSubject: ${i.name} (1/1)\n\nPossessed by Planchette.\n\n`;
      return new TextEncoder().encode(header + uuencodeText(i.name, bytes));
    },
  },
];

export function targetsFor(input: LivingInput): PossessionTarget[] {
  const hasBytes = input.kind === 'any' || !!input.bytes || input.kind !== 'image';
  return TARGETS.filter((t) => (input.kind !== 'any' && t.accepts.includes(input.kind)) || (hasBytes && t.accepts.includes('any')));
}

export interface Possessed {
  target: PossessionTarget;
  fileName: string;
  bytes: Bytes;
  /** The possessed file as Planchette's decoder reads it back. */
  proof: Resurrection;
}

/** Possess, then prove it by decoding the result with the matching dead-format decoder. */
export function possess(target: PossessionTarget, input: LivingInput, today = new Date()): Possessed {
  const bytes = target.make(input, today);
  const handler = handlerById(target.handlerId);
  if (!handler) throw new Error(`No decoder registered for ${target.handlerId}`);
  const proof = handler.decode(bytes, { filename: `x.${target.extension}` });
  return { target, fileName: `${base(input.name)}.${target.extension}`, bytes, proof };
}
