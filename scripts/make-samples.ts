/**
 * Builds the spooky demo corpus in public/samples/ using Planchette's own encoders.
 *   npm run samples          – (re)write the files
 *   npm run samples:check    – fail if the committed files are out of date
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RGB } from '../src/core/bytes';
import { encodeCp437 } from '../src/core/codepages';
import type { TextRun } from '../src/core/types';
import { encodeAnsi } from '../src/encoders/ansi';
import { encodeBinHex } from '../src/encoders/binhex';
import { encodeCardfile } from '../src/encoders/cardfile';
import { encodeDbf } from '../src/encoders/dbase';
import { encodeIlbm, hamEncode } from '../src/encoders/iff-ilbm';
import { encodeKoala } from '../src/encoders/koala';
import { encodePunchedCards } from '../src/encoders/legacy-text';
import { encodeWk1 } from '../src/encoders/lotus-wk1';
import { encodeMacPaint } from '../src/encoders/macpaint';
import { encodeNetpbm } from '../src/encoders/netpbm';
import { encodePcx } from '../src/encoders/pcx';
import { uuencodeText } from '../src/encoders/uuencode';
import { encodeWordStar } from '../src/encoders/wordstar';
import { encodeWrite } from '../src/encoders/write';
import { encodeXbm } from '../src/encoders/xbm';
import { encodeZx, zxAttr } from '../src/encoders/zx-scr';
import { EGA_PALETTE } from '../src/formats/pcx';
import { BAT, GHOST, Raster, bayer, rng } from './art';
import { decodePng } from '../tools/png';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'samples');
const ascii = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0) & 255));
const mix = (a: number, b: number, t: number) => Math.round(a + (b - a) * Math.min(1, Math.max(0, t)));
const mixRgb = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/* ------------------------------------------------------------------ MacPaint */

function branch(r: Raster, x: number, y: number, angle: number, len: number, thick: number, depth: number, rand: () => number): void {
  const x2 = x + Math.cos(angle) * len;
  const y2 = y + Math.sin(angle) * len;
  r.line(x, y, x2, y2, 1, thick);
  if (depth === 0) return;
  branch(r, x2, y2, angle - 0.35 - rand() * 0.35, len * 0.72, Math.max(1, thick * 0.62), depth - 1, rand);
  branch(r, x2, y2, angle + 0.25 + rand() * 0.35, len * 0.66, Math.max(1, thick * 0.6), depth - 1, rand);
}

function tombstone(r: Raster, x: number, y: number, w: number, h: number, label: string, scale = 2): void {
  r.circle(x + w / 2, y + w / 2, w / 2 + 3, 1);
  r.rect(x - 3, y + w / 2, w + 6, h - w / 2 + 3, 1);
  r.circle(x + w / 2, y + w / 2, w / 2, 0);
  r.rect(x, y + w / 2, w, h - w / 2, 0);
  const tw = Raster.textWidth(label, scale);
  r.text(label, x + (w - tw) / 2, y + w / 2, 1, scale);
}

function hauntedHouse(): Uint8Array {
  const r = new Raster(576, 720);
  const rand = rng(1984);
  const horizon = 600;
  r.paint((x, y) => (bayer(x, y) < 0.94 - 0.55 * (y / horizon) ? 1 : 0));
  for (let i = 0; i < 140; i++) {
    const x = rand() * 576;
    const y = rand() * 330;
    r.set(x, y, 0);
    if (rand() < 0.2) [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => r.set(x + dx!, y + dy!, 0));
  }
  // Moon with dithered halo and craters.
  r.circle(420, 150, 104, (x, y, d) => (bayer(x, y) < 0.55 * (1 - d) ? 0 : undefined));
  r.circle(420, 150, 74, 0);
  for (const [cx, cy, cr] of [[395, 128, 14], [445, 170, 18], [430, 112, 8], [400, 180, 7]] as const) {
    r.circle(cx, cy, cr, (x, y) => (bayer(x, y) < 0.28 ? 1 : 0));
  }
  // Bats crossing the moon.
  for (const [bx, by, s] of [[360, 120, 4], [455, 205, 3], [300, 80, 3], [500, 90, 2], [250, 190, 2]] as const) {
    r.sprite(BAT, bx, by, { '#': 1 }, s);
  }
  // Hill.
  r.paint((x, y) => (y > 520 + 28 * Math.sin(x / 70) + 14 * Math.sin(x / 23 + 1) ? 1 : undefined));
  // The house.
  const bx = 200;
  const by = 330;
  r.rect(bx, by, 170, 200, 1);
  r.polygon([[bx - 18, by + 4], [bx + 85, by - 92], [bx + 188, by + 4]], 1);
  r.rect(bx + 118, by - 80, 56, 140, 1);
  r.polygon([[bx + 108, by - 78], [bx + 146, by - 176], [bx + 184, by - 78]], 1);
  r.rect(bx + 28, by - 70, 20, 60, 1);
  r.line(bx + 146, by - 176, bx + 146, by - 200, 1, 2);
  r.line(bx + 136, by - 192, bx + 156, by - 192, 1, 2);
  const lit = (x: number, y: number, w: number, h: number) => {
    r.rect(x, y, w, h, 0);
    r.rect(x + w / 2 - 1.5, y, 3, h, 1);
    r.rect(x, y + h / 2 - 1.5, w, 3, 1);
  };
  lit(bx + 18, by + 30, 36, 44);
  lit(bx + 18, by + 110, 36, 44);
  lit(bx + 96, by + 110, 36, 44);
  r.rect(bx + 96, by + 30, 36, 44, 0);
  r.paint((x, y) => (x >= bx + 96 && x < bx + 132 && y >= by + 30 && y < by + 74 && (x + y) % 9 < 3 ? 1 : undefined));
  r.circle(bx + 146, by - 30, 14, 0);
  r.line(bx + 146, by - 44, bx + 146, by - 16, 1, 2);
  r.line(bx + 132, by - 30, bx + 160, by - 30, 1, 2);
  r.rect(bx + 66, by + 160, 34, 40, 0);
  r.rect(bx + 70, by + 164, 26, 36, 1);
  r.circle(bx + 90, by + 184, 2, 0);
  // A ghost peeking from the attic window.
  r.sprite(GHOST, bx + 70, by - 40, { W: 0, S: 0, E: 1, C: 1 }, 2);
  // Dead tree.
  branch(r, 80, 610, -Math.PI / 2 - 0.08, 120, 16, 6, rand);
  // Graves.
  tombstone(r, 30, 556, 44, 64, 'RIP');
  tombstone(r, 446, 544, 50, 72, 'RIP');
  tombstone(r, 516, 568, 36, 54, '84', 2);
  // Title.
  const title = 'HAPPY KIROWEEN';
  r.text(title, (576 - Raster.textWidth(title, 4)) / 2, 640, 0, 4);
  const sub = 'MACPAINT 1984 - RESURRECTED 2026';
  r.text(sub, (576 - Raster.textWidth(sub, 2)) / 2, 684, 0, 2);
  // Frame.
  r.rect(0, 0, 576, 4, 1).rect(0, 716, 576, 4, 1).rect(0, 0, 4, 720, 1).rect(572, 0, 4, 720, 1);
  return encodeMacPaint(r.data);
}

function ghostMacPaint(): Uint8Array {
  const r = new Raster(576, 720);
  r.paint((x, y) => (bayer(x, y) < 0.72 + 0.2 * (y / 720) ? 1 : 0));
  r.sprite(GHOST, 96 + 8, 120 + 8, { W: 1, S: 1, E: 1, C: 1 }, 24);
  r.sprite(GHOST, 96, 120, { W: 0, E: 1 }, 24);
  r.sprite(GHOST, 96, 120, { S: 2, C: 3 }, 24);
  r.paint((x, y) => {
    const v = r.get(x, y);
    if (v === 2) return bayer(x, y) < 0.35 ? 1 : 0;
    if (v === 3) return bayer(x, y) < 0.6 ? 1 : 0;
    return undefined;
  });
  const boo = 'BOO!';
  r.text(boo, (576 - Raster.textWidth(boo, 14)) / 2 + 6, 548, 1, 14);
  r.text(boo, (576 - Raster.textWidth(boo, 14)) / 2, 542, 0, 14);
  const sub = 'BINHEXED ON HALLOWEEN 1993';
  r.rect(40, 652, 496, 34, 1);
  r.text(sub, (576 - Raster.textWidth(sub, 3)) / 2, 658, 0, 3);
  return encodeMacPaint(r.data);
}

/* ------------------------------------------------------------------ PCX */

function pumpkinPatch(): Uint8Array {
  const W = 320;
  const H = 200;
  const palette: RGB[] = Array.from({ length: 256 }, () => [0, 0, 0] as RGB);
  const skyStops: RGB[] = [[14, 8, 34], [58, 20, 84], [150, 44, 92], [232, 116, 58]];
  for (let i = 0; i < 64; i++) {
    const t = (i / 63) * (skyStops.length - 1);
    const k = Math.min(skyStops.length - 2, Math.floor(t));
    palette[i] = mixRgb(skyStops[k]!, skyStops[k + 1]!, t - k);
  }
  for (let i = 0; i < 32; i++) palette[64 + i] = mixRgb([70, 22, 4], [255, 170, 60], i / 31);
  for (let i = 0; i < 16; i++) palette[96 + i] = mixRgb([10, 36, 12], [96, 150, 48], i / 15);
  for (let i = 0; i < 16; i++) palette[112 + i] = mixRgb([255, 196, 40], [255, 250, 210], i / 15);
  palette[128] = [0, 0, 0];
  palette[129] = [16, 8, 26];
  palette[130] = [246, 240, 214];
  palette[131] = [214, 204, 172];
  palette[132] = [36, 20, 44];
  palette[133] = [255, 255, 255];

  const r = new Raster(W, H);
  r.paint((x, y) => {
    const t = Math.min(1, y / 150) * 63;
    const base = Math.floor(t);
    return Math.min(63, base + (bayer(x, y) < t - base ? 1 : 0));
  });
  const rand = rng(1985);
  for (let i = 0; i < 60; i++) r.set(rand() * W, rand() * 70, 133);
  r.circle(252, 44, 24, (x, y, d) => (d > 0.85 && bayer(x, y) < 0.5 ? 131 : 130));
  r.circle(244, 38, 5, 131);
  r.circle(260, 52, 4, 131);
  for (const [bx, by, s] of [[60, 30, 2], [96, 52, 1], [200, 24, 1], [150, 64, 1]] as const) r.sprite(BAT, bx, by, { '#': 129 }, s);
  r.paint((x, y) => (y > 118 + 12 * Math.sin(x / 40) + 5 * Math.sin(x / 13) ? 129 : undefined));
  for (let x = 6; x < W; x += 18) r.rect(x, 112 + 12 * Math.sin(x / 40) - 4, 3, 26, 132);
  r.paint((x, y) => {
    const fy = 120 + 12 * Math.sin(x / 40);
    return Math.abs(y - fy) < 1 || Math.abs(y - fy - 9) < 1 ? 132 : undefined;
  });
  r.paint((x, y) => (y > 150 + 6 * Math.sin(x / 25) ? 128 : undefined));
  // Vines.
  r.paint((x, y) => (y > 160 && Math.abs(y - (172 + 6 * Math.sin(x / 9))) < 1.2 ? 100 : undefined));

  const pumpkin = (cx: number, cy: number, rx: number, ry: number, face: boolean) => {
    r.ellipse(cx, cy, rx, ry, (x, y, d) => {
      const rib = Math.abs(Math.cos(((x - cx) / rx) * Math.PI * 2.2));
      const light = 1 - d * 0.75 + rib * 0.18 - ((y - cy) / ry) * 0.15;
      return 64 + Math.max(0, Math.min(31, Math.round(light * 31 - 4 + (bayer(x, y) - 0.5) * 3)));
    });
    r.rect(cx - 2, cy - ry - 5, 4, 7, 104);
    r.line(cx + 1, cy - ry - 3, cx + 7, cy - ry - 8, 106);
    if (!face) return;
    const glow = (x: number, y: number) => 112 + Math.max(0, Math.min(15, Math.round(15 - Math.hypot(x - cx, y - cy) / (rx / 9))));
    const tri = (pts: [number, number][]) => {
      const tmp = new Raster(W, H);
      tmp.polygon(pts, 1);
      r.paint((x, y) => (tmp.get(x, y) ? glow(x, y) : undefined));
    };
    tri([[cx - rx * 0.55, cy - ry * 0.05], [cx - rx * 0.32, cy - ry * 0.5], [cx - rx * 0.1, cy - ry * 0.05]]);
    tri([[cx + rx * 0.1, cy - ry * 0.05], [cx + rx * 0.32, cy - ry * 0.5], [cx + rx * 0.55, cy - ry * 0.05]]);
    tri([[cx - rx * 0.12, cy + ry * 0.1], [cx, cy - ry * 0.15], [cx + rx * 0.12, cy + ry * 0.1]]);
    const mouth: [number, number][] = [];
    const n = 7;
    for (let i = 0; i <= n; i++) mouth.push([cx - rx * 0.6 + (i * rx * 1.2) / n, cy + ry * (i % 2 ? 0.25 : 0.35)]);
    for (let i = n; i >= 0; i--) mouth.push([cx - rx * 0.6 + (i * rx * 1.2) / n, cy + ry * (0.62 - Math.abs(i - n / 2) * 0.03) - (i % 2 ? 0 : 6)]);
    tri(mouth);
  };
  pumpkin(70, 168, 30, 22, true);
  pumpkin(150, 178, 18, 13, false);
  pumpkin(222, 164, 38, 28, true);
  pumpkin(292, 182, 16, 11, false);
  r.text('KIROWEEN', 6, 6, 120, 1);
  return encodePcx({ width: W, height: H, mode: 'vga256', indices: r.data, palette });
}

/* ------------------------------------------------------------------ IFF HAM6 */

function crystalBall(): Uint8Array {
  const W = 320;
  const H = 200;
  const rgb = new Uint8Array(W * H * 3);
  const cx = 160;
  const cy = 88;
  const R = 66;
  const put = (x: number, y: number, c: RGB) => rgb.set(c, (y * W + x) * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy);
      let c: RGB = mixRgb([40, 18, 70], [4, 2, 10], Math.hypot(dx / 220, dy / 160));
      if (d > R && d < R + 40) c = mixRgb(c, [40, 160, 150], 0.35 * (1 - (d - R) / 40) ** 2);
      const standTop = cy + R - 6;
      if (y >= standTop && y < standTop + 46) {
        const t = (y - standTop) / 46;
        const half = 40 + t * 34;
        if (Math.abs(dx) < half) {
          const shine = 1 - Math.abs(dx) / half;
          c = mixRgb([70, 40, 12], [236, 186, 96], shine * 0.9 + 0.1 - t * 0.2);
        }
      }
      if (d <= R) {
        const a = Math.atan2(dy, dx);
        const swirl = 0.5 + 0.5 * Math.sin(a * 3 + (d / R) * 7.5);
        const core = 1 - d / R;
        c = mixRgb([46, 12, 92], [36, 200, 180], core * 0.85 + swirl * 0.25);
        c = mixRgb(c, [236, 220, 255], Math.max(0, swirl - 0.75) * 1.4 * core);
        const hl = Math.hypot(x - (cx - 24), y - (cy - 26));
        if (hl < 16) c = mixRgb(c, [255, 255, 255], (1 - hl / 16) * 0.9);
      }
      put(x, y, c);
    }
  }
  const stars = rng(1985);
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(stars() * W);
    const y = Math.floor(stars() * 120);
    if (Math.hypot(x - cx, y - cy) > R + 20) put(x, y, [220, 200, 255]);
  }
  const textR = new Raster(W, H);
  const label = 'THE AMIGA REMEMBERS';
  textR.text(label, (W - Raster.textWidth(label)) / 2, 186, 1);
  for (let i = 0; i < W * H; i++) if (textR.data[i]) rgb.set([200, 170, 255], i * 3);
  const palette: RGB[] = [
    [0, 0, 0], [34, 17, 68], [68, 34, 119], [119, 68, 170], [34, 187, 170], [102, 221, 204], [238, 221, 255], [255, 255, 255],
    [68, 34, 0], [153, 102, 34], [238, 187, 102], [17, 8, 34], [51, 102, 119], [187, 153, 238], [85, 17, 102], [17, 51, 51],
  ];
  const values = hamEncode(W, H, rgb, palette);
  return encodeIlbm({
    width: W, height: H, planes: 6, values, palette, camg: 0x800, compress: true,
    annotation: 'Painted in Hold-And-Modify for Kiroween 2026',
    author: 'Planchette',
  });
}

/* ------------------------------------------------------------------ ZX Spectrum */

function zxGraveyard(): Uint8Array {
  const r = new Raster(256, 192);
  const attrs = new Uint8Array(768).fill(zxAttr(7, 0));
  const cell = (cx: number, cy: number, a: number) => {
    if (cx >= 0 && cx < 32 && cy >= 0 && cy < 24) attrs[cy * 32 + cx] = a;
  };
  const rand = rng(1982);
  for (let i = 0; i < 70; i++) r.set(rand() * 256, rand() * 110, 1);
  r.circle(204, 44, 22, 1);
  r.circle(196, 38, 4, 0);
  r.circle(212, 52, 3, 0);
  for (let cy = 2; cy <= 8; cy++) for (let cx = 22; cx <= 28; cx++) cell(cx, cy, zxAttr(6, 0, true));
  const title = 'KIROWEEN';
  r.text(title, 8, 8, 1, 2);
  for (let cx = 1; cx <= 12; cx++) for (let cy = 1; cy <= 2; cy++) cell(cx, cy, zxAttr(3, 0, true));
  for (const [bx, by] of [[40, 48], [96, 30], [150, 64]] as const) {
    r.sprite(BAT, bx, by, { '#': 1 }, 1);
    cell(Math.floor(bx / 8), Math.floor(by / 8), zxAttr(3, 0, true));
    cell(Math.floor(bx / 8) + 1, Math.floor(by / 8), zxAttr(3, 0, true));
  }
  // "BOO!" flashes red/black.
  r.text('BOO!', 104, 96, 1, 2);
  for (let cx = 13; cx <= 19; cx++) for (let cy = 12; cy <= 13; cy++) cell(cx, cy, zxAttr(2, 0, true, true));
  // A ghost drifting over the graves.
  r.sprite(GHOST, 168, 100, { W: 1, S: 1, C: 1 }, 1);
  for (let cx = 21; cx <= 22; cx++) for (let cy = 12; cy <= 14; cy++) cell(cx, cy, zxAttr(5, 0, true));
  // Graves.
  for (const gx of [16, 64, 120, 200]) {
    r.circle(gx + 12, 140, 12, 1);
    r.rect(gx, 140, 25, 24, 1);
    r.text('RIP', gx + 4, 142, 0, 1);
    for (let cx = Math.floor(gx / 8); cx <= Math.floor((gx + 24) / 8); cx++) for (let cy = 16; cy <= 20; cy++) cell(cx, cy, zxAttr(7, 0, true));
  }
  // Grass.
  r.paint((x, y) => (y >= 164 ? ((x * 7 + y * 3) % 11 < 4 || y > 180 ? 1 : 0) : undefined));
  for (let cx = 0; cx < 32; cx++) for (let cy = 21; cy < 24; cy++) cell(cx, cy, zxAttr(4, 0, cy === 21));
  return encodeZx(r.data, attrs);
}

/* ------------------------------------------------------------------ Koala */

function witchMoon(): Uint8Array {
  // Pixels are 160 × 200 "fat" pixels. Colour indices are C64 colours.
  const r = new Raster(160, 200, 0);
  r.paint((x, y) => {
    const d = bayer(x, y);
    if (y < 64) return d < y / 64 ? 4 : 6; // blue → purple
    if (y < 136) return d < (y - 64) / 72 ? 2 : 4; // purple → red
    return d < (y - 136) / 30 ? 8 : 2; // red → orange
  });
  const rand = rng(1984);
  for (let i = 0; i < 40; i++) r.set(rand() * 160, rand() * 56, 1);
  r.ellipse(96, 92, 24, 46, 7);
  r.ellipse(96, 92, 15, 30, (x, y) => ((x * 5 + y * 3) % 17 === 0 ? 15 : undefined));
  r.ellipse(90, 78, 4, 7, 15);
  r.ellipse(104, 104, 5, 9, 15);
  // Witch on a broomstick (black = background colour, so it never breaks the colour budget).
  r.line(56, 110, 128, 92, 0, 2);
  r.polygon([[124, 88], [140, 84], [140, 100], [126, 96]], 0);
  r.polygon([[86, 101], [98, 72], [110, 97]], 0);
  r.ellipse(98, 70, 4, 7, 0);
  r.polygon([[92, 66], [104, 66], [94, 44]], 0);
  r.rect(88, 64, 20, 3, 0);
  r.line(92, 86, 80, 100, 0, 2);
  for (const [bx, by] of [[28, 40], [130, 30], [40, 120]] as const) r.sprite(BAT, bx, by, { '#': 0 }, 1);
  r.paint((x, y) => (y > 166 + 5 * Math.sin(x / 9) ? 0 : undefined));
  for (const [px, py, s] of [[24, 186, 9], [70, 190, 6], [132, 184, 10]] as const) {
    r.ellipse(px, py, s * 0.6, s, 8);
    r.rect(px - 1, py - s - 3, 2, 4, 5);
    r.rect(px - 3, py - 2, 2, 3, 7);
    r.rect(px + 2, py - 2, 2, 3, 7);
    r.rect(px - 3, py + 3, 7, 2, 7);
  }
  return encodeKoala(r.data, 0);
}

/* ------------------------------------------------------------------ Netpbm & XBM */

function ghostPpm(): Uint8Array {
  const W = 64;
  const H = 64;
  const r = new Raster(W, H);
  r.ellipse(32, 58, 16, 3, 5);
  r.sprite(GHOST, 8, 4, { W: 1, S: 2, E: 3, C: 4 }, 3);
  const colours: Record<number, RGB> = { 1: [236, 240, 255], 2: [168, 178, 222], 3: [24, 12, 36], 4: [255, 150, 190], 5: [26, 10, 40] };
  const samples: number[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const v = r.get(x, y);
      samples.push(...(colours[v] ?? mixRgb([52, 20, 80], [10, 16, 46], y / H)));
    }
  }
  return encodeNetpbm({ kind: 3, width: W, height: H, samples, maxval: 255, comment: 'A ghost of 1988, resurrected for Kiroween' });
}

function skullXbm(): Uint8Array {
  const r = new Raster(48, 48);
  r.line(6, 30, 42, 46, 1, 3);
  r.line(42, 30, 6, 46, 1, 3);
  for (const [x, y] of [[5, 29], [43, 29], [5, 47], [43, 47]] as const) r.circle(x, y, 2.5, 1);
  r.circle(24, 19, 15, 1);
  r.rect(14, 26, 20, 14, 1);
  r.circle(18, 21, 4.5, 0);
  r.circle(30, 21, 4.5, 0);
  r.polygon([[24, 25], [21, 31], [27, 31]], 0);
  for (const x of [17, 21, 25, 29]) r.rect(x, 34, 1, 6, 0);
  r.rect(15, 33, 18, 1, 0);
  return encodeXbm('skull', 48, 48, r.data, [24, 24]);
}

/* ------------------------------------------------------------------ Documents */

function lastWill(): Uint8Array {
  const runs: TextRun[] = [
    { text: 'THE LAST WILL AND TESTAMENT\n', bold: true },
    { text: 'of a 3½-inch Floppy Disk\n\n', italic: true },
    { text: 'I, ' },
    { text: 'DISK A:', bold: true },
    { text: ', being of sound sectors and formatted mind (1.44 MB, high density), do hereby declare this my last will and testament, typed in Write on a 386 running Windows 3.1 on the night of October 31st, 1994.\n\n' },
    { text: 'Article I - My Files\n', bold: true, underline: true },
    { text: 'To whoever finds me in the attic, I leave ' },
    { text: 'LETTER.WRI', italic: true },
    { text: ', ' },
    { text: 'SPELLS.CRD', italic: true },
    { text: ' and ' },
    { text: 'HAUNTS.DBF', italic: true },
    { text: '. They are written in formats your computer has long forgotten. Do not despair: hold a séance.\n\n' },
    { text: 'Article II - My Bad Sectors\n', bold: true, underline: true },
    { text: 'Sector 2,847 has been dead since 1997. Let it rest. ' },
    { text: 'Do not run a disk checker on my grave.', underline: true },
    { text: '\n\n' },
    { text: 'Article III - My Wish\n', bold: true, underline: true },
    { text: 'Bury me in a shoebox, label side up. And when the Kiroween moon is full, open me in a browser and let my bytes see the light once more.\n\n' },
    { text: 'Signed and write-protected,\n', italic: true },
    { text: 'Disk A:\n', bold: true },
    { text: 'Witnessed by Drive B: (empty)\n' },
  ];
  return encodeWrite(runs);
}

function ghostStory(): Uint8Array {
  const runs: TextRun[] = [
    { text: 'THE FLOPPY IN THE ATTIC', bold: true },
    { text: '\nA ghost story, typed in WordStar on a CP/M machine\n\n' },
    { text: 'It was a dark and stormy night when Margaret climbed into the attic and found the box. Inside, under a moth-eaten sweater, lay a single ' },
    { text: '5.25-inch floppy disk', underline: true },
    { text: ', its label written in fading pencil: ' },
    { text: 'DO NOT OPEN', bold: true },
    { text: '.\n\nShe carried it downstairs to her modern computer, but the machine only stared back. ' },
    { text: 'Unknown file type,', italic: true },
    { text: ' it said. ' },
    { text: 'No application can open this document.', italic: true },
    { text: '\n\nThe disk was not dead. It was waiting.\n\nSo she lit a candle, opened her browser and laid the file upon a spirit board drawn in pixels. The planchette shivered, crept across the letters and spelled W-O-R-D-S-T-A-R. Then the words came back, one high bit at a time.\n\n' },
    { text: 'THE END', bold: true },
    { text: '\n' },
  ];
  return encodeWordStar(runs, { margin: 64, dotCommands: ['.op', '.he THE FLOPPY IN THE ATTIC', '.mt 3'] });
}

function spellbook(): Uint8Array {
  const pic = (draw: (r: Raster) => void, w: number, h: number) => {
    const r = new Raster(w, h);
    draw(r);
    return { width: w, height: h, bits: r.data };
  };
  const floppy = pic((r) => {
    r.rect(0, 0, 48, 48, 1).rect(2, 2, 44, 44, 0).rect(12, 2, 24, 14, 1).rect(28, 4, 5, 10, 0).rect(8, 24, 32, 22, 1).rect(10, 26, 28, 18, 0);
    r.text('A:', 16, 30, 1);
  }, 48, 48);
  const candle = pic((r) => {
    r.ellipse(16, 8, 4, 7, 1).ellipse(16, 10, 2, 3, 0).rect(10, 18, 12, 24, 1).rect(12, 20, 8, 20, 0).rect(4, 42, 24, 4, 1);
  }, 32, 48);
  const pumpkin = pic((r) => {
    r.ellipse(24, 22, 22, 17, 1).ellipse(24, 22, 20, 15, 0);
    r.polygon([[12, 18], [17, 10], [22, 18]], 1).polygon([[26, 18], [31, 10], [36, 18]], 1);
    r.rect(14, 26, 20, 5, 1).rect(22, 2, 4, 6, 1);
  }, 48, 40);
  return encodeCardfile([
    { title: 'Banish Bit Rot', body: 'Ingredients: one checksum, two backups,\na pinch of parity.\n\nKeep every file in three places, on two kinds of media, one of them far away. Chant CRC-32 at midnight.' },
    { title: 'Exorcise a Corrupt Sector', body: 'Copy what can still be read FIRST.\nNever repair the original; work on an image of the disk.\nUnreadable sectors are not evil, only tired.' },
    { title: 'Raise a Dead Database', body: 'dBase tables keep deleted records as ghosts:\nthe record stays, only a * marks it dead.\nHold a seance and they will speak again.', picture: candle },
    { title: 'Resurrect a Floppy', body: 'Hold the disk by its edges.\nNever touch the shiny part.\nDrop the file on the board and speak its format\'s name.', picture: floppy },
    { title: 'Summon a Lost Format', body: 'Every format leaves fingerprints in its first bytes:\nFORM, MGC, SAUCE00, 0x0A, 0xBE31.\nRead them and you will know the spirit\'s name.', picture: pumpkin },
    { title: 'Ward Against Link Rot', body: 'Cite archived copies.\nThe web forgets faster than floppies do.' },
  ]);
}

function haunts(): Uint8Array {
  return encodeDbf({
    fields: [
      { name: 'NAME', type: 'C', length: 22 },
      { name: 'BORN', type: 'N', length: 4 },
      { name: 'DIED', type: 'D', length: 8 },
      { name: 'HAUNTS', type: 'C', length: 26 },
      { name: 'FRIGHT', type: 'N', length: 2 },
      { name: 'FRIENDLY', type: 'L', length: 1 },
      { name: 'EPITAPH', type: 'C', length: 46 },
    ],
    rows: [
      ['Punched Card', 1890, '1984-06-30', 'Mainframe basements', 6, true, 'Do not fold, spindle or mutilate.'],
      ['Magnetic Core Memory', 1953, '1975-12-31', 'Minicomputer cabinets', 4, true, 'Remembered everything, even unplugged.'],
      ['Bubble Memory', 1970, '1985-09-30', 'Rugged field terminals', 4, true, 'Deleted, but never truly gone.'],
      ['Floppy Disk, 8-inch', 1971, '1986-01-31', 'Word processing pools', 5, true, 'Bigger than a pizza, held less than a novel.'],
      ['Teletype', 1906, '1980-01-01', 'Newsrooms', 9, false, 'CLACK CLACK CLACK DING.'],
      ['Floppy Disk, 5.25-inch', 1976, '1994-08-31', 'School computer labs', 7, true, 'Flexible, fragile and finally flat.'],
      ['Acoustic Coupler', 1966, '1989-03-15', 'Payphones at midnight', 8, false, 'Screamed into telephone handsets.'],
      ['Cassette Data Tape', 1975, '1990-07-04', 'Home computer desks', 6, false, 'LOADING... please wait fifteen minutes.'],
      ['Dial-up Modem', 1979, '2006-10-31', 'Phone lines after 6pm', 9, false, 'Its handshake still echoes in our nightmares.'],
      ['The Y2K Bug', 1960, '2000-01-01', 'Every COBOL program', 10, false, 'Feared by all, found by few.'],
      ['Dot Matrix Printer', 1968, '2001-05-01', 'Accounting offices', 6, false, 'Tore every perforation it ever met.'],
      ['CRT Monitor', 1952, '2008-12-31', 'Curbside on trash day', 7, true, 'Glowed warmly, weighed forty pounds.'],
      ['Pager', 1950, '2010-01-15', "Doctors' belt clips", 5, true, 'Beep. Beep. Beeeep.'],
      ['Fax Machine', 1964, null, 'Medical offices', 3, null, 'Refuses to die.'],
    ],
    deleted: [false, false, true, false, true, false, false, false, false, true, false, false, false, false],
    updated: [1999, 10, 31],
  });
}

/* ------------------------------------------------------------------ ANSI art */

function kiroweenAnsi(): Uint8Array {
  const COLS = 80;
  const PIX_ROWS = 21; // text rows used by the half-block picture
  const px = new Raster(COLS, PIX_ROWS * 2, 0);
  const rand = rng(1993);
  px.paint((x, y) => (y < 4 ? 1 : y < 9 ? (bayer(x, y) < (9 - y) / 6 ? 1 : 0) : undefined));
  for (let i = 0; i < 30; i++) px.set(rand() * COLS, rand() * 22, rand() < 0.5 ? 8 : 7);
  px.circle(64, 11, 8.5, (_x, _y, d) => (d > 0.9 ? 7 : 15));
  px.circle(61, 9, 1.6, 7);
  px.circle(67, 14, 2.2, 7);
  px.sprite(BAT, 38, 9, { '#': 8 }, 1);
  px.paint((x, y) => (y > 31 + 2.5 * Math.sin(x / 9) ? 8 : undefined));
  px.paint((x, y) => (y > 36 + 1.5 * Math.sin(x / 6 + 1) ? 0 : undefined));
  for (const gx of [48, 58, 70]) {
    px.rect(gx, 29, 6, 8, 7);
    px.rect(gx + 1, 28, 4, 1, 7);
    px.set(gx + 2, 31, 8);
    px.set(gx + 3, 31, 8);
    px.set(gx + 2.5, 32, 8);
  }
  // The jack-o'-lantern.
  const cx = 22;
  const cy = 28;
  px.ellipse(cx, cy, 14, 10, (x, _y, d) => {
    const rib = Math.abs(Math.cos(((x - cx) / 14) * Math.PI * 2));
    return d > 0.85 ? 4 : rib > 0.85 ? 4 : d < 0.45 && rib < 0.4 ? 12 : 6;
  });
  px.rect(cx - 1, cy - 13, 3, 4, 2);
  px.set(cx + 2, cy - 13, 10);
  px.polygon([[cx - 9, cy - 1], [cx - 6, cy - 6], [cx - 3, cy - 1]], 14);
  px.polygon([[cx + 3, cy - 1], [cx + 6, cy - 6], [cx + 9, cy - 1]], 14);
  px.polygon([[cx - 1, cy + 1], [cx, cy - 2], [cx + 1, cy + 1]], 14);
  px.polygon([[cx - 9, cy + 3], [cx + 9, cy + 3], [cx + 6, cy + 7], [cx - 6, cy + 7]], 14);
  for (const tx of [cx - 5, cx + 1]) px.rect(tx, cy + 3, 2, 2, 6);
  px.rect(cx - 2, cy + 5, 2, 2, 6);
  px.set(cx - 6, cy - 2, 15);
  px.set(cx + 6, cy - 2, 15);

  const rows = 25;
  const chars = new Uint8Array(COLS * rows).fill(0x20);
  const fg = new Uint8Array(COLS * rows).fill(7);
  const bg = new Uint8Array(COLS * rows);
  for (let y = 0; y < PIX_ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const top = px.get(x, y * 2);
      const bottom = px.get(x, y * 2 + 1);
      const i = y * COLS + x;
      if (top === bottom) {
        chars[i] = 0xdb; // █
        fg[i] = top;
        bg[i] = top;
      } else {
        chars[i] = 0xdf; // ▀
        fg[i] = top;
        bg[i] = bottom;
      }
    }
  }
  const write = (x: number, y: number, text: string, f: number, b: number) => {
    const bytes = encodeCp437(text);
    bytes.forEach((c, k) => {
      const i = y * COLS + x + k;
      chars[i] = c;
      fg[i] = f;
      bg[i] = b;
    });
  };
  write(0, 21, '░▒▓' + '█'.repeat(74) + '▓▒░', 4, 0);
  write(0, 22, '╔' + '═'.repeat(78) + '╗', 6, 0);
  write(0, 23, '║' + ' '.repeat(78) + '║', 6, 0);
  write(0, 24, '╚' + '═'.repeat(78) + '╝', 6, 0);
  const title = ' K I R O W E E N   2 0 2 6 ';
  write(4, 23, title, 14, 4);
  write(4 + title.length + 2, 23, 'a séance for files the future forgot', 15, 0);
  write(72, 23, '\u2660', 12, 0);
  return encodeAnsi({ columns: COLS, rows, chars, fg, bg }, {
    trimRight: true,
    sauce: { title: 'Kiroween 2026', author: 'Planchette', group: 'Kiroween', date: '20261031', iceColors: true, comments: ['Half-block art painted by scripts/make-samples.ts'] },
  });
}

/* ------------------------------------------------------------------ Containers */

function ghostPcx(): Uint8Array {
  const r = new Raster(64, 64, 1);
  r.sprite(GHOST, 0, 0, { W: 15, S: 7, E: 0, C: 13 }, 4);
  return encodePcx({ width: 64, height: 64, mode: 'ega16', indices: r.data, palette: EGA_PALETTE });
}

function usenetPost(): Uint8Array {
  const body = uuencodeText('ghost.pcx', ghostPcx());
  const lines = body.split('\n').length + 12;
  return ascii(
    [
      'Path: crypt!spooky!ghost',
      'From: ghost@cryptkeeper.example (The Crypt Keeper)',
      'Newsgroups: alt.binaries.pictures.spooky',
      'Subject: tiny ghost for your Halloween BBS - ghost.pcx (1/1)',
      'Date: 31 Oct 1993 23:59:59 GMT',
      'Organization: The Haunted Mainframe',
      `Lines: ${lines}`,
      '',
      'Boo! Here is a little ghost I drew in a paint program for the',
      'Halloween menu on my BBS. Run it through uudecode and view it',
      'in your favourite PCX viewer.',
      '',
      body,
      '-- ',
      'The Crypt Keeper  |  2400 baud from beyond the grave',
      '',
    ].join('\n'),
  );
}

function hauntedHqx(): Uint8Array {
  return ascii(
    'From the "Spooky Mac Clip Art" disk, side B.\n\n' + encodeBinHex('Ghost', 'PNTG', 'MPNT', ghostMacPaint()) + '\n',
  );
}

function cobolDeck(): Uint8Array {
  const src = [
    '000100 IDENTIFICATION DIVISION.',
    '000200 PROGRAM-ID. GRAVEYRD.',
    '000300 AUTHOR. THE NIGHT OPERATOR.',
    '000400* RESURRECTED BY SEANCE FOR KIROWEEN 2026.',
    '000500* THIS DECK WAS PUNCHED ON 31 OCT 1971. DO NOT DROP IT.',
    '000600 ENVIRONMENT DIVISION.',
    '000700 DATA DIVISION.',
    '000800 WORKING-STORAGE SECTION.',
    '000900 01  WS-GHOST-COUNT      PIC 9(3)  VALUE ZERO.',
    '001000 01  WS-MESSAGE          PIC X(40)',
    "001100     VALUE 'THE MAINFRAME NEVER REALLY DIES'.",
    '001200 PROCEDURE DIVISION.',
    '001300 MAIN-PARA.',
    "001400     DISPLAY 'OPENING THE CRYPT...'.",
    '001500     PERFORM RAISE-GHOST 13 TIMES.',
    "001600     DISPLAY WS-GHOST-COUNT ' GHOSTS HAVE RISEN.'.",
    '001700     DISPLAY WS-MESSAGE.',
    '001800     STOP RUN.',
    '001900 RAISE-GHOST.',
    '002000     ADD 1 TO WS-GHOST-COUNT.',
    '002100     IF WS-GHOST-COUNT = 13',
    "002200         DISPLAY 'BOO!'",
    '002300     END-IF.',
  ];
  return encodePunchedCards(src.map((l) => l.padEnd(72) + 'GRAVEYRD'));
}

/* ------------------------------------------------------------------ Lotus 1-2-3 */

function ledgerOfTheDead(): Uint8Array {
  // A spooky accountant's ledger of defunct technology spirits.
  // Row 0: title header
  // Row 1: column headers
  // Rows 2–13: one spirit per row
  // Row 15: totals (FRIGHT average stored as a cached formula value)

  return encodeWk1({
    cells: [
      // ── Title ─────────────────────────────────────────────────────────────
      { col: 0, row: 0, value: 'LEDGER OF THE DEAD', alignment: 'centre' },
      { col: 0, row: 1, value: 'Kiroween Annual Accounts - Spirits Division', alignment: 'left' },

      // ── Column headers ────────────────────────────────────────────────────
      { col: 0, row: 3, value: 'SPIRIT',           alignment: 'left' },
      { col: 1, row: 3, value: 'BORN',             alignment: 'right' },
      { col: 2, row: 3, value: 'DIED',             alignment: 'right' },
      { col: 3, row: 3, value: 'HAUNT',            alignment: 'left' },
      { col: 4, row: 3, value: 'FRIGHT (1-10)',    alignment: 'right' },
      { col: 5, row: 3, value: 'FRIENDLY',         alignment: 'left' },

      // ── Data rows ─────────────────────────────────────────────────────────
      { col: 0, row: 4,  value: 'Punched Card'          }, { col: 1, row: 4,  value: 1890 }, { col: 2, row: 4,  value: 1984 }, { col: 3, row: 4,  value: 'Mainframe basement'    }, { col: 4, row: 4,  value: 6 }, { col: 5, row: 4,  value: 'Y' },
      { col: 0, row: 5,  value: 'Teletype'               }, { col: 1, row: 5,  value: 1906 }, { col: 2, row: 5,  value: 1980 }, { col: 3, row: 5,  value: 'Newsrooms'              }, { col: 4, row: 5,  value: 9 }, { col: 5, row: 5,  value: 'N' },
      { col: 0, row: 6,  value: 'Magnetic Core Memory'   }, { col: 1, row: 6,  value: 1953 }, { col: 2, row: 6,  value: 1975 }, { col: 3, row: 6,  value: 'Minicomputer cabinets'  }, { col: 4, row: 6,  value: 4 }, { col: 5, row: 6,  value: 'Y' },
      { col: 0, row: 7,  value: 'Floppy Disk 8-inch'     }, { col: 1, row: 7,  value: 1971 }, { col: 2, row: 7,  value: 1986 }, { col: 3, row: 7,  value: 'Word processing pools'  }, { col: 4, row: 7,  value: 5 }, { col: 5, row: 7,  value: 'Y' },
      { col: 0, row: 8,  value: 'Acoustic Coupler'       }, { col: 1, row: 8,  value: 1966 }, { col: 2, row: 8,  value: 1989 }, { col: 3, row: 8,  value: 'Payphones at midnight'  }, { col: 4, row: 8,  value: 8 }, { col: 5, row: 8,  value: 'N' },
      { col: 0, row: 9,  value: 'Cassette Data Tape'     }, { col: 1, row: 9,  value: 1975 }, { col: 2, row: 9,  value: 1990 }, { col: 3, row: 9,  value: 'Home computer desks'    }, { col: 4, row: 9,  value: 6 }, { col: 5, row: 9,  value: 'N' },
      { col: 0, row: 10, value: 'Floppy Disk 5.25-inch'  }, { col: 1, row: 10, value: 1976 }, { col: 2, row: 10, value: 1994 }, { col: 3, row: 10, value: 'School computer labs'   }, { col: 4, row: 10, value: 7 }, { col: 5, row: 10, value: 'Y' },
      { col: 0, row: 11, value: 'Dial-up Modem'          }, { col: 1, row: 11, value: 1979 }, { col: 2, row: 11, value: 2006 }, { col: 3, row: 11, value: 'Phone lines after 6pm'  }, { col: 4, row: 11, value: 9 }, { col: 5, row: 11, value: 'N' },
      { col: 0, row: 12, value: 'Dot Matrix Printer'     }, { col: 1, row: 12, value: 1968 }, { col: 2, row: 12, value: 2001 }, { col: 3, row: 12, value: 'Accounting offices'     }, { col: 4, row: 12, value: 6 }, { col: 5, row: 12, value: 'N' },
      { col: 0, row: 13, value: 'CRT Monitor'            }, { col: 1, row: 13, value: 1952 }, { col: 2, row: 13, value: 2008 }, { col: 3, row: 13, value: 'Curbside on trash day'  }, { col: 4, row: 13, value: 7 }, { col: 5, row: 13, value: 'Y' },
      { col: 0, row: 14, value: 'Bubble Memory'          }, { col: 1, row: 14, value: 1970 }, { col: 2, row: 14, value: 1985 }, { col: 3, row: 14, value: 'Rugged field terminals' }, { col: 4, row: 14, value: 4 }, { col: 5, row: 14, value: 'Y' },
      { col: 0, row: 15, value: 'The Y2K Bug'            }, { col: 1, row: 15, value: 1960 }, { col: 2, row: 15, value: 2000 }, { col: 3, row: 15, value: 'Every COBOL program'    }, { col: 4, row: 15, value: 10}, { col: 5, row: 15, value: 'N' },

      // ── Summary row ───────────────────────────────────────────────────────
      { col: 0, row: 17, value: 'TOTAL SPIRITS',  alignment: 'right' },
      { col: 1, row: 17, value: 12 },
      { col: 3, row: 17, value: 'AVG FRIGHT',    alignment: 'right' },
      // Cached formula result: (6+9+4+5+8+6+7+9+6+7+4+10)/12 = 7.583…
      { col: 4, row: 17, value: 7.583333333333333 },

      // ── Footer ────────────────────────────────────────────────────────────
      { col: 0, row: 19, value: 'Filed by: The Planchette Accounting Department', alignment: 'left' },
      { col: 0, row: 20, value: 'Date: 31 Oct 1985  --  DO NOT FOLD, SPINDLE OR MUTILATE', alignment: 'left' },
    ],
  });
}

/* ------------------------------------------------------------------ Living samples (for possession) */

/** Minimal truecolour PNG writer (Node only). */
function png(width: number, height: number, rgb: (x: number, y: number) => RGB): Uint8Array {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const c = rgb(x, y);
      raw.set(c.map((v) => Math.max(0, Math.min(255, Math.round(v)))), y * (width * 3 + 1) + 1 + x * 3);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
}

function moonlitPumpkins(): Uint8Array {
  const W = 640;
  const H = 400;
  const moon = { x: 470, y: 110, r: 52 };
  const pumpkins = [
    { x: 150, y: 330, rx: 70, ry: 52 },
    { x: 330, y: 356, rx: 40, ry: 30 },
    { x: 520, y: 336, rx: 84, ry: 60 },
  ];
  const stops: RGB[] = [[10, 12, 46], [46, 24, 96], [150, 52, 110], [246, 136, 70]];
  return png(W, H, (x, y) => {
    const t = Math.min(1, y / 300) * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(t));
    let c: RGB = mixRgb(stops[k]!, stops[k + 1]!, t - k);
    const dm = Math.hypot(x - moon.x, y - moon.y);
    if (dm < moon.r * 3) c = mixRgb(c, [255, 236, 190], 0.45 * (1 - dm / (moon.r * 3)) ** 2);
    if (dm < moon.r) {
      const crater = Math.hypot(x - moon.x + 14, y - moon.y + 10) < 11 || Math.hypot(x - moon.x - 18, y - moon.y - 16) < 8;
      c = mixRgb([255, 246, 220], [226, 210, 176], crater ? 0.8 : dm / moon.r / 2);
    }
    const hill = 270 + 22 * Math.sin(x / 70) + 10 * Math.sin(x / 23);
    if (y > hill) c = mixRgb([34, 18, 40], [8, 4, 12], (y - hill) / 120);
    for (const p of pumpkins) {
      const dx = (x - p.x) / p.rx;
      const dy = (y - p.y) / p.ry;
      const d = Math.hypot(dx, dy);
      if (d < 1.6 && d >= 1) c = mixRgb(c, [255, 150, 40], 0.18 * (1.6 - d));
      if (d < 1) {
        const rib = Math.abs(Math.cos(dx * Math.PI * 1.6));
        c = mixRgb([120, 40, 6], [255, 150, 40], (1 - d * 0.8) * 0.85 + rib * 0.15 - dy * 0.1);
        const eye = (ex: number) => Math.abs(dx - ex) < 0.18 - (dy + 0.25) * 0.4 && dy > -0.45 && dy < -0.05;
        const mouth = dy > 0.15 && dy < 0.45 && Math.abs(dx) < 0.55 - (dy - 0.15) * 0.6 && !(Math.abs(dx) % 0.3 < 0.08 && dy < 0.25);
        if (eye(-0.32) || eye(0.32) || mouth) c = mixRgb([255, 230, 120], [255, 255, 220], 1 - Math.hypot(dx, dy));
      }
      if (Math.abs(x - p.x) < 4 && y < p.y - p.ry + 4 && y > p.y - p.ry - 12) c = [50, 90, 30];
    }
    const fx = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    if (y < 260 && fx - Math.floor(fx) > 0.9993) c = [255, 255, 255];
    return c;
  });
}

const LIVING_LETTER = `Dear future archivist,

If you are reading this, the floppy survived and so did we. This letter was written on a **modern laptop** in 2026, but tonight it will be *possessed* by a machine that died decades ago.

Please keep three copies of everything. Formats die quietly, and nobody holds a funeral.

With love from the living,
The Planchette crew
`;

const LIVING_CSV = `Haunt,City,Founded,Ghosts,Open to visitors,Last sighting
Crooked Lighthouse,Port Ravens,1871,3,yes,2026-10-31
The Silent Mill,Hollow Creek,1902,1,no,2025-12-24
Abbey of Lost Floppies,Old Byte,1984,13,yes,2026-10-30
"Gravel, Grave & Sons",Marrowby,1899,2,yes,2026-06-06
Station 9 Signal Box,Fogmoor,1955,4,no,2024-02-29
`;

/* ------------------------------------------------------------------ main */

const SAMPLES: Record<string, () => Uint8Array> = {
  'haunted-house.mac': hauntedHouse,
  'pumpkin-patch.pcx': pumpkinPatch,
  'crystal-ball.iff': crystalBall,
  'graveyard.scr': zxGraveyard,
  'witch-moon.koa': witchMoon,
  'ghost.ppm': ghostPpm,
  'skull.xbm': skullXbm,
  'last-will.wri': lastWill,
  'ghost-story.ws': ghostStory,
  'spellbook.crd': spellbook,
  'haunts.dbf': haunts,
  'kiroween.ans': kiroweenAnsi,
  'usenet-post.txt': usenetPost,
  'haunted.hqx': hauntedHqx,
  'graveyrd.cbl': cobolDeck,
  'ledger-of-the-dead.wk1': ledgerOfTheDead,
};

const LIVING: Record<string, () => Uint8Array> = {
  'living/moonlit-pumpkins.png': moonlitPumpkins,
  'living/letter-to-the-future.txt': () => new TextEncoder().encode(LIVING_LETTER),
  'living/haunted-places.csv': () => new TextEncoder().encode(LIVING_CSV),
};
Object.assign(SAMPLES, LIVING);

function samePixels(a: Uint8Array, b: Uint8Array): boolean {
  const x = decodePng(a);
  const y = decodePng(b);
  return x.width === y.width && x.height === y.height && x.data.every((v, i) => v === y.data[i]);
}

const check = process.argv.includes('--check');
mkdirSync(join(OUT, 'living'), { recursive: true });
mkdirSync(OUT, { recursive: true });
let stale = 0;
for (const [name, make] of Object.entries(SAMPLES)) {
  const bytes = make();
  const path = join(OUT, name);
  if (check) {
    let current: Uint8Array | null = null;
    try {
      current = new Uint8Array(readFileSync(path));
    } catch {
      current = null;
    }
    // PNG bytes depend on the zlib build, so compare decoded pixels for PNGs and raw bytes otherwise.
    const same = !!current && (name.endsWith('.png') ? samePixels(current, bytes) : current.length === bytes.length && current.every((b, i) => b === bytes[i]));
    if (!same) {
      stale++;
      console.error(`✗ ${name} is out of date – run npm run samples`);
    }
  } else {
    writeFileSync(path, bytes);
    console.log(`✓ ${name.padEnd(20)} ${bytes.length.toLocaleString('en-US').padStart(8)} bytes`);
  }
}
if (check && stale) process.exit(1);
if (check) console.log(`All ${Object.keys(SAMPLES).length} samples are up to date.`);
