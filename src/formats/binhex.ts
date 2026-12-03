import { ByteReader, CorruptFileError } from '../core/bytes';
import { crc16xmodem } from '../core/codecs';
import { decodeWith } from '../core/codepages';
import { safeFileName } from '../core/filename';
import type { Bytes, ContainerEntry, FormatHandler, Region, Resurrection } from '../core/types';

export const BINHEX_ALPHABET = '!"#$%&\'()*+,-012345689@ABCDEFGHIJKLMNPQRSTUVXYZ[`abcdefhijklmpqr';
const MARKER = '(This file must be converted with BinHex';

function latin1(bytes: Bytes): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return s;
}

/** Undo the 0x90 run-length encoding applied before the 6-bit text encoding. */
export function unRle90(data: number[]): Bytes {
  const out: number[] = [];
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const b = data[i]!;
    if (b === 0x90) {
      const n = data[++i];
      if (n === undefined) break;
      if (n === 0) {
        out.push(0x90);
        last = 0x90;
      } else {
        for (let k = 1; k < n; k++) out.push(last);
      }
    } else {
      out.push(b);
      last = b;
    }
    if (out.length > 64 * 1024 * 1024) throw new CorruptFileError('The BinHex stream expands to an implausible size.');
  }
  return Uint8Array.from(out);
}

export const binhex: FormatHandler = {
  id: 'binhex',
  name: 'BinHex 4.0 (.HQX)',
  family: 'container',
  extensions: ['hqx', 'hcx'],
  born: 1985,
  died: 2001,
  origin: 'Yves Lempereur, for the classic Macintosh',
  causeOfDeath: 'Mac OS X abandoned resource forks; ZIP and MIME took over.',
  epitaph: 'It carried both forks of every Mac file safely through 7-bit e-mail.',
  sample: 'haunted.hqx',

  sniff(bytes) {
    return latin1(bytes.subarray(0, 4096)).includes(MARKER) ? 0.98 : 0;
  },

  decode(bytes): Resurrection {
    const text = latin1(bytes);
    const markerAt = text.indexOf(MARKER);
    if (markerAt < 0) throw new CorruptFileError('The "(This file must be converted with BinHex 4.0)" line is missing.');
    const start = text.indexOf(':', markerAt + MARKER.length);
    if (start < 0) throw new CorruptFileError('The BinHex data never starts (no opening colon).');
    const stop = text.indexOf(':', start + 1);
    const encoded = text.slice(start + 1, stop < 0 ? text.length : stop);
    const sextets: number[] = [];
    for (const ch of encoded) {
      if (ch === '\n' || ch === '\r' || ch === ' ' || ch === '\t') continue;
      const v = BINHEX_ALPHABET.indexOf(ch);
      if (v < 0) throw new CorruptFileError(`"${ch}" is not a BinHex character.`);
      sextets.push(v);
    }
    const packed: number[] = [];
    for (let i = 0; i + 1 < sextets.length; i += 4) {
      const a = sextets[i]!;
      const b = sextets[i + 1]!;
      const c = sextets[i + 2];
      const d = sextets[i + 3];
      packed.push(((a << 2) | (b >> 4)) & 255);
      if (c !== undefined) packed.push(((b << 4) | (c >> 2)) & 255);
      if (c !== undefined && d !== undefined) packed.push(((c << 6) | d) & 255);
    }
    const data = unRle90(packed);
    const r = new ByteReader(data);
    const nameLen = r.u8();
    if (nameLen < 1 || nameLen > 63) throw new CorruptFileError('The BinHex header has an impossible file-name length.');
    const rawName = decodeWith('macintosh', r.slice(nameLen));
    const name = safeFileName(rawName, 'untitled');
    r.skip(1); // version
    const type = r.ascii(4);
    const creator = r.ascii(4);
    const flags = r.u16be();
    const dataLen = r.u32be();
    const rsrcLen = r.u32be();
    const headerEnd = r.pos;
    const headerCrc = r.u16be();
    const warnings: string[] = [];
    if (crc16xmodem(data, 0, headerEnd) !== headerCrc) warnings.push('Header checksum mismatch – the spirit may be distorted.');
    if (dataLen + rsrcLen > data.length) throw new CorruptFileError('The BinHex forks are longer than the decoded data.');
    const dataStart = r.pos;
    const dataFork = r.slice(dataLen);
    const dataCrc = r.u16be();
    if (crc16xmodem(data, dataStart, dataStart + dataLen) !== dataCrc) warnings.push('Data fork checksum mismatch.');
    const rsrcStart = r.pos;
    const rsrcFork = r.slice(rsrcLen);
    const rsrcCrc = r.remaining >= 2 ? r.u16be() : -1;
    if (rsrcCrc >= 0 && crc16xmodem(data, rsrcStart, rsrcStart + rsrcLen) !== rsrcCrc) warnings.push('Resource fork checksum mismatch.');

    const entries: ContainerEntry[] = [];
    if (dataLen) entries.push({ name, bytes: dataFork, macType: type, note: `data fork · type ${type} · creator ${creator}` });
    if (rsrcLen) entries.push({ name: `${name}.rsrc`, bytes: rsrcFork, note: 'resource fork' });
    const regions: Region[] = [
      { start: 0, end: start + 1, label: 'Marker line', tone: 'header' },
      { start: start + 1, end: stop < 0 ? bytes.length : stop + 1, label: '6-bit encoded forks', tone: 'body' },
    ];
    if (stop >= 0 && stop + 1 < bytes.length) regions.push({ start: stop + 1, end: bytes.length, label: 'Trailing text', tone: 'trailer' });
    return {
      revived: { kind: 'container', entries },
      meta: [
        ['Mac file name', rawName],
        ['Type / creator', `${type} / ${creator}`],
        ['Finder flags', `0x${flags.toString(16).padStart(4, '0')}`],
        ['Data fork', `${dataLen.toLocaleString('en-US')} bytes`],
        ['Resource fork', `${rsrcLen.toLocaleString('en-US')} bytes`],
        ['Checksums', warnings.length ? 'mismatch' : 'all three CRCs valid'],
      ],
      regions,
      warnings,
    };
  },
};
