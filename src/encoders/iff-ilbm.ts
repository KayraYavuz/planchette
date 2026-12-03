import type { RGB } from '../core/bytes';
import { packBits } from '../core/codecs';
import { ByteWriter } from './util';

export interface IlbmImage {
  width: number;
  height: number;
  planes: number;
  /** Plane values per pixel (palette index, or HAM control+value). */
  values: ArrayLike<number>;
  palette: RGB[];
  camg?: number;
  compress?: boolean;
  /** Use the chunky DPaint "PBM " variant instead of interleaved bitplanes. */
  chunky?: boolean;
  annotation?: string;
  author?: string;
}

function chunk(w: ByteWriter, id: string, body: Uint8Array): void {
  w.ascii(id).u32be(body.length).bytes(body);
  if (body.length & 1) w.u8(0);
}

export function encodeIlbm(img: IlbmImage): Uint8Array {
  const { width, height, planes } = img;
  const compress = img.compress ?? true;
  const bmhd = new ByteWriter()
    .u16be(width).u16be(height).u16be(0).u16be(0)
    .u8(img.chunky ? 8 : planes, 0, compress ? 1 : 0, 0)
    .u16be(0).u8(10, 11).u16be(width).u16be(height)
    .toBytes();
  const cmap = new ByteWriter();
  for (const c of img.palette) cmap.u8(c[0], c[1], c[2]);
  const body = new ByteWriter();
  const rowBytes = img.chunky ? width + (width & 1) : ((width + 15) >> 4) << 1;
  for (let y = 0; y < height; y++) {
    const rows: Uint8Array[] = [];
    if (img.chunky) {
      const row = new Uint8Array(rowBytes);
      for (let x = 0; x < width; x++) row[x] = img.values[y * width + x]!;
      rows.push(row);
    } else {
      for (let p = 0; p < planes; p++) {
        const row = new Uint8Array(rowBytes);
        for (let x = 0; x < width; x++) {
          if ((img.values[y * width + x]! >>> p) & 1) row[x >> 3]! |= 0x80 >> (x & 7);
        }
        rows.push(row);
      }
    }
    for (const row of rows) body.bytes(compress ? packBits(row) : row);
  }
  const form = new ByteWriter();
  chunk(form, 'BMHD', bmhd);
  if (img.palette.length) chunk(form, 'CMAP', cmap.toBytes());
  if (img.camg !== undefined) chunk(form, 'CAMG', new ByteWriter().u32be(img.camg).toBytes());
  if (img.annotation) chunk(form, 'ANNO', new ByteWriter().ascii(img.annotation).toBytes());
  if (img.author) chunk(form, 'AUTH', new ByteWriter().ascii(img.author).toBytes());
  chunk(form, 'BODY', body.toBytes());
  const inner = form.toBytes();
  return new ByteWriter().ascii('FORM').u32be(inner.length + 4).ascii(img.chunky ? 'PBM ' : 'ILBM').bytes(inner).toBytes();
}

/**
 * Greedy Hold-And-Modify (HAM6) encoder: for each pixel choose between one of 16 base colours or
 * modifying one 4-bit component of the previous pixel, whichever is closest.
 */
export function hamEncode(width: number, height: number, rgb: ArrayLike<number>, palette: RGB[]): number[] {
  const out: number[] = [];
  const q = (v: number) => Math.round(v / 17);
  for (let y = 0; y < height; y++) {
    let prev = [q(palette[0]![0]), q(palette[0]![1]), q(palette[0]![2])];
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      const target = [q(rgb[i]!), q(rgb[i + 1]!), q(rgb[i + 2]!)];
      const dist = (c: number[]) => (c[0]! - target[0]!) ** 2 + (c[1]! - target[1]!) ** 2 + (c[2]! - target[2]!) ** 2;
      let best = { value: 0, colour: prev, d: Infinity };
      palette.slice(0, 16).forEach((p, k) => {
        const c = [q(p[0]), q(p[1]), q(p[2])];
        const d = dist(c);
        if (d < best.d) best = { value: k, colour: c, d };
      });
      // ctl 01 = blue (component 2), 10 = red (0), 11 = green (1)
      for (const [ctl, comp] of [[1, 2], [2, 0], [3, 1]] as const) {
        const c = prev.slice();
        c[comp] = target[comp]!;
        const d = dist(c);
        if (d < best.d) best = { value: (ctl << 4) | target[comp]!, colour: c, d };
      }
      out.push(best.value);
      prev = best.colour;
    }
  }
  return out;
}
