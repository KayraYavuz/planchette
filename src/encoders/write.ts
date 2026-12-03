import type { TextRun } from '../core/types';
import { ByteWriter } from './util';

const PAGE = 128;

function cp1252(s: string): number[] {
  // Characters used by our encoders are Latin-1, which coincides with Windows-1252 for 0xA0–0xFF.
  return [...s].map((c) => {
    const code = c.charCodeAt(0);
    return code < 256 ? code : 0x3f;
  });
}

interface Fod {
  fcLim: number;
  props: number[]; // FPROP bytes after cch
}

/** Lay out FODs into 128-byte FKP pages (FODs grow forward, FPROPs backward). */
function fkpPages(fcStart: number, fods: Fod[]): Uint8Array[] {
  const pages: Uint8Array[] = [];
  let i = 0;
  let fcFirst = fcStart;
  while (i < fods.length) {
    const page = new Uint8Array(PAGE);
    const view = new DataView(page.buffer);
    view.setUint32(0, fcFirst, true);
    let count = 0;
    let propTop = 127; // FPROPs live in [propTop, 127)
    const placed = new Map<string, number>();
    while (i < fods.length && count < 16) {
      const fod = fods[i]!;
      const key = fod.props.join(',');
      let bfprop = placed.get(key);
      if (bfprop === undefined) {
        const size = 1 + fod.props.length;
        if (propTop - size < 4 + (count + 1) * 6) break;
        propTop -= size;
        page[propTop] = fod.props.length;
        page.set(fod.props, propTop + 1);
        bfprop = propTop - 4;
        placed.set(key, bfprop);
      }
      view.setUint32(4 + count * 6, fod.fcLim, true);
      view.setUint16(8 + count * 6, bfprop, true);
      fcFirst = fod.fcLim;
      count++;
      i++;
    }
    page[127] = count;
    pages.push(page);
  }
  return pages;
}

/** Encode formatted runs as a Microsoft Write 3.x document. */
export function encodeWrite(runs: TextRun[], fontName = 'Times New Roman'): Uint8Array {
  const text: number[] = [];
  const charFods: Fod[] = [];
  for (const run of runs) {
    const bytes = cp1252(run.text.replace(/\n/g, '\r\n'));
    if (!bytes.length) continue;
    text.push(...bytes);
    const b1 = (run.bold ? 1 : 0) | (run.italic ? 2 : 0);
    charFods.push({ fcLim: PAGE + text.length, props: [b1, 24, run.underline ? 1 : 0] });
  }
  const fcMac = PAGE + text.length;
  const pnChar = Math.ceil(fcMac / PAGE);
  const charPages = fkpPages(PAGE, charFods.length ? charFods : [{ fcLim: fcMac, props: [0, 24, 0] }]);
  const pnPara = pnChar + charPages.length;
  // One paragraph run covering everything, with default (left-aligned) properties.
  const paraPages = fkpPages(PAGE, [{ fcLim: fcMac, props: [0] }]);
  const pnFfntb = pnPara + paraPages.length;
  const pnMac = pnFfntb + 1;

  const w = new ByteWriter();
  w.u8(0x31, 0xbe, 0, 0, 0, 0xab).zeros(8).u32le(fcMac);
  w.u16le(pnPara).u16le(pnFfntb).u16le(pnFfntb).u16le(pnFfntb).u16le(pnFfntb).u16le(pnFfntb);
  w.zeros(96 - w.length).u16le(pnMac).align(PAGE);
  w.bytes(text).align(PAGE);
  for (const p of charPages) w.bytes(p);
  for (const p of paraPages) w.bytes(p);
  // Font face name table: count, then (cbFfn, family, name\0), terminated by 0xFFFF.
  w.u16le(1).u16le(fontName.length + 2).u8(0x10).ascii(fontName).u8(0).u16le(0xffff).align(PAGE);
  return w.toBytes();
}
