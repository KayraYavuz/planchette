/**
 * A tiny deterministic raster toolkit for painting the spooky sample corpus.
 * Pixels hold small integers (palette indices or 0/1 bits).
 */

/** Mulberry32 – deterministic PRNG so `npm run samples` is reproducible. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BAYER8 = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
];

/** Ordered-dither threshold in [0, 1) for pixel (x, y). */
export function bayer(x: number, y: number): number {
  return (BAYER8[(y & 7) * 8 + (x & 7)]! + 0.5) / 64;
}

const FONT: Record<string, string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  ',': ['.....', '.....', '.....', '.....', '.##..', '..#..', '.#...'],
  "'": ['..#..', '..#..', '.#...', '.....', '.....', '.....', '.....'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
};

export class Raster {
  readonly data: Uint8Array;
  constructor(readonly w: number, readonly h: number, fill = 0) {
    this.data = new Uint8Array(w * h).fill(fill);
  }

  get(x: number, y: number): number {
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.data[y * this.w + x]!;
  }

  set(x: number, y: number, v: number): void {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.data[y * this.w + x] = v;
  }

  /** Paint every pixel for which fn returns a value. */
  paint(fn: (x: number, y: number) => number | undefined): this {
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const v = fn(x, y);
        if (v !== undefined) this.data[y * this.w + x] = v;
      }
    }
    return this;
  }

  rect(x0: number, y0: number, w: number, h: number, v: number): this {
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(this.h, Math.round(y0 + h)); y++) {
      for (let x = Math.max(0, Math.round(x0)); x < Math.min(this.w, Math.round(x0 + w)); x++) this.data[y * this.w + x] = v;
    }
    return this;
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, v: number | ((x: number, y: number, d: number) => number | undefined)): this {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (d <= 1) {
          const value = typeof v === 'function' ? v(x, y, Math.sqrt(d)) : v;
          if (value !== undefined) this.set(x, y, value);
        }
      }
    }
    return this;
  }

  circle(cx: number, cy: number, r: number, v: number | ((x: number, y: number, d: number) => number | undefined)): this {
    return this.ellipse(cx, cy, r, r, v);
  }

  /** Fill a polygon (even-odd rule). */
  polygon(points: [number, number][], v: number): this {
    const ys = points.map((p) => p[1]);
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(this.h - 1, Math.ceil(Math.max(...ys))); y++) {
      const xs: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const [x1, y1] = points[i]!;
        const [x2, y2] = points[(i + 1) % points.length]!;
        if ((y1 <= y + 0.5 && y2 > y + 0.5) || (y2 <= y + 0.5 && y1 > y + 0.5)) {
          xs.push(x1 + ((y + 0.5 - y1) / (y2 - y1)) * (x2 - x1));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.ceil(xs[k]! - 0.5); x <= Math.floor(xs[k + 1]! - 0.5); x++) this.set(x, y, v);
      }
    }
    return this;
  }

  line(x0: number, y0: number, x1: number, y1: number, v: number, thickness = 1): this {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let i = 0; i <= steps; i++) {
      const x = x0 + ((x1 - x0) * i) / steps;
      const y = y0 + ((y1 - y0) * i) / steps;
      if (thickness <= 1) this.set(x, y, v);
      else this.circle(x, y, thickness / 2, v);
    }
    return this;
  }

  /** Draw text with the built-in 5×7 font. Returns the width in pixels. */
  text(s: string, x: number, y: number, v: number, scale = 1, spacing = 1): number {
    let cx = x;
    for (const ch of s.toUpperCase()) {
      const glyph = FONT[ch] ?? FONT['?']!;
      glyph.forEach((row, gy) => {
        [...row].forEach((c, gx) => {
          if (c === '#') this.rect(cx + gx * scale, y + gy * scale, scale, scale, v);
        });
      });
      cx += (5 + spacing) * scale;
    }
    return cx - x - spacing * scale;
  }

  static textWidth(s: string, scale = 1, spacing = 1): number {
    return s.length * (5 + spacing) * scale - spacing * scale;
  }

  /** Stamp a character-art sprite; each char maps to a value (missing chars are transparent). */
  sprite(rows: string[], x: number, y: number, map: Record<string, number>, scale = 1): this {
    rows.forEach((row, sy) => {
      [...row].forEach((c, sx) => {
        const v = map[c];
        if (v !== undefined) this.rect(x + sx * scale, y + sy * scale, scale, scale, v);
      });
    });
    return this;
  }
}

/** Bat sprite (wings up). */
export const BAT = [
  '#.........#',
  '##.......##',
  '###.#.#.###',
  '###########',
  '.#########.',
  '..##.#.##..',
  '.....#.....',
];

/** A friendly ghost, 16 × 16. W = sheet, S = shade, E = eye, C = cheek. */
export const GHOST = [
  '.....WWWWWW.....',
  '...WWWWWWWWWW...',
  '..WWWWWWWWWWWW..',
  '.WWWWWWWWWWWWWW.',
  '.WWWEEWWWWEEWWW.',
  'WWWWEEWWWWEEWWWW',
  'WWWWEEWWWWEEWWWW',
  'WWCCWWWWWWWWCCWS',
  'WWWWWWEEEEWWWWWS',
  'WWWWWWEEEEWWWWWS',
  'WWWWWWWEEWWWWWSS',
  'WWWWWWWWWWWWWWSS',
  'WWWWWWWWWWWWWSSS',
  'WWWWWWWWWWWWSSSS',
  'WW.WWW.WWWW.WWSS',
  'W...W...WW...W.S',
];
