import { CorruptFileError } from '../core/bytes';
import { safeFileName } from '../core/filename';
import type { Bytes, ContainerEntry, FormatHandler, Region, Resurrection } from '../core/types';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function latin1(bytes: Bytes): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return s;
}

const BEGIN = /^begin(-base64)?\s+([0-7]{3,4})\s+(.+?)\s*$/gm;

/** Decode one uuencoded line; returns the bytes it carries. */
function uuLine(line: string): number[] {
  const n = (line.charCodeAt(0) - 32) & 63;
  const out: number[] = [];
  for (let i = 1; out.length < n; i += 4) {
    const c = [0, 1, 2, 3].map((k) => (i + k < line.length ? (line.charCodeAt(i + k) - 32) & 63 : 0));
    out.push(((c[0]! << 2) | (c[1]! >> 4)) & 255, ((c[1]! << 4) | (c[2]! >> 2)) & 255, ((c[2]! << 6) | c[3]!) & 255);
    if (i > line.length + 4) break;
  }
  return out.slice(0, n);
}

function base64Lines(lines: string[]): number[] {
  const out: number[] = [];
  let acc = 0;
  let bits = 0;
  for (const line of lines) {
    for (const ch of line) {
      if (ch === '=') return out;
      const v = B64.indexOf(ch);
      if (v < 0) continue;
      acc = (acc << 6) | v;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out.push((acc >> bits) & 255);
      }
    }
  }
  return out;
}

export const uuencode: FormatHandler = {
  id: 'uuencode',
  name: 'uuencode (Usenet & e-mail)',
  family: 'container',
  extensions: ['uue', 'uu', 'eml', 'mbox'],
  born: 1980,
  died: 2000,
  origin: 'Mary Ann Horton, UUCP on Unix (BSD 4.0)',
  causeOfDeath: 'MIME and Base64 attachments replaced it; Usenet binaries moved to yEnc.',
  epitaph: 'It smuggled pictures through text-only networks, 45 bytes per line.',
  sample: 'usenet-post.txt',

  sniff(bytes) {
    const head = latin1(bytes.subarray(0, 65536));
    BEGIN.lastIndex = 0;
    return BEGIN.test(head) ? 0.97 : 0;
  },

  decode(bytes): Resurrection {
    const text = latin1(bytes);
    const entries: ContainerEntry[] = [];
    const regions: Region[] = [];
    BEGIN.lastIndex = 0;
    let m: RegExpExecArray | null;
    let lastEnd = 0;
    while ((m = BEGIN.exec(text))) {
      const isB64 = !!m[1];
      const name = safeFileName(m[3]!, 'buried-file');
      const startLine = m.index + m[0].length;
      const endMatch = (isB64 ? /^====\s*$/m : /^end\s*$/m).exec(text.slice(startLine));
      const blockEnd = endMatch ? startLine + endMatch.index + endMatch[0].length : text.length;
      const body = text.slice(startLine, endMatch ? startLine + endMatch.index : text.length);
      const lines = body.split(/\r?\n/).filter((l) => l.length > 0);
      let data: number[];
      if (isB64) data = base64Lines(lines);
      else {
        data = [];
        for (const line of lines) {
          if (line === '`' || line === ' ') continue;
          for (const b of uuLine(line)) data.push(b);
        }
      }
      if (m.index > lastEnd) regions.push({ start: lastEnd, end: m.index, label: 'Surrounding text', tone: 'meta' });
      regions.push({ start: m.index, end: startLine, label: `begin ${m[2]} ${name}`.slice(0, 40), tone: 'header' });
      regions.push({ start: startLine, end: blockEnd, label: `${isB64 ? 'Base64' : 'uuencoded'} body`, tone: 'body' });
      lastEnd = blockEnd;
      entries.push({
        name,
        bytes: Uint8Array.from(data),
        note: `mode ${m[2]}, ${isB64 ? 'base64' : 'uuencode'}${endMatch ? '' : ', missing "end" line'}`,
      });
      if (entries.length > 256) break;
    }
    if (!entries.length) throw new CorruptFileError('No "begin <mode> <name>" line was found.');
    if (lastEnd < bytes.length) regions.push({ start: lastEnd, end: bytes.length, label: 'Surrounding text', tone: 'meta' });
    const subject = /^Subject:\s*(.+)$/m.exec(text);
    const meta: [string, string][] = [['Buried files', entries.map((e) => `${e.name} (${e.bytes.length} bytes)`).join(', ')]];
    if (subject) meta.unshift(['Subject', subject[1]!.trim()]);
    const group = /^Newsgroups:\s*(.+)$/m.exec(text);
    if (group) meta.push(['Newsgroups', group[1]!.trim()]);
    return { revived: { kind: 'container', entries }, meta, regions, warnings: [] };
  },
};
