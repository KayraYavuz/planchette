import { ByteReader, CorruptFileError, assertImageSize, newRgba, readAscii, startsWith, type RGB } from '../core/bytes';
import { unpackBits } from '../core/codecs';
import type { Bytes, FormatHandler, Region, Resurrection } from '../core/types';

const CAMG_HAM = 0x800;
const CAMG_EHB = 0x80;
const CAMG_LACE = 0x4;
const CAMG_HIRES = 0x8000;

interface Bmhd {
  width: number;
  height: number;
  planes: number;
  masking: number;
  compression: number;
  transparent: number;
  xAspect: number;
  yAspect: number;
}

interface Chunk {
  id: string;
  start: number;
  dataStart: number;
  size: number;
}

function readChunks(bytes: Bytes): { formType: string; chunks: Chunk[] } {
  if (!startsWith(bytes, 'FORM') || bytes.length < 12) throw new CorruptFileError('Missing the IFF "FORM" signature.');
  const r = new ByteReader(bytes, 4);
  const formSize = r.u32be();
  const formType = r.ascii(4);
  const end = Math.min(bytes.length, 8 + formSize);
  const chunks: Chunk[] = [];
  let pos = 12;
  while (pos + 8 <= end) {
    const id = readAscii(bytes, pos, 4);
    r.seek(pos + 4);
    const size = r.u32be();
    const dataStart = pos + 8;
    if (dataStart + size > bytes.length) {
      // Truncated final chunk: keep what exists so BODY can still be partially decoded.
      chunks.push({ id, start: pos, dataStart, size: bytes.length - dataStart });
      break;
    }
    chunks.push({ id, start: pos, dataStart, size });
    pos = dataStart + size + (size & 1);
  }
  return { formType, chunks };
}

function parseBmhd(bytes: Bytes, c: Chunk): Bmhd {
  if (c.size < 20) throw new CorruptFileError('The BMHD (bitmap header) chunk is too short.');
  const r = new ByteReader(bytes, c.dataStart);
  const width = r.u16be();
  const height = r.u16be();
  r.skip(4);
  const planes = r.u8();
  const masking = r.u8();
  const compression = r.u8();
  r.skip(1);
  const transparent = r.u16be();
  const xAspect = r.u8();
  const yAspect = r.u8();
  return { width, height, planes, masking, compression, transparent, xAspect, yAspect };
}

function parseCmap(bytes: Bytes, c: Chunk): RGB[] {
  const n = Math.floor(c.size / 3);
  const colours: RGB[] = [];
  for (let i = 0; i < n; i++) {
    const at = c.dataStart + i * 3;
    colours.push([bytes[at]!, bytes[at + 1]!, bytes[at + 2]!]);
  }
  // Old Amiga software stored 4-bit guns as 0xN0; stretch them so white is 0xFF, not 0xF0.
  const fourBit = colours.length > 0 && colours.every((c3) => c3.every((v) => (v & 0x0f) === 0));
  return fourBit ? colours.map((c3) => c3.map((v) => v | (v >> 4)) as unknown as RGB) : colours;
}

export const iffIlbm: FormatHandler = {
  id: 'iff-ilbm',
  name: 'Amiga IFF ILBM / PBM',
  family: 'image',
  extensions: ['iff', 'ilbm', 'lbm', 'ham', 'ham8', 'pbm'],
  born: 1985,
  died: 1996,
  origin: 'Electronic Arts & Commodore Amiga (Deluxe Paint)',
  causeOfDeath: 'Commodore went bankrupt in 1994; the Amiga faded and took HAM mode with it.',
  epitaph: 'Interleaved bitplanes, Hold-And-Modify magic: 4096 colours from six bits.',
  sample: 'crystal-ball.iff',

  sniff(bytes) {
    if (!startsWith(bytes, 'FORM') || bytes.length < 12) return 0;
    const type = readAscii(bytes, 8, 4);
    return type === 'ILBM' || type === 'PBM ' ? 0.99 : 0.05;
  },

  decode(bytes): Resurrection {
    const { formType, chunks } = readChunks(bytes);
    if (formType !== 'ILBM' && formType !== 'PBM ') {
      throw new CorruptFileError(`This IFF file holds "${formType.trim()}", not a picture.`);
    }
    const chunky = formType === 'PBM ';
    const regions: Region[] = [{ start: 0, end: 12, label: `FORM ${formType.trim()}`, tone: 'header' }];
    const meta: [string, string][] = [];
    let bmhd: Bmhd | undefined;
    let cmap: RGB[] = [];
    let camg = 0;
    let body: Chunk | undefined;
    for (const c of chunks) {
      const end = c.dataStart + c.size;
      if (c.id === 'BMHD') {
        bmhd = parseBmhd(bytes, c);
        regions.push({ start: c.start, end, label: 'BMHD bitmap header', tone: 'header' });
      } else if (c.id === 'CMAP') {
        cmap = parseCmap(bytes, c);
        regions.push({ start: c.start, end, label: `CMAP palette (${cmap.length})`, tone: 'palette' });
      } else if (c.id === 'CAMG') {
        if (c.size >= 4) camg = new ByteReader(bytes, c.dataStart).u32be();
        regions.push({ start: c.start, end, label: 'CAMG display mode', tone: 'meta' });
      } else if (c.id === 'BODY') {
        body = c;
        regions.push({ start: c.start, end, label: 'BODY bitplanes', tone: 'body' });
      } else {
        regions.push({ start: c.start, end, label: `${c.id.trim()} chunk`, tone: 'meta' });
        if (['ANNO', 'AUTH', 'NAME', '(c) '].includes(c.id)) {
          const text = readAscii(bytes, c.dataStart, Math.min(c.size, 200)).replace(/\0+$/, '').trim();
          if (text) meta.push([{ ANNO: 'Annotation', AUTH: 'Author', NAME: 'Title', '(c) ': 'Copyright' }[c.id]!, text]);
        }
      }
    }
    if (!bmhd) throw new CorruptFileError('The picture has no BMHD header chunk.');
    if (!body) throw new CorruptFileError('The picture has no BODY chunk – the pixels were never written.');
    const { width, height, planes, masking, compression } = bmhd;
    assertImageSize(width, height);
    if (planes < 1 || planes > 32 || (planes > 8 && planes !== 24 && planes !== 32)) {
      throw new CorruptFileError(`${planes} bitplanes is not a valid ILBM depth.`);
    }
    if (compression > 1) throw new CorruptFileError(`Unknown ILBM compression method ${compression}.`);

    const ham = (camg & CAMG_HAM) !== 0 && (planes === 6 || planes === 8);
    const ehb = !ham && (camg & CAMG_EHB) !== 0 && planes === 6;
    let palette = cmap.slice();
    if (ehb) {
      palette = palette.slice(0, 32);
      while (palette.length < 32) palette.push([0, 0, 0]);
      for (let i = 0; i < 32; i++) palette.push(palette[i]!.map((v) => v >> 1) as unknown as RGB);
    }
    if (palette.length === 0 && planes <= 8) {
      const n = 1 << planes;
      palette = Array.from({ length: n }, (_, i) => {
        const v = Math.round((i / (n - 1)) * 255);
        return [v, v, v] as RGB;
      });
    }

    const rowBytes = chunky ? width + (width & 1) : ((width + 15) >> 4) << 1;
    const planesPerRow = chunky ? 1 : planes + (masking === 1 ? 1 : 0);
    const total = rowBytes * planesPerRow * height;
    let data: Bytes;
    const bodyBytes = bytes.subarray(body.dataStart, body.dataStart + body.size);
    if (compression === 1) {
      data = unpackBits(bodyBytes, 0, total).data;
    } else {
      if (bodyBytes.length < total) throw new CorruptFileError('The uncompressed BODY is shorter than the image needs.');
      data = bodyBytes.subarray(0, total);
    }

    const rgba = newRgba(width, height);
    const indexRow = new Uint32Array(width);
    for (let y = 0; y < height; y++) {
      const rowStart = y * rowBytes * planesPerRow;
      if (chunky) {
        for (let x = 0; x < width; x++) indexRow[x] = data[rowStart + x]!;
      } else {
        indexRow.fill(0);
        for (let p = 0; p < planes; p++) {
          const planeStart = rowStart + p * rowBytes;
          for (let x = 0; x < width; x++) {
            const bit = (data[planeStart + (x >> 3)]! >> (7 - (x & 7))) & 1;
            if (bit) indexRow[x] = (indexRow[x]! | (1 << p)) >>> 0;
          }
        }
      }
      let prev: [number, number, number] = [...(palette[0] ?? [0, 0, 0])] as [number, number, number];
      for (let x = 0; x < width; x++) {
        const v = indexRow[x]!;
        let rgb: [number, number, number];
        if (planes === 24 || planes === 32) {
          rgb = [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff];
        } else if (ham) {
          const valueBits = planes - 2;
          const ctl = v >> valueBits;
          const val = v & ((1 << valueBits) - 1);
          if (ctl === 0) {
            rgb = [...(palette[val] ?? [0, 0, 0])] as [number, number, number];
          } else {
            rgb = [...prev] as [number, number, number];
            const component = ctl === 1 ? 2 : ctl === 2 ? 0 : 1; // 01 blue, 10 red, 11 green
            rgb[component] = valueBits === 4 ? val * 17 : (val << 2) | (val >> 4);
          }
        } else {
          rgb = [...(palette[v] ?? [0, 0, 0])] as [number, number, number];
        }
        prev = rgb;
        const p = (y * width + x) * 4;
        rgba[p] = rgb[0];
        rgba[p + 1] = rgb[1];
        rgba[p + 2] = rgb[2];
        rgba[p + 3] = masking === 2 && !ham && v === bmhd.transparent ? 0 : planes === 32 ? (v >>> 24) & 0xff : 255;
      }
    }

    const mode = ham ? `HAM${planes} (Hold-And-Modify, ${planes === 6 ? '4,096' : '262,144'} colours)` : ehb ? 'Extra Half-Brite (64 colours)' : planes >= 24 ? `${planes}-bit true colour` : `${1 << planes} colours`;
    meta.unshift(
      ['Dimensions', `${width} × ${height}`],
      ['Layout', chunky ? 'Chunky (Deluxe Paint PBM)' : `${planes} interleaved bitplanes`],
      ['Display mode', mode],
      ['Viewport', [camg & CAMG_HIRES ? 'hi-res' : 'lo-res', camg & CAMG_LACE ? 'interlaced' : ''].filter(Boolean).join(', ')],
      ['Compression', compression === 1 ? 'ByteRun1' : 'none'],
      ['Masking', ['none', 'mask plane', 'transparent colour', 'lasso'][masking] ?? String(masking)],
    );
    return { revived: { kind: 'image', width, height, rgba }, meta, regions, warnings: [] };
  },
};
