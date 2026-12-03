import { CorruptFileError, u16le, u32le } from '../core/bytes';
import { decodeWith } from '../core/codepages';
import type { Bytes, FormatHandler, Region, Resurrection, TextRun } from '../core/types';

const PAGE = 128;

interface Span {
  start: number; // file offset (inclusive)
  end: number; // file offset (exclusive)
  props: Uint8Array; // property bytes, index n = CHP/PAP byte n
  cch: number;
}

/** Read the FKP pages (formatted disk pages) between two page numbers. */
function readFkps(bytes: Bytes, firstPage: number, lastPage: number): Span[] {
  const spans: Span[] = [];
  for (let pn = firstPage; pn < lastPage; pn++) {
    const page = pn * PAGE;
    if (page + PAGE > bytes.length) break;
    let fcFirst = u32le(bytes, page);
    const cfod = bytes[page + 127]!;
    if (cfod > 20) continue; // 123 bytes of FODs at 6 bytes each → at most 20
    for (let i = 0; i < cfod; i++) {
      const fod = page + 4 + i * 6;
      const fcLim = u32le(bytes, fod);
      const bfprop = u16le(bytes, fod + 4);
      const props = new Uint8Array(32);
      let cch = 0;
      if (bfprop !== 0xffff && 4 + bfprop < PAGE) {
        const at = page + 4 + bfprop;
        cch = Math.min(bytes[at]!, 31, PAGE - 5 - bfprop);
        for (let k = 1; k <= cch; k++) props[k] = bytes[at + k]!;
      }
      if (fcLim > fcFirst) spans.push({ start: fcFirst, end: fcLim, props, cch });
      fcFirst = fcLim;
    }
  }
  return spans;
}

function findSpan(spans: Span[], offset: number): Span | undefined {
  // Spans are sorted; a linear scan from a cursor is fine for document-sized files.
  for (const s of spans) if (offset >= s.start && offset < s.end) return s;
  return undefined;
}

export function isWriteHeader(bytes: Bytes): boolean {
  return (
    bytes.length >= PAGE &&
    (bytes[0] === 0x31 || bytes[0] === 0x32) &&
    bytes[1] === 0xbe &&
    bytes[2] === 0 &&
    bytes[3] === 0 &&
    bytes[4] === 0 &&
    bytes[5] === 0xab
  );
}

export const write: FormatHandler = {
  id: 'write',
  name: 'Microsoft Write (.WRI)',
  family: 'document',
  extensions: ['wri', 'wrt'],
  born: 1985,
  died: 1995,
  origin: 'Microsoft Windows 1.0 – 3.11',
  causeOfDeath: 'Replaced by WordPad in Windows 95; Word dropped .WRI import in 2007.',
  epitaph: 'Every Windows 3.1 love letter, résumé and ransom note was typed here.',
  sample: 'last-will.wri',

  sniff(bytes) {
    return isWriteHeader(bytes) ? 0.99 : 0;
  },

  decode(bytes): Resurrection {
    if (!isWriteHeader(bytes)) throw new CorruptFileError('Missing the Write / Word-for-DOS signature 0xBE31.');
    const fcMac = u32le(bytes, 14);
    if (fcMac < PAGE || fcMac > bytes.length) {
      throw new CorruptFileError(`The header says the text ends at byte ${fcMac}, outside the file.`);
    }
    const pnPara = u16le(bytes, 18);
    const pnFntb = u16le(bytes, 20);
    const pnMac = u16le(bytes, 96);
    const pnChar = Math.ceil(fcMac / PAGE);
    const charSpans = pnPara > pnChar ? readFkps(bytes, pnChar, pnPara) : [];
    const paraSpans = pnFntb > pnPara ? readFkps(bytes, pnPara, pnFntb) : readFkps(bytes, pnPara, pnPara + 1);
    const ole = bytes[0] === 0x32;

    const text = decodeWith('windows-1252', bytes.subarray(PAGE, fcMac));
    const runs: TextRun[] = [];
    let pictures = 0;
    let i = 0;
    const push = (s: string, chp?: Span) => {
      if (!s) return;
      const b1 = chp ? chp.props[1]! : 0;
      const b3 = chp ? chp.props[3]! : 0;
      const run: TextRun = { text: s };
      if (b1 & 1) run.bold = true;
      if (b1 & 2) run.italic = true;
      if (chp && chp.cch >= 3 && b3 & 1) run.underline = true;
      const last = runs[runs.length - 1];
      if (last && !!last.bold === !!run.bold && !!last.italic === !!run.italic && !!last.underline === !!run.underline) last.text += s;
      else runs.push(run);
    };
    while (i < text.length) {
      const fc = PAGE + i;
      const pap = findSpan(paraSpans, fc);
      // PAP byte 16, bit 0x10 marks a picture/OLE paragraph whose bytes are binary, not text.
      if (pap && pap.cch >= 16 && pap.props[16]! & 0x10) {
        push('[picture]\n');
        pictures++;
        i = pap.end - PAGE;
        continue;
      }
      const chp = findSpan(charSpans, fc);
      const until = Math.min(text.length, (chp ? chp.end : fcMac) - PAGE, (pap ? pap.end : fcMac) - PAGE);
      let chunk = text.slice(i, Math.max(until, i + 1));
      chunk = chunk.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\f/g, '\n\n').replace(/[\x01\x1f]/g, '').replace(/[\x00-\x08\x0b\x0e-\x1e]/g, '');
      push(chunk, chp);
      i = Math.max(until, i + 1);
    }
    const plain = runs.map((r) => r.text).join('');
    const words = plain.split(/\s+/).filter(Boolean).length;
    const regions: Region[] = [
      { start: 0, end: PAGE, label: 'File header', tone: 'header' },
      { start: PAGE, end: fcMac, label: 'Document text', tone: 'text' },
    ];
    if (pnPara > pnChar) regions.push({ start: pnChar * PAGE, end: pnPara * PAGE, label: 'Character formatting', tone: 'index' });
    if (pnFntb > pnPara) regions.push({ start: pnPara * PAGE, end: pnFntb * PAGE, label: 'Paragraph formatting', tone: 'index' });
    if (pnMac * PAGE > pnFntb * PAGE && pnFntb > 0) {
      regions.push({ start: pnFntb * PAGE, end: Math.min(bytes.length, pnMac * PAGE), label: 'Section, page & font tables', tone: 'meta' });
    }
    return {
      revived: { kind: 'text', text: plain, runs, costume: 'paper' },
      meta: [
        ['Words', words.toLocaleString('en-US')],
        ['Characters', plain.length.toLocaleString('en-US')],
        ['Formatting runs', String(runs.length)],
        ['Pictures / OLE objects', pictures ? `${pictures} (shown as placeholders)` : ole ? 'possible (0xBE32 file)' : 'none'],
        ['Encoding', 'Windows-1252 (ANSI)'],
      ],
      regions,
      warnings: [],
    };
  },
};
