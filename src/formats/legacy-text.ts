import { CorruptFileError, hasExtension } from '../core/bytes';
import { CP037, decodeCp437, decodeEbcdic, decodeWith } from '../core/codepages';
import type { Bytes, FormatHandler, Resurrection } from '../core/types';

type Encoding = 'ebcdic' | 'macintosh' | 'cp437' | 'ascii';

interface Verdict {
  encoding: Encoding;
  score: number;
}

/** Fraction of bytes that decode to printable characters under EBCDIC CP037. */
function ebcdicScore(bytes: Bytes): number {
  const n = Math.min(bytes.length, 16384);
  if (n < 16) return 0;
  let printable = 0;
  let spaces = 0;
  let alnum = 0;
  for (let i = 0; i < n; i++) {
    const b = bytes[i]!;
    const ch = CP037[b]!;
    if (ch !== '�') printable++;
    if (b === 0x40) spaces++;
    if ((b >= 0x81 && b <= 0xa9) || (b >= 0xc1 && b <= 0xe9) || (b >= 0xf0 && b <= 0xf9)) alnum++;
  }
  // ASCII text fails the printable test: its spaces (0x20) and line feeds (0x0A) are EBCDIC controls.
  // Random binary fails too: only ~75% of byte values are printable in CP037.
  if (printable / n < 0.97 || spaces / n < 0.03) return 0;
  if (alnum / Math.max(1, n - spaces) < 0.4) return 0;
  return 0.88;
}

function verdict(bytes: Bytes, filename?: string): Verdict {
  const e = ebcdicScore(bytes);
  if (e) return { encoding: 'ebcdic', score: hasExtension(filename, ['ebc', 'cbl', 'jcl', 'dat']) ? 0.95 : e };
  const n = Math.min(bytes.length, 16384);
  let cr = 0;
  let lf = 0;
  let high = 0;
  let box = 0;
  let control = 0;
  for (let i = 0; i < n; i++) {
    const b = bytes[i]!;
    if (b === 0x0d) cr++;
    else if (b === 0x0a) lf++;
    else if (b >= 0x80) {
      high++;
      if (b >= 0xb0 && b <= 0xdf) box++;
    } else if (b < 0x20 && b !== 0x09 && b !== 0x0c && b !== 0x1a) control++;
  }
  if (n === 0 || control / n > 0.02) return { encoding: 'ascii', score: 0 };
  if (cr > 2 && lf === 0) return { encoding: 'macintosh', score: high ? 0.6 : 0.5 };
  if (box > 4 && box / Math.max(1, high) > 0.5) return { encoding: 'cp437', score: 0.5 };
  return { encoding: 'ascii', score: 0.15 };
}

const LABELS: Record<Encoding, string> = {
  ebcdic: 'EBCDIC (IBM code page 037)',
  macintosh: 'Mac OS Roman',
  cp437: 'IBM PC code page 437',
  ascii: 'ASCII / Windows-1252',
};

export const legacyText: FormatHandler = {
  id: 'legacy-text',
  name: 'Text in a lost encoding',
  family: 'text',
  extensions: ['txt', 'ebc', 'cbl', 'jcl', 'dat', 'asc'],
  born: 1963,
  died: 'still haunting',
  origin: 'IBM System/360 (EBCDIC), Apple (Mac Roman), IBM PC (CP437)',
  causeOfDeath: 'Unicode won – but mainframes, old Macs and DOS left mountains of mojibake behind.',
  epitaph: 'Not dead, just speaking a language your computer forgot.',
  sample: 'graveyrd.cbl',

  sniff(bytes, ctx) {
    return verdict(bytes, ctx.filename).score;
  },

  decode(bytes, ctx): Resurrection {
    if (!bytes.length) throw new CorruptFileError('The file is empty.');
    const v = verdict(bytes, ctx.filename);
    let text: string;
    let records = 0;
    let recordLength = 0;
    if (v.encoding === 'ebcdic') {
      const raw = decodeEbcdic(bytes);
      if (!/[\n\r]/.test(raw) && bytes.length % 80 === 0) {
        // Fixed-length 80-column records: a deck of punched cards.
        recordLength = 80;
        records = bytes.length / 80;
        const lines: string[] = [];
        for (let i = 0; i < records; i++) lines.push(raw.slice(i * 80, i * 80 + 80).trimEnd());
        text = lines.join('\n');
      } else {
        text = raw.replace(/\r\n?/g, '\n');
      }
      text = text.replace(/�/g, '');
    } else if (v.encoding === 'macintosh') {
      text = decodeWith('macintosh', bytes).replace(/\r\n?/g, '\n');
    } else if (v.encoding === 'cp437') {
      text = decodeCp437(bytes).replace(/\r\n?/g, '\n');
    } else {
      text = decodeWith('windows-1252', bytes).replace(/\r\n?/g, '\n');
    }
    const lineEndings = v.encoding === 'ebcdic' ? (records ? 'none – fixed 80-byte records' : 'NEL / LF') : /\r\n/.test(decodeWith('latin1', bytes.subarray(0, 4096))) ? 'CRLF (DOS)' : /\r/.test(decodeWith('latin1', bytes.subarray(0, 4096))) ? 'CR (classic Mac)' : 'LF (Unix)';
    const meta: [string, string][] = [
      ['Encoding', LABELS[v.encoding]],
      ['Line endings', lineEndings],
      ['Lines', text.split('\n').length.toLocaleString('en-US')],
    ];
    if (records) meta.push(['Punched cards', `${records} cards × ${recordLength} columns`]);
    return {
      revived: { kind: 'text', text, costume: v.encoding === 'ebcdic' ? 'greenbar' : 'terminal' },
      meta,
      regions: records
        ? Array.from({ length: Math.min(records, 200) }, (_, i) => ({ start: i * 80, end: i * 80 + 80, label: `Card ${i + 1}`, tone: 'text' as const }))
        : [{ start: 0, end: bytes.length, label: `${LABELS[v.encoding]} text`, tone: 'text' }],
      warnings: v.encoding === 'ascii' ? ['This looks like ordinary text – no séance was really needed.'] : [],
    };
  },
};
