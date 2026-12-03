/**
 * Colour tools for possession: resizing, palette selection and dithering under hardware limits.
 * Images are handled as Float32Array RGB (0–255), three floats per pixel.
 */
import type { RGB } from '../core/bytes';

export interface Rgba {
  width: number;
  height: number;
  /** RGBA, 4 bytes per pixel. */
  data: ArrayLike<number>;
}

export interface RgbImage {
  width: number;
  height: number;
  rgb: Float32Array;
}

export type Fit = 'cover' | 'contain';

/**
 * Area-sample `src` into `w × h` target pixels. `pixelAspect` is the displayed width/height of one
 * target pixel (2 for C64 multicolour). Transparent pixels are composited over `bg`.
 */
export function resize(src: Rgba, w: number, h: number, fit: Fit, bg: RGB = [0, 0, 0], pixelAspect = 1): RgbImage {
  const sw = src.width;
  const sh = src.height;
  const out = new Float32Array(w * h * 3);
  const targetAspect = (w * pixelAspect) / h;
  const srcAspect = sw / sh;
  // Source window (cover) or destination window (contain), in source / target pixel units.
  let cropX = 0;
  let cropY = 0;
  let cropW = sw;
  let cropH = sh;
  let ox = 0;
  let oy = 0;
  let dw = w;
  let dh = h;
  if (fit === 'cover') {
    if (srcAspect > targetAspect) {
      cropW = sh * targetAspect;
      cropX = (sw - cropW) / 2;
    } else {
      cropH = sw / targetAspect;
      cropY = (sh - cropH) / 2;
    }
  } else if (srcAspect > targetAspect) {
    dh = (w * pixelAspect) / srcAspect;
    oy = (h - dh) / 2;
  } else {
    dw = (h * srcAspect) / pixelAspect;
    ox = (w - dw) / 2;
  }
  const d = src.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3;
      if (x + 0.5 < ox || x + 0.5 >= ox + dw || y + 0.5 < oy || y + 0.5 >= oy + dh) {
        out[o] = bg[0];
        out[o + 1] = bg[1];
        out[o + 2] = bg[2];
        continue;
      }
      const sx0 = cropX + ((x - ox) / dw) * cropW;
      const sx1 = cropX + ((x + 1 - ox) / dw) * cropW;
      const sy0 = cropY + ((y - oy) / dh) * cropH;
      const sy1 = cropY + ((y + 1 - oy) / dh) * cropH;
      const ix0 = Math.max(0, Math.floor(sx0));
      const ix1 = Math.min(sw, Math.max(ix0 + 1, Math.ceil(sx1)));
      const iy0 = Math.max(0, Math.floor(sy0));
      const iy1 = Math.min(sh, Math.max(iy0 + 1, Math.ceil(sy1)));
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let yy = iy0; yy < iy1; yy++) {
        for (let xx = ix0; xx < ix1; xx++) {
          const p = (yy * sw + xx) * 4;
          const a = d[p + 3]! / 255;
          r += d[p]! * a + bg[0] * (1 - a);
          g += d[p + 1]! * a + bg[1] * (1 - a);
          b += d[p + 2]! * a + bg[2] * (1 - a);
          n++;
        }
      }
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
    }
  }
  return { width: w, height: h, rgb: out };
}

/** Perceptual-ish squared distance ("redmean"). */
export function dist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const rm = (r1 + r2) / 2;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
}

export function nearest(palette: readonly RGB[], r: number, g: number, b: number): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const c = palette[i]!;
    const dd = dist(r, g, b, c[0], c[1], c[2]);
    if (dd < bestD) {
      bestD = dd;
      best = i;
    }
  }
  return best;
}

const BAYER8 = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
];

/** Ordered-dither threshold in (0, 1). */
export function bayer(x: number, y: number): number {
  return (BAYER8[(y & 7) * 8 + (x & 7)]! + 0.5) / 64;
}

/** Median-cut palette of up to `k` colours (samples at most ~60k pixels). */
export function medianCut(img: RgbImage, k: number): RGB[] {
  const n = img.width * img.height;
  const step = Math.max(1, Math.floor(n / 60000));
  const pts: number[][] = [];
  for (let i = 0; i < n; i += step) pts.push([img.rgb[i * 3]!, img.rgb[i * 3 + 1]!, img.rgb[i * 3 + 2]!]);
  const boxes: number[][][] = [pts];
  const range = (box: number[][], c: number) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of box) {
      if (p[c]! < lo) lo = p[c]!;
      if (p[c]! > hi) hi = p[c]!;
    }
    return hi - lo;
  };
  while (boxes.length < k) {
    let bi = -1;
    let bc = 0;
    let br = 0;
    boxes.forEach((box, i) => {
      if (box.length < 2) return;
      for (let c = 0; c < 3; c++) {
        const r = range(box, c) * Math.sqrt(box.length);
        if (r > br) {
          br = r;
          bi = i;
          bc = c;
        }
      }
    });
    if (bi < 0) break;
    const box = boxes[bi]!.sort((a, b) => a[bc]! - b[bc]!);
    const mid = box.length >> 1;
    boxes.splice(bi, 1, box.slice(0, mid), box.slice(mid));
  }
  const palette = boxes
    .filter((b) => b.length)
    .map((box) => {
      const s = [0, 0, 0];
      for (const p of box) for (let c = 0; c < 3; c++) s[c]! += p[c]!;
      return s.map((v) => Math.round(v / box.length)) as unknown as RGB;
    });
  // Darkest first: HAM uses entry 0 as the colour each scanline starts from.
  return palette.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
}

/** Floyd–Steinberg dithering to an arbitrary palette, with a 15-bit lookup cache. */
export function floydSteinberg(img: RgbImage, palette: readonly RGB[]): Uint8Array {
  const { width: w, height: h } = img;
  const buf = Float32Array.from(img.rgb);
  const out = new Uint8Array(w * h);
  const cache = new Int16Array(32768).fill(-1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3;
      const r = Math.min(255, Math.max(0, buf[o]!));
      const g = Math.min(255, Math.max(0, buf[o + 1]!));
      const b = Math.min(255, Math.max(0, buf[o + 2]!));
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      let idx = cache[key]!;
      if (idx < 0) {
        idx = nearest(palette, r, g, b);
        cache[key] = idx;
      }
      out[y * w + x] = idx;
      const c = palette[idx]!;
      const er = r - c[0];
      const eg = g - c[1];
      const eb = b - c[2];
      const spread = (dx: number, dy: number, f: number) => {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || xx >= w || yy >= h) return;
        const q = (yy * w + xx) * 3;
        buf[q]! += er * f;
        buf[q + 1]! += eg * f;
        buf[q + 2]! += eb * f;
      };
      spread(1, 0, 7 / 16);
      spread(-1, 1, 3 / 16);
      spread(0, 1, 5 / 16);
      spread(1, 1, 1 / 16);
    }
  }
  return out;
}

/** Atkinson dithering to 1-bit (1 = black), as on the original Macintosh. */
export function atkinson(img: RgbImage): Uint8Array {
  const { width: w, height: h } = img;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = 0.299 * img.rgb[i * 3]! + 0.587 * img.rgb[i * 3 + 1]! + 0.114 * img.rgb[i * 3 + 2]!;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const v = lum[i]!;
      const white = v >= 128;
      out[i] = white ? 0 : 1;
      const err = (v - (white ? 255 : 0)) / 8;
      for (const [dx, dy] of [[1, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [0, 2]] as const) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx >= 0 && xx < w && yy < h) lum[yy * w + xx]! += err;
      }
    }
  }
  return out;
}

/** Nearest palette index per pixel with ordered dithering of strength `amount` (0–255 units). */
export function orderedNearest(img: RgbImage, palette: readonly RGB[], amount: number): Uint8Array {
  const { width: w, height: h } = img;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3;
      const t = (bayer(x, y) - 0.5) * amount;
      out[y * w + x] = nearest(palette, img.rgb[o]! + t, img.rgb[o + 1]! + t, img.rgb[o + 2]! + t);
    }
  }
  return out;
}
